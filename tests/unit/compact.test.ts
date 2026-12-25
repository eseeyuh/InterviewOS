import { test, expect, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { blank, brief, command, stages, workflow } from "../../src/shared";
import { connect, Repo } from "../../src/main/database";
import { research } from "../../src/main/research";
import { stream, type Ask } from "../../src/main/provider";
import { Trace } from "../../src/main/diagnostics";
import { verifyBrief } from "../../src/main/brief";
import { sample } from "./summary";
const job = {
  ...blank,
  company: "Example",
  title: "Analyst",
  description: "SQL reports",
};
const source = () => ({
  id: randomUUID(),
  title: "Job",
  section: 10,
  kind: "Web",
  url: sample.evidence[0],
  published: "",
  retrieved: new Date().toISOString(),
});
const ask: Ask = async (step) => ({
  data:
    step === 10
      ? sample
      : step === 6
        ? { reported: [], predicted: ["Why SQL?", "why sql?"] }
        : {
            topics: [
              {
                title: "Compare window functions",
                category: "SQL",
                basis: "Reporting",
                priority: "High",
                refs: ["s1"],
              },
            ],
          },
  sources: step === 10 ? [source()] : [],
  degraded: false,
});
const signal = () => new AbortController().signal;
test("three requests, coalesced calls, no redundant research, private candidate context", async () => {
  const repo = new Repo(connect(":memory:"), "one", "A");
  const id = repo.save(job, undefined, { name: "private.txt", body: "SECRET" });
  const fn = vi.fn(ask);
  await Promise.all([
    research(repo, id, fn, signal()),
    research(repo, id, fn, signal()),
  ]);
  await research(repo, id, fn, signal());
  expect(fn.mock.calls.map((c) => c[0])).toEqual([10, 6, 9]);
  expect(
    fn.mock.calls
      .filter((c) => JSON.stringify(c[2]).includes("SECRET"))
      .map((c) => c[0]),
  ).toEqual([9]);
  const context = JSON.stringify(fn.mock.calls[2][2]);
  expect(context).toContain("Forecast accuracy");
  expect(context).toContain("Tracks demand");
  expect(context).not.toContain("https:");
  const item = repo.get(id);
  expect(item.sections[6].content.predicted).toEqual(["Why SQL?"]);
  expect(item.topics[0].refs).toEqual([item.sources[0].id]);
  expect(item.status).toBe("Ready");
});
test("summary cache is scoped by account, job, model and time, and explicit refresh bypasses it", async () => {
  const db = connect(":memory:"),
    r = new Repo(db, "a", "A"),
    other = new Repo(db, "b", "B");
  const a = r.save(job);
  await research(r, a, ask, signal());
  const b = r.save({ ...job, stage: stages[0] }),
    fn = vi.fn(ask);
  await research(r, b, fn, signal());
  expect(fn.mock.calls.map((c) => c[0])).toEqual([6, 9]);
  expect(r.get(b).sections[10].content.cached).toBe(true);
  expect(r.get(b).sources[0].id).not.toBe(r.get(a).sources[0].id);
  await research(r, b, fn, signal(), 10);
  expect(fn.mock.calls.at(-1)?.[0]).toBe(10);
  for (const [repo, data] of [
    [other, job],
    [r, { ...job, title: "Engineer" }],
  ] as const) {
    fn.mockClear();
    await research(repo, repo.save(data), fn, signal());
    expect(fn.mock.calls).toHaveLength(3);
  }
  r.model = "other";
  fn.mockClear();
  await research(r, r.save(job), fn, signal());
  expect(fn.mock.calls).toHaveLength(3);
  db.exec("UPDATE sections SET updated='2022-01-01'");
  fn.mockClear();
  await research(r, r.save(job), fn, signal());
  expect(fn.mock.calls).toHaveLength(3);
});
test("source validation, skill priority and strict shape limits", () => {
  const b = verifyBrief(
    {
      ...sample,
      technicalSkills: [{ text: "sql", source: "" }, ...sample.technicalSkills],
      professionalSkills: [
        ...sample.professionalSkills,
        { text: "SQL", source: "" },
      ],
      officialWebsite: "https://other.test/",
      relevantProjects: [
        {
          name: "Unknown",
          purpose: "Unknown",
          source: "https://fabricated.test/",
        },
      ],
    },
    [source()],
    job,
  );
  expect(b.officialWebsite).toBe("");
  expect(b.relevantProjects).toEqual([]);
  expect(b.technicalSkills).toEqual(sample.technicalSkills);
  expect(b.professionalSkills).toEqual(sample.professionalSkills);
  expect(verifyBrief(sample, [], blank).technicalSkills[0].source).toBe("");
  expect(
    brief.safeParse({ ...sample, businessChallenges: ["a".repeat(126)] })
      .success,
  ).toBe(false);
  expect(brief.safeParse({ ...sample, unusedReport: "extra" }).success).toBe(
    false,
  );
});
test("older sections remain intact with no automatic inference", async () => {
  const db = connect(":memory:"),
    r = new Repo(db, "a", "A"),
    id = r.save(job),
    run = r.run(id, "1.1"),
    a = source();
  for (const s of r.get(id).sections.slice(0, 10)) {
    s.status = "Completed";
    if (s.step === 2)
      s.content = {
        findings: [
          {
            heading: "Business",
            detail: "Example serves retailers.",
            state: "Confirmed",
            refs: [a.id],
          },
        ],
      };
    r.section(id, run, s, s.step === 2 ? [a] : []);
  }
  r.topics(id, [
    {
      category: "Personal",
      title: "Done",
      done: true,
      custom: true,
      id: randomUUID(),
      objective: "",
      refs: [],
      priority: "Low",
      basis: "Personal",
    },
  ]);
  r.finish(id, run, "Ready");
  const before = r.get(id);
  expect(before.sections[10].content.brief?.companyDescription).toBe(
    "Example serves retailers.",
  );
  expect(before.sections[10].content.brief?.officialWebsite).toBe(
    "https://example.org/",
  );
  const fn = vi.fn(ask);
  await research(r, id, fn, signal());
  expect(fn).not.toHaveBeenCalled();
  expect(r.get(id).sections.slice(0, 10)).toEqual(before.sections.slice(0, 10));
  expect(r.get(id).topics).toEqual(before.topics);
  expect(r.get(id).sources).toEqual(before.sources);
});
test("legacy stages cannot be triggered by renderer", () => {
  for (let step = 0; step <= 10; step++)
    expect(
      command.safeParse({ op: "research", step, id: randomUUID() }).success,
    ).toBe(workflow.some((s) => s === step));
});
test("supported streaming usage is recorded without message content", async () => {
  const t = new Trace();
  await stream(
    new Response(
      "data: " +
        JSON.stringify({
          type: "response.completed",
          response: {
            usage: { input_tokens: 145, output_tokens: 52 },
            output: [],
          },
        }) +
        "\n\n",
    ),
    10,
    t,
  );
  expect(t.events).toContain("tokens in=145 out=52");
});
