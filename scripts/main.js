import { createRequire } from "node:module";
import { renameSync } from "node:fs";
createRequire(import.meta.url)("electron");
renameSync("dist/main/index.cjs", "dist/main.cjs");
