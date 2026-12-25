import { chromium, expect } from "@playwright/test";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import JSZip from "jszip";
const executablePath = resolve(
  process.argv[2] ?? "release-security/win-unpacked/InterviewOS.exe",
);
const ids = new Set();
for (let i = 0; i < 2; i++) {
  const dir = mkdtempSync(join(tmpdir(), "ios-production-"));
  let id;
  for (let round = 0; round < 2; round++) {
    // Use an inherited Chromium pipe only. No listening port, Node inspector or sandbox override.
    const ctx = await chromium.launchPersistentContext(dir, {
      executablePath,
      headless: false,
      ignoreDefaultArgs: true,
      args: ["--remote-debugging-pipe", "--user-data-dir=" + dir],
      timeout: 15000,
    });
    try {
      const p = ctx.pages()[0];
      p.setDefaultTimeout(6500);
      const click = (text) =>
        p.getByText(text, { exact: true }).first().click();
      await expect(p.getByText("Explore Demo Mode")).toBeVisible();
      await expect(p.getByText("Continue with ChatGPT")).toBeVisible();
      expect(existsSync(join(dir, "session.vault"))).toBe(false);
      expect(
        await p.evaluate(() => [
          typeof window.require,
          typeof window.process,
          typeof window.ipcRenderer,
          typeof window.interview,
        ]),
      ).toEqual(["undefined", "undefined", "undefined", "function"]);
      const host = readFileSync(join(dir, "installation.id"), "utf8");
      if (!round) {
        expect(ids.has(host)).toBe(false);
        ids.add(host);
        id = host;
        const db = new DatabaseSync(join(dir, "interviews.sqlite"), {
          readOnly: true,
        });
        for (const table of ["accounts", "interviews"])
          expect(db.prepare("SELECT COUNT(*) n FROM " + table).get().n).toBe(0);
        db.close();
      } else expect(host).toBe(id);
      await click("Explore Demo Mode");
      await click("Canopy Signal");
      await click("Preparation Roadmap");
      if (!round) await p.getByRole("checkbox").first().uncheck();
      await expect(p.getByText("4 of 10 topics completed")).toBeVisible();
      if (!round && !i) {
        const zip = new JSZip();
        zip.file(
          "word/document.xml",
          "<w:document><w:body><w:p><w:t>Synthetic skills</w:t></w:p></w:body></w:document>",
        );
        for (const [name, buffer] of [
          ["sample.docx", await zip.generateAsync({ type: "nodebuffer" })],
          ["sample.pdf", readFileSync("test-results/synthetic.pdf")],
        ]) {
          await click("New Interview");
          await p.getByLabel("Company name").fill(name);
          await p.locator("input[type=file]").setInputFiles({
            name,
            mimeType: "application/octet-stream",
            buffer,
          });
          await click("Save draft");
          await expect(
            p.getByRole("heading", { level: 1, name }),
          ).toBeVisible();
        }
      }
      console.log("Clean profile", i + 1, "launch", round + 1, "passed");
    } finally {
      await ctx.close();
    }
  }
}
