import { sample } from "./summary";
import { test, expect, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { blank, report, roadmap, progress, stages } from "../../src/shared";
import { decode, stream, provider, type Ask } from "../../src/main/provider";
import { research } from "../../src/main/research";
import { connect, Repo } from "../../src/main/database";
import { Trace, explain } from "../../src/main/diagnostics";
import type { Account } from "../../src/main/auth";
const complete = {
  type: "response.completed",
  response: { status: "completed" },
};
const output = (text: string) => ({
  type: "response.output_text.delta",
  output_index: 1,
  delta: text,
});
function events(...frames: unknown[]) {
  const bytes = new TextEncoder().encode(
    frames.map((e) => "data: " + JSON.stringify(e) + "\r\n\r\n").join(""),
  );
  return new Response(
    new ReadableStream({
      start(c) {
        for (let i = 0; i < bytes.length; i += 7)
          c.enqueue(bytes.slice(i, i + 7));
        c.close();
      },
    }),
  );
}
test("split Unicode, deltas, done, search and commentary are separated", async () => {
  const link = "https://example.org/orbit";
  const result = await stream(
    events(
      {
        type: "response.output_item.done",
        output_index: 0,
        item: {
          type: "message",
          phase: "commentary",
          content: [{ type: "output_text", text: "Searching…" }],
        },
      },
      output('{"name":'),
      output('"Å"}'),
      {
        type: "response.output_text.done",
        output_index: 1,
        text: '{"name":"Å"}',
      },
      {
        type: "response.output_item.done",
        output_index: 2,
        item: {
          type: "web_search_call",
          status: "completed",
          action: { sources: [{ url: link }] },
        },
      },
      complete,
    ),
    2,
  );
  expect(decode(result.text)).toEqual({ name: "Å" });
  expect(result.sources[0].url).toBe(link);
});
test.each(["response.failed", "response.incomplete", "error"])(
  "reject terminal failure %s even with valid JSON",
  async (type) => {
    await expect(stream(events(output("{}"), { type }), 1)).rejects.toThrow(
      /Incomplete/,
    );
  },
);
test("subscription failure after stream starts", async () => {
  await expect(
    stream(
      events({
        type: "response.failed",
        response: {
          error: { code: "subscription_sharing_usage_limit_exceeded" },
        },
      }),
      2,
    ),
  ).rejects.toThrow(/usage limit/);
});
test("JSON fences, missing optional fields and malformed output", () => {
  const t = {
    title: "Compare lexical and dense retrieval",
    category: "Search",
    basis: "Job",
    priority: "High",
  };
  const answer = roadmap.parse(
    decode("Result:\n```json\n" + JSON.stringify({ topics: [t] }) + "\n```"),
  );
  expect(answer.topics[0]).toMatchObject({ objective: "", refs: [] });
  expect(() => decode('{"topics": [')).toThrow(/Invalid JSON/);
  expect(() => decode("{} {}")).toThrow();
  expect(
    roadmap.safeParse({ topics: [{ ...t, priority: "Whatever" }] }).success,
  ).toBe(false);
});
test("repair includes invalid answer and issue path, never repeats search or logs content", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(
      events(output('{"findings":[{"detail":"PRIVATE"}]}'), complete),
    )
    .mockResolvedValueOnce(
      events(
        output(
          '{"findings":[{"heading":"New","detail":"Repaired","state":"Inferred"}]}',
        ),
        complete,
      ),
    );
  const trace = new Trace();
  await provider({ request } as unknown as Account, "test")(
    9,
    "",
    {},
    report,
    new AbortController().signal,
    trace,
  );
  const body = JSON.parse(request.mock.calls[1][1].body);
  expect(body.tools).toBeUndefined();
  expect(body.instructions).toContain("findings.0.heading");
  expect(body.input[0].content).toContain("PRIVATE");
  expect(JSON.stringify(trace)).not.toContain("PRIVATE");
});
const data = {
  ...blank,
  company: "Fictional Orbit Solutions",
  title: "AI Engineer",
  stage: stages[1],
  city: "London",
};
const suggestion = {
  category: "Ranking",
  title: "Compare two search baselines",
  basis: "Role",
  priority: "High",
};
const answered: Ask = async (n) => {
  const source = {
    id: randomUUID(),
    url: "https://example.org/role",
    section: n,
    title: "Fixture",
    kind: "Test",
    published: "",
    retrieved: new Date().toISOString(),
  };
  return {
    data:
      n === 9
        ? { topics: [suggestion] }
        : n === 6
          ? { reported: [], predicted: ["How would you rank results?"] }
          : sample,
    sources: n === 10 ? [source] : [],
    degraded: false,
  };
};
const signal = () => new AbortController().signal;
test("partial Fictional Orbit-shaped run, checklist edits, reopen and resume with preserved identity", async () => {
  const path = join(mkdtempSync(join(tmpdir(), "roadmap-")), "test.db");
  let db = connect(path),
    repo = new Repo(db, "user", "Test");
  const id = repo.save(data),
    other = repo.save(blank);
  await research(
    repo,
    id,
    async (...args) => {
      if (args[0] === 10) throw new DOMException("timeout", "TimeoutError");
      return answered(...args);
    },
    signal(),
  );
  const i = repo.get(id);
  expect(i.sections[10].error).toMatch(/timeout/);
  expect(i.sections[6].status).toBe("Completed");
  expect(i.sections[9].content.preliminary).toBe(true);
  expect(i.topics[0].category).toBe("Ranking");
  expect(repo.get(other).topics).toHaveLength(0);
  i.topics[0].done = true;
  repo.topics(id, i.topics);
  db.close();
  db = connect(path);
  repo = new Repo(db, "user", "Test");
  expect(progress(repo.get(id).topics).percent).toBe(100);
  const retry = vi.fn(answered);
  await research(repo, id, retry, signal());
  expect(retry.mock.calls.map((a) => a[0])).toEqual([10, 9]);
  expect(repo.get(id).status).toBe("Ready");
  expect(repo.get(id).topics[0]).toMatchObject({
    done: true,
    id: i.topics[0].id,
  });
  db.close();
});
test("empty evidence skipped, fallback to résumé without candidate section", async () => {
  const repo = new Repo(connect(":memory:"), "test", "Test"),
    id = repo.save(data, undefined, { name: "a.txt", body: "PRIVATE" });
  const ask = vi.fn<Ask>(async (...args) => {
    if (args[0] !== 9) throw Error("PRIVATE");
    return answered(...args);
  });
  await research(repo, id, ask, signal());
  expect(repo.get(id).sections[9].content.preliminary).toBe(true);
  expect(repo.get(id).topics.length).toBe(1);
  expect(
    ask.mock.calls
      .filter((a) => JSON.stringify(a[2]).includes("PRIVATE"))
      .map((a) => a[0]),
  ).toEqual([9]);
  expect(JSON.stringify(repo.get(id))).not.toContain("PRIVATE");
});
test("database write failure rolls back roadmap replacement and leaves old topics", async () => {
  const db = connect(":memory:"),
    repo = new Repo(db, "user", "Test"),
    id = repo.save(data);
  await research(repo, id, answered, signal());
  const old = repo.get(id).topics;
  db.exec(
    "CREATE TRIGGER fail_insert BEFORE INSERT ON topics BEGIN SELECT RAISE(ABORT,'test'); END",
  );
  await research(repo, id, answered, signal(), 9);
  expect(repo.get(id).topics).toEqual(old);
  expect(repo.get(id).sections[9].error).toMatch(/Database persistence/);
  expect(
    explain(new TypeError("fetch failed", { cause: { code: "ECONNRESET" } }))
      .message,
  ).toMatch(/ECONNRESET/);
});
