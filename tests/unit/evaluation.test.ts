import { test, expect } from "vitest";
import { roadmap, stages, report, type Source } from "../../src/shared";
import { validate } from "../../src/main/research";
import { instructions } from "../../src/main/prompts";
import { parseJob } from "../../src/main/extract";
import { stream } from "../../src/main/provider";
const source: Source = {
  id: "hit1",
  url: "https://example.org/report",
  kind: "Synthetic",
  title: "Fixture",
  section: 6,
  published: "",
  retrieved: "2026-01-01",
};
const cases = [
  {
    position: "Data Analyst",
    skill: "SQL",
    stage: stages[0],
    intent: "motivation",
    question: "Why use SQL in operations?",
    topic: "Explain motivation for SQL reporting",
  },
  {
    position: "Frontend Engineer",
    skill: "React",
    stage: stages[1],
    intent: "testing",
    question: "How would you test a React component?",
    topic: "React component testing",
  },
  {
    position: "Nurse",
    skill: "Triage",
    stage: stages[0],
    intent: "behavioural",
    question: "What is your triage experience?",
    topic: "Triage behavioural examples",
  },
  {
    position: "AI Engineer",
    skill: "Retrieval",
    stage: stages[1],
    intent: "complexity",
    question: "How do you evaluate retrieval?",
    topic: "Retrieval complexity trade-offs",
  },
];
test.each(cases)(
  "synthetic extraction and output rubric for $position",
  (fixture) => {
    const { position, skill, stage, intent, question, topic } = fixture;
    const vacancy = parseJob(
      '<script type="application/ld+json">' +
        JSON.stringify({
          "@type": "JobPosting",
          title: position,
          qualifications: skill,
        }) +
        "</script>",
    );
    expect(vacancy.title).toBe(position);
    expect(vacancy.description).toContain(skill);
    const candidate = {
      company: "Sample",
      position,
      location: "",
      stage,
      date: "",
      topics: skill,
      questions: [question],
      source: source.url,
      relevance: "Exact",
    };
    const checked = validate(
      6,
      {
        reported: [
          candidate,
          { ...candidate, source: "https://example.org/unsupported" },
        ],
        predicted: ["Describe your strengths."],
      },
      [source],
      false,
    );
    expect(checked.reported).toHaveLength(1);
    expect(checked.reported![0].questions[0].toLowerCase()).toContain(
      skill.toLowerCase(),
    );
    expect(checked.reported![0].source).toEqual(source.id);
    expect(checked.predicted).toEqual(["Describe your strengths."]);
    const result = roadmap.parse({
      topics: [
        {
          category: position,
          title: topic,
          priority: "High",
          objective: "",
          basis: skill,
          refs: ["input"],
        },
      ],
    });
    expect(result.topics[0].title).toContain(skill);
    expect(result.topics[0].title).toContain(intent);
    expect(instructions(9, stage, false)).toContain(intent);
  },
);
test("unsupported claims downgraded and malformed results rejected", () => {
  const f = {
    heading: "Stack",
    detail: "Uses SQL",
    state: "Confirmed",
    refs: ["https://example.org/unknown"],
  };
  const result = validate(
    2,
    { findings: [f, { ...f, refs: [source.url] }] },
    [source],
    false,
  );
  expect(result.findings?.map((v) => v.state)).toEqual([
    "Unverified",
    "Confirmed",
  ]);
  expect(
    report.safeParse({ findings: [{ ...f, state: "Probably" }] }).success,
  ).toBe(false);
  expect(roadmap.safeParse({ topics: [] }).success).toBe(false);
});
test("stream references originate in server tool results and annotations only", async () => {
  const output = [
    {
      type: "web_search_call",
      status: "completed",
      action: { sources: [{ url: source.url }, { url: "javascript:void(0)" }] },
    },
    {
      type: "message",
      content: [
        {
          type: "output_text",
          text: "{}",
          annotations: [
            { type: "url_citation", url: source.url, title: "Report" },
          ],
        },
      ],
    },
  ];
  const r = await stream(
    new Response(
      "data: " +
        JSON.stringify({ type: "response.completed", response: { output } }) +
        "\n\n",
    ),
    6,
  );
  expect(r.sources.map((s) => s.url)).toEqual([source.url]);
});
