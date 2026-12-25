import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const bom = JSON.parse(
  execFileSync(
    process.execPath,
    [process.env.npm_execpath, "sbom", "--omit=dev", "--sbom-format=cyclonedx"],
    { encoding: "utf8" },
  ),
);
const { version } = JSON.parse(
  readFileSync("node_modules/electron/package.json"),
);
const ref = "electron@" + version;
bom.metadata.component.type = "application";
bom.components.push({
  type: "framework",
  name: "electron",
  version,
  "bom-ref": ref,
  purl: "pkg:npm/" + ref,
});
bom.dependencies
  .find((x) => x.ref === bom.metadata.component["bom-ref"])
  .dependsOn.push(ref);
bom.dependencies.push({ ref, dependsOn: [] });
mkdirSync("release-security", { recursive: true });
writeFileSync(
  "release-security/InterviewOS.cdx.json",
  JSON.stringify(bom, null, 2),
);
console.log(bom.components.length, "production components including Electron");
