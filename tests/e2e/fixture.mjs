// Synthetic main-process transport. This entry is outside dist and never ships.
import { app, safeStorage } from "electron";
import { writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname, basename } from "node:path";
app.whenReady().then(async () => {
  const root = resolve(app.getPath("userData"));
  if (
    dirname(root) !== resolve(tmpdir()) ||
    !basename(root).startsWith("ios-test-")
  )
    throw Error("Requires isolated temporary profile");
  const file = join(root, "session.vault");
  if (!existsSync(file))
    writeFileSync(
      file,
      safeStorage.encryptString(
        JSON.stringify({
          active: 0,
          host: "synthetic",
          profiles: [
            {
              sub: "synthetic",
              client: "mock",
              name: "Test fixture",
              tokens: {
                scope: "chatgpt.tokens.use.direct",
                access_token: "synthetic-isolation-canary",
                expires_in: 600,
                expires: Date.now() + 600000,
              },
            },
          ],
        }),
      ),
      { flag: "wx" },
    );
  let failed = false,
    generated = false;
  globalThis.fetch = async (url, init) => {
    if (url === "https://api.openai.com/v1/models")
      return Response.json({
        models: [
          { visibility: "list", slug: "fixture", display_name: "Fixture" },
        ],
      });
    if (url !== "https://api.openai.com/v1/responses")
      throw Error("No external calls permitted");
    if (String(init.body).includes("synthetic-isolation-canary"))
      throw Error("Unexpected secret in fixture payload");
    globalThis.researchCalls = (globalThis.researchCalls ?? 0) + 1;
    const prompt = JSON.parse(init.body).instructions;
    const data = (event) => "data: " + JSON.stringify(event) + "\n\n";
    if (prompt.includes("Identify the employer") && !failed) {
      failed = true;
      return new Response(data({ type: "response.incomplete" }));
    }
    const link = "https://example.org/fixture";
    const isRoadmap = prompt.includes("ordered checklist");
    const answer = isRoadmap
      ? {
          topics: [
            {
              category: "Data",
              title: generated ? "Design a cohort query" : "Explain SQL joins",
              basis: "Job",
              priority: "High",
            },
          ],
        }
      : prompt.includes("candidate reports")
        ? { reported: [], predicted: ["Explain a KPI."] }
        : {
            companyName: "Example",
            companyDescription: "Reporting for retailers.",
            officialWebsite: "https://example.org/",
            evidence: [link],
            relevantProjects: [
              { name: "Reporting", purpose: "Analyse metrics.", source: link },
            ],
            roleImportance: "Analysts help customers measure demand.",
            qualifications: [{ text: "Data analysis", source: "" }],
            technicalSkills: [{ text: "SQL", source: "" }],
            professionalSkills: [{ text: "Communication", source: "" }],
            businessChallenges: ["Demand forecasting"],
            relevantTechnologies: ["SQL"],
          };
    if (isRoadmap) generated = true;
    const output = isRoadmap
      ? []
      : [
          {
            type: "web_search_call",
            status: "completed",
            action: { sources: [{ url: link }] },
          },
        ];
    return new Response(
      data({
        type: "response.output_text.delta",
        output_index: 1,
        delta: JSON.stringify(answer),
      }) + data({ type: "response.completed", response: { output } }),
    );
  };
  await import("../../dist/main.cjs");
});
