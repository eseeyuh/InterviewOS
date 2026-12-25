import JSZip from "jszip";
import { test, expect, _electron as electron } from "@playwright/test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
test("desktop workspace and SQLite restart", async () => {
  const dir = mkdtempSync(join(tmpdir(), "interviewos-"));
  const launch = () =>
    electron.launch({
      args: ["--user-data-dir=" + dir, "."],
      timeout: 15000,
    });
  let app = await launch();
  try {
    let page = await app.firstWindow();
    await page.waitForSelector("button");
    expect(
      await page.evaluate(() => [
        typeof Reflect.get(window, "require"),
        typeof Reflect.get(window, "process"),
        typeof Reflect.get(window, "ipcRenderer"),
        typeof Reflect.get(window, "interview"),
      ]),
    ).toEqual(["undefined", "undefined", "undefined", "function"]);
    expect(
      await app.evaluate(({ BrowserWindow }) =>
        (
          BrowserWindow.getAllWindows()[0].webContents as unknown as {
            getLastWebPreferences(): Electron.WebPreferences;
          }
        ).getLastWebPreferences(),
      ),
    ).toMatchObject({
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      webviewTag: false,
    });
    expect(await page.evaluate(() => window.open("about:blank") === null)).toBe(
      true,
    );
    const click = async (text: string) =>
      page.getByText(text, { exact: true }).first().click({ timeout: 7000 });
    await click("Explore Demo Mode");
    await expect(page.getByText("AI Engineer")).toBeVisible();
    await page.screenshot({ path: "test-results/interviews.png" });
    await page.getByLabel("Search interviews").fill("Canopy");
    await expect(page.getByText("Morrow Transit")).toBeHidden();
    await page.getByTitle("Archive", { exact: true }).click();
    await click("Archived");
    await page.getByTitle("Restore").click();
    await click("Show active");
    await click("Canopy Signal");
    const tabs = page.locator(".tabs button");
    await expect(tabs).toHaveText([
      "Overview",
      "Company",
      "Role Analysis",
      "Interview Experiences",
      "Preparation Roadmap",
    ]);
    const cards = page.locator(".summary section");
    await expect(cards).toHaveCount(3);
    const description = await cards.first().locator("p").innerText();
    await click("Company");
    await expect(cards).toHaveCount(2);
    await expect(cards.first().locator("p")).toHaveText(description);
    await click("Role Analysis");
    await expect(cards).toHaveCount(2);
    await expect(cards.locator("p")).toHaveCount(0);
    await expect(cards.locator("li").first()).toBeVisible();
    await click("Interview Experiences");
    await expect(page.getByText("Predicted interview questions")).toBeVisible();
    await click("Preparation Roadmap");
    await page.screenshot({ path: "test-results/roadmap.png" });
    await page.getByRole("checkbox").first().uncheck();
    await expect(page.getByText("4 of 10 topics completed")).toBeVisible();
    await click("Add topic");
    await page.getByLabel("title", { exact: true }).fill("Independent study");
    await click("Save topic");
    await expect(page.getByText("Independent study")).toBeVisible();
    await page.getByLabel("Completion").selectOption("Completed");
    await expect(page.getByText("Independent study")).toBeHidden();
    await page.getByLabel("Completion").selectOption("All topics");
    await page.getByTitle("Edit topic").click();
    await page
      .getByLabel("title", { exact: true })
      .fill("Personal preparation");
    await click("Save topic");
    await expect(page.getByText("Personal preparation")).toBeVisible();
    await click("New Interview");
    await click("Save draft");
    await expect(page.getByText("Untitled interview")).toBeVisible();
    await page.getByTitle("Edit interview").click();
    await page.getByLabel("Company name").fill("Test office");
    await page.locator("input[type=file]").setInputFiles({
      name: "test.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("private text fixture"),
    });
    await click("Save changes");
    await expect(
      page.getByRole("heading", { level: 1, name: "Test office" }),
    ).toBeVisible();
    const doc = new JSZip();
    doc.file(
      "word/document.xml",
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>private text fixture</w:t></w:r></w:p></w:body></w:document>',
    );
    const pdf = await app.evaluate(async ({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].webContents.printToPDF({}),
    );
    writeFileSync(
      "test-results/synthetic.pdf",
      Buffer.from(Object.values(pdf)),
    );
    for (const [name, buffer] of [
      ["resume.docx", await doc.generateAsync({ type: "nodebuffer" })],
      ["resume.pdf", Buffer.from(Object.values(pdf))],
    ] as const) {
      await page.getByTitle("Edit interview").click();
      await page
        .locator("input[type=file]")
        .setInputFiles({ name, mimeType: "application/octet-stream", buffer });
      await expect(page.getByText(name)).toBeVisible();
      await click("Save changes");
      await expect(
        page.getByRole("heading", { level: 1, name: "Test office" }),
      ).toBeVisible();
    }
    await app.evaluate(
      ({ dialog }, filePath) => {
        dialog.showSaveDialog = async () => ({ filePath, canceled: false });
      },
      join(dir, "export.json"),
    );
    await page.getByTitle("Export JSON").click();
    await expect(page.getByText("Interview exported.")).toBeVisible();
    expect(readFileSync(join(dir, "export.json"), "utf8")).not.toContain(
      "private text fixture",
    );
    page.once("dialog", (d) => d.accept());
    await page.getByTitle("Delete interview").click();
    await expect(page.getByText("AI Engineer")).toBeVisible();
    await expect(page.getByText("Test office")).toBeHidden();
    await click("Settings");
    await click("Light");
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setSize(900, 650),
    );
    await page.getByTitle("Toggle sidebar").click();
    await expect(page.getByText("Appearance")).toBeVisible();
    await page.getByTitle("Toggle sidebar").click();
    await click("Dark");
    await app.close();
    app = await launch();
    page = await app.firstWindow();
    await click("Explore Demo Mode");
    await click("Canopy Signal");
    await click("Preparation Roadmap");
    await expect(page.getByText("Personal preparation")).toBeVisible();
    await expect(page.getByText("4 of 11 topics completed")).toBeVisible();
    await click("Settings");
    await click("Exit Demo Mode");
    await expect(page.getByText("Continue with ChatGPT")).toBeVisible();
  } finally {
    await app.close();
  }
});
