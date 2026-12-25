import { getCurrentFuseWire } from "@electron/fuses";
import { listPackage, extractFile, extractAll } from "@electron/asar";
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync, existsSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
const base = process.argv[2] ?? "release-security/win-unpacked";
const wire = await getCurrentFuseWire(join(base, "InterviewOS.exe"));
assert.deepEqual(
  [0, 2, 3, 4, 5].map((i) => wire[i]),
  [48, 48, 48, 49, 49],
);
const asar = join(base, "resources/app.asar");
assert(!existsSync(join(base, "resources/default_app.asar")));
const entries = listPackage(asar);
const disk = readdirSync(base, { recursive: true, withFileTypes: true })
  .filter((x) => x.isFile())
  .map((x) => join(x.parentPath, x.name));
for (const item of [...entries, ...disk])
  assert.doesNotMatch(
    item,
    /(?:^|[\\/])(?:\.env|tests?|\.git|session\.vault|installation\.id|user data|crashpad|cookies|preferences)(?:[\\/.]|$)|\.(?:sqlite.*|db|map|pdf|docx|pem|pfx|key|log|dmp|bak|vault)$/i,
  );
for (const f of disk) {
  const data = readFileSync(f);
  for (const marker of [
    "synthetic-isolation-canary",
    "ios-test-",
    "private text fixture",
    process.env.USERPROFILE,
  ].filter(Boolean))
    for (const enc of ["utf8", "utf16le"])
      assert(
        !data.includes(Buffer.from(marker, enc)),
        "Unexpected profile or test marker",
      );
}
const csp = extractFile(asar, "dist/index.html").toString();
assert(csp.includes("default-src 'none'") && !csp.includes("unsafe-"));
for (const item of [
  "dist/main.cjs",
  "dist/preload.cjs",
  "dist/main/document-worker.cjs",
])
  assert(extractFile(asar, join(item)).length);
const out = mkdtempSync(join(tmpdir(), "ios-asar-"));
extractAll(asar, out);
console.log(
  "Release files",
  disk.length,
  "ASAR entries",
  entries.length,
  "fuses",
  JSON.stringify(wire),
);
console.log(out);
