import { test, expect, _electron as electron } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
test("simulated streamed partial research, resume, preserve completed topics on restart", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ios-test-"));
  const launch = () =>
    electron.launch({
      args: ["--user-data-dir=" + dir, resolve("tests/e2e/fixture.mjs")],
      timeout: 12000,
    });
  let app = await launch();
  try {
    let page = await app.firstWindow();
    let leaked = false;
    const observe = (line: string) => {
      if (line.includes("synthetic-isolation-canary")) leaked = true;
    };
    page.on("console", (msg) => observe(msg.text()));
    app.process().stdout?.on("data", (chunk) => observe(String(chunk)));
    app.process().stderr?.on("data", (chunk) => observe(String(chunk)));
    page.setDefaultTimeout(6000);
    await page.waitForSelector("button");
    expect(
      JSON.stringify(
        await page.evaluate(() =>
          Reflect.get(window, "interview")({ op: "read" }),
        ),
      ),
    ).not.toContain("synthetic-isolation-canary");
    expect(
      await app.evaluate(({ app, safeStorage }) => ({
        available: safeStorage.isEncryptionAvailable(),
        dir: app.getPath("userData"),
      })),
    ).toEqual({ available: true, dir });
    expect(
      (await import("node:fs"))
        .readFileSync(join(dir, "session.vault"))
        .includes("synthetic-isolation-canary"),
    ).toBe(false);
    await page.getByRole("link", { name: "New Interview" }).first().click();
    await page.getByLabel("Job title").fill("Data Analyst");
    await page.getByRole("button", { name: "Start research" }).click();
    await expect(page.getByText("Incomplete", { exact: true })).toBeVisible();
    const count = () =>
      app.evaluate(() => Reflect.get(globalThis, "researchCalls"));
    expect(await count()).toBe(3);
    const roadmap = () =>
      page.locator(".tabs").getByText("Preparation Roadmap").click();
    await roadmap();
    await expect(page.getByText(/Preliminary roadmap/)).toBeVisible();
    await page.getByRole("checkbox", { name: "Explain SQL joins" }).check();
    await expect(page.getByText("1 of 1 topics completed")).toBeVisible();
    await page.getByText("Overview", { exact: true }).click();
    expect(await count()).toBe(3);
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Resume research" }).click();
    await expect(page.getByText("Ready", { exact: true })).toBeVisible();
    expect(await count()).toBe(5);
    await expect(page.locator(".research-state details")).not.toHaveAttribute(
      "open",
      "",
    );
    const description = await page
      .locator(".summary section")
      .first()
      .locator("p")
      .innerText();
    await page.locator(".tabs").getByText("Company", { exact: true }).click();
    await expect(
      page.locator(".summary section").first().locator("p"),
    ).toHaveText(description);
    await page.locator(".tabs").getByText("Role Analysis").click();
    await expect(page.locator(".skills li")).toHaveText([
      "SQL",
      "Communication",
    ]);
    expect(await count()).toBe(5);
    await app.evaluate(
      ({ dialog }, filePath) => {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath });
      },
      join(dir, "synthetic.json"),
    );
    const snapshot = await page.evaluate(async () => {
      const bridge = Reflect.get(window, "interview");
      const response = await bridge({ op: "read" });
      await bridge({ op: "export", id: response.state.items[0].id });
      return JSON.stringify([
        response,
        localStorage,
        sessionStorage,
        document.body.innerText,
      ]);
    });
    expect(snapshot).not.toContain("synthetic-isolation-canary");
    const { readFileSync } = await import("node:fs");
    for (const name of ["interviews.sqlite", "synthetic.json"])
      expect(
        readFileSync(join(dir, name)).includes("synthetic-isolation-canary"),
      ).toBe(false);
    await app.close();
    expect(leaked).toBe(false);
    app = await launch();
    page = await app.firstWindow();
    await page.getByText("Open interview").click();
    await roadmap();
    await expect(
      page.getByRole("checkbox", { name: "Explain SQL joins" }),
    ).toBeChecked();
    await expect(
      page.getByRole("checkbox", { name: "Design a cohort query" }),
    ).not.toBeChecked();
    await expect(page.getByText("1 of 2 topics completed")).toBeVisible();
    await expect(page.getByText(/Preliminary roadmap/)).toHaveCount(0);
  } finally {
    await app.close();
  }
});
