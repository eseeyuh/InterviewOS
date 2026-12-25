import { test, expect, vi, afterEach } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import JSZip from "jszip";
import { generateKeyPair, SignJWT } from "jose";
import { Account, callback, identity, type Vault } from "../../src/main/auth";
import {
  trusted,
  installId,
  requireStore,
  exportRecord,
  userError,
} from "../../src/main/security";
import { command, blank, url } from "../../src/shared";
import { connect, Repo } from "../../src/main/database";
import {
  publicAddress,
  destination,
  resumeText,
  readDocument,
  page,
} from "../../src/main/extract";
import { word } from "../../src/main/documents";
import { Readable } from "node:stream";
import https from "node:https";
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const dir = mkdtempSync(join(tmpdir(), "ios-security-"));
test("installation IDs persist and differ", () => {
  const a = join(dir, "a");
  expect(installId(a)).toBe(installId(a));
  expect(installId(a)).not.toBe(installId(join(dir, "b")));
});
test("no plaintext fallback", () => {
  expect(() => requireStore(false, "os")).toThrow();
  expect(() => requireStore(true, "basic_text")).toThrow();
});
test.each([
  "state=wrong",
  "state=s&state=s",
  "state=s&code=duplicate",
  "state=s&error=denied",
])("reject ambiguous or unwanted callback %s", (query) =>
  expect(() =>
    callback(new URLSearchParams(query + "&client_id=test&code=c"), "s"),
  ).toThrow(),
);
test("expired, unexpected issuer, malformed identity", async () => {
  const pair = await generateKeyPair("ES256");
  for (const [issuer, exp] of [
    ["https://auth.openai.com", 1],
    ["https://example.org", "1h"],
  ] as const) {
    const jwt = await new SignJWT({ nonce: "trial" })
      .setProtectedHeader({ alg: "ES256" })
      .setSubject("x")
      .setIssuer(issuer)
      .setAudience("app")
      .setExpirationTime(exp)
      .sign(pair.privateKey);
    await expect(
      identity(jwt, "app", "trial", async () => pair.publicKey),
    ).rejects.toThrow();
  }
  await expect(
    identity("bad", "app", "trial", async () => pair.publicKey),
  ).rejects.toThrow();
});
test("two registrations, replay rejected and missing permission", async () => {
  const original = fetch,
    v: Vault = { host: installId(join(dir, "c")), profiles: [] };
  const exchange = vi.fn(async () =>
    Response.json({
      id_token: "test",
      access_token: "synthetic",
      expires_in: 300,
      scope: "openid",
    }),
  );
  vi.stubGlobal("fetch", exchange);
  const account = new Account(
    v,
    () => {},
    async (_, client) => ({ name: client, sub: client }),
  );
  let target = "";
  for (const name of ["alpha", "beta"]) {
    await account.login(
      -1,
      async (href) => {
        const q = new URL(href).searchParams;
        target =
          q.get("redirect_uri") +
          "?state=" +
          q.get("state") +
          "&code=test&client_id=" +
          name;
        expect(
          (await original(target.replace("/auth/callback", "/other"))).status,
        ).toBe(400);
        await original(target);
      },
      new AbortController().signal,
    );
    expect(account.current?.name).toBe(name);
    await expect(original(target)).rejects.toThrow();
    await expect(account.access()).rejects.toThrow();
  }
  expect(exchange).toHaveBeenCalledTimes(2);
  await account.logout();
  expect(v.profiles[1].tokens).toBeUndefined();
  expect(v.profiles[0].tokens).toBeDefined();
});
test("IPC requires exact window, main frame and document", () => {
  const w = {},
    f = {},
    h = "file:///index.html";
  expect(trusted(w, w, f, f, h + "#/demo", h)).toBe(true);
  expect(trusted({}, w, f, f, h, h)).toBe(false);
  expect(trusted(w, w, {}, f, h, h)).toBe(false);
  expect(trusted(w, w, f, f, h + "x", h)).toBe(false);
});
test.each([
  { op: "shell" },
  { op: "read", extra: 1 },
  { op: "delete", id: "x" },
  { op: "save", data: { ...blank, description: "a".repeat(50001) } },
  {
    op: "save",
    data: blank,
    resume: { name: "a.txt", bytes: new Uint8Array(8000001) },
  },
])("invalid IPC $op", (value) =>
  expect(command.safeParse(value).success).toBe(false),
);
test("owner guards, concurrent runs, export and preservation", () => {
  const db = connect(":memory:"),
    a = new Repo(db, "first", "First"),
    b = new Repo(db, "second", "Second"),
    demo = new Repo(db, "demo", "Demo");
  const id = a.save({ ...blank, title: "QA" }, undefined, {
    name: "a.txt",
    body: "PRIVATE",
  });
  const run = a.run(id, "1");
  expect(() => a.run(id, "1")).toThrow();
  for (const r of [b, demo])
    for (const action of [
      () => r.get(id),
      () => r.save(blank, id),
      () => r.remove(id),
      () => r.archive(id),
      () => r.resume(id),
      () => r.finish(id, run, "Ready"),
      () => r.topics(id, []),
    ])
      expect(action).toThrow();
  b.clear();
  demo.clear();
  const file = join(dir, "item.json");
  exportRecord(file, a.get(id));
  expect(readFileSync(file, "utf8")).not.toMatch(
    /PRIVATE|access_token|refresh_token/,
  );
  expect(() => exportRecord(file, {})).toThrow();
  expect(() => exportRecord(join(dir, "file.txt"), {})).toThrow();
  expect(a.resume(id)).toBe("PRIVATE");
  expect(userError(Error("PRIVATE"))).not.toContain("PRIVATE");
  db.close();
});
test.each([
  "127.0.0.1",
  "10.0.0.2",
  "169.254.1.1",
  "::1",
  "fc00::1",
  "fe80::1",
  "::ffff:127.0.0.1",
  "192.168.1.2",
  "2001:db8::1",
])("non-public %s", (address) => expect(publicAddress(address)).toBe(false));
test.each([
  "file:///x",
  "data:text/plain,x",
  "ftp://example.org",
  "https://test@example.org",
])("scheme and credential check %s", (value) =>
  expect(url.safeParse(value).success).toBe(false),
);
test("mixed resolution and deadline", async () => {
  await expect(
    destination("https://example.org", async () => [
      { family: 4, address: "8.8.8.8" },
      { family: 4, address: "10.0.0.1" },
    ]),
  ).rejects.toThrow();
  await expect(
    destination(
      "https://example.org",
      () => new Promise(() => {}),
      AbortSignal.timeout(10),
    ),
  ).rejects.toThrow();
});
test.each([302, 200, 415])(
  "pinned request with no credentials and bounded response %i",
  async (status) => {
    const spy = vi.spyOn(https, "get").mockImplementation(((
      u: URL,
      options: https.RequestOptions,
      done: (s: Readable) => void,
    ) => {
      expect(Object.keys(options.headers ?? {})).toEqual([
        "User-Agent",
        "Accept",
      ]);
      expect(options.agent).toBe(false);
      expect(options.lookup).toBeTypeOf("function");
      const res = Object.assign(Readable.from([Buffer.alloc(3000001)]), {
        statusCode: status === 415 ? 200 : status,
        headers: {
          location: "https://localhost",
          "content-type": status === 415 ? "image/png" : "text/html",
        },
      });
      done(res);
      return res;
    }) as unknown as typeof https.get);
    await expect(
      page("https://8.8.8.8/", AbortSignal.timeout(1000)),
    ).rejects.toThrow(
      status === 302 ? /public/ : status === 415 ? /unavailable/ : /large/,
    );
    expect(spy).toHaveBeenCalledTimes(1);
  },
);
test.each([
  ["../sample.txt", "hello"],
  ["a.exe", "abc"],
  ["a.txt", "%PDF-1"],
  ["a.pdf", "plain"],
  ["a.docx", "plain"],
  ["a.txt", "\0"],
])(
  "unusable attachment %s",
  async (name, data) =>
    await expect(resumeText(name, Buffer.from(data))).rejects.toThrow(),
);
test("oversized input", async () =>
  await expect(resumeText("a.txt", new Uint8Array(8000001))).rejects.toThrow());
test("word archive budget and malformed archive", async () => {
  const doc = new JSZip();
  doc.file("word/document.xml", "a".repeat(4100000));
  await expect(
    word(
      await doc.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }),
    ),
  ).rejects.toThrow();
  await expect(word(Buffer.from("PK"))).rejects.toThrow();
});
test("parser deadline", async () =>
  await expect(
    readDocument(
      resolve("dist/main/document-worker.cjs"),
      new Uint8Array(),
      false,
      1,
    ),
  ).rejects.toThrow(/timeout/));
test("invalid PDF", async () =>
  await expect(
    readDocument(
      resolve("dist/main/document-worker.cjs"),
      Buffer.from("%PDF-1.7\ninvalid"),
      true,
    ),
  ).resolves.toBe(""));

test("MIME mismatch", async () =>
  await expect(
    resumeText("a.txt", Buffer.from("valid"), "application/pdf"),
  ).rejects.toThrow());
test("credential containers require profile, host and valid active index", async () => {
  const { readVault } = await import("../../src/main/auth");
  expect(() => readVault('{"profiles":[]}')).toThrow();
  expect(() => readVault('{"host":"x","profiles":[],"active":8}')).toThrow();
});
