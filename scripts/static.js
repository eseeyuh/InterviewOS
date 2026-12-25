import { readFileSync, readdirSync } from "node:fs";
import { strict as assert } from "node:assert";
const read = (f) => readFileSync(f, "utf8");
const main = read("src/main/index.ts"),
  bridge = read("src/preload.ts");
for (const control of [
  "contextIsolation: true",
  "webSecurity: true",
  "nodeIntegration: false",
  "sandbox: true",
  "webviewTag: false",
  "devTools: !app.isPackaged",
  "!trusted(",
  "command.safeParse(",
  "setWindowOpenHandler",
  "checkStore();",
  "destination(c.url)",
])
  assert(main.includes(control), control);
assert.equal(main.match(/ipcMain\.handle\(/g)?.length, 1);
assert.equal(bridge.match(/ipcRenderer\./g)?.length, 1);
assert(bridge.includes('ipcRenderer.invoke("interview", cmd)'));
assert.doesNotMatch(read("index.html"), /unsafe-inline|unsafe-eval|https?:/);
for (const file of readdirSync("src", { recursive: true }).filter((x) =>
  /\.tsx?$/.test(x),
)) {
  const src = read("src/" + file);
  assert.doesNotMatch(
    src,
    /dangerouslySetInnerHTML|\.innerHTML\s*=|eval\(|new Function\(|child_process|executeJavaScript\(|webSecurity:\s*false|nodeIntegration:\s*true/,
    file,
  );
  if (!file.startsWith("main"))
    assert.doesNotMatch(
      src,
      /access_token|refresh_token|session\.vault|safeStorage|shell\.openExternal/,
      file,
    );
  if (!file.endsWith("index.ts"))
    assert.doesNotMatch(src, /shell\.openExternal/, file);
}
for (const f of readdirSync(".github/workflows")) {
  const yaml = read(".github/workflows/" + f);
  assert.doesNotMatch(yaml, /pull_request_target|write-all|secrets\./);
  for (const line of yaml.split("\n").filter((x) => x.includes("uses:")))
    assert.match(line, /@[0-9a-f]{40}\s*$/);
}
const lock = JSON.parse(read("package-lock.json")).packages;
for (const [name, p] of Object.entries(lock))
  if (name && !p.inBundle)
    assert(
      p.resolved.startsWith("https://registry.npmjs.org/") &&
        p.integrity.startsWith("sha512-"),
      name,
    );
console.log(
  "Renderer, IPC, credentials, execution, workflows and lock checks passed",
);
