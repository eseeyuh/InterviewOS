import { randomUUID } from "node:crypto";
import { blank, stages, steps, type Content } from "../shared";
import type { Repo } from "./database";
const examples = [
  {
    company: "Canopy Signal",
    title: "AI Engineer",
    city: "London",
    country: "UK",
    description:
      "Build reliable document search for field engineers. Own retrieval evaluation, Python APIs and production monitoring.",
    insights: [
      [
        "Product and customers",
        "Maintenance teams use Canopy Signal to find repair procedures across equipment manuals.",
      ],
      [
        "Retrieval quality",
        "Similar model numbers can return a procedure for the wrong machine. Explain how you would measure and reduce this risk.",
      ],
      [
        "Manual search",
        "The search service combines keyword matches and embedding retrieval. Prepare to discuss Python, indexing and reranking.",
      ],
      [
        "Critical · Search evaluation",
        "Design relevance tests for technical queries. Explain trade-offs between recall, precision and latency.",
      ],
    ],
    questions: [
      "How would you debug a drop in recall after reindexing?",
      "When would you choose sparse retrieval over dense retrieval?",
    ],
    groups: {
      "Retrieval systems": [
        "Compare sparse and dense retrieval",
        "Choose chunk boundaries for manuals",
        "Design a hybrid ranking strategy",
        "Handle stale index entries",
      ],
      "Evaluation & reliability": [
        "Build a labelled query set",
        "Compare recall@k and MRR",
        "Diagnose latency regressions",
      ],
      "Python & coding": [
        "Implement top-k selection with a heap",
        "Analyse time and space complexity",
        "Test a batched inference endpoint",
      ],
    },
  },
  {
    company: "Morrow Transit",
    title: "Data Analyst",
    city: "Manchester",
    country: "UK",
    description:
      "Help operations managers understand demand, punctuality and route performance through SQL and dashboards.",
    insights: [
      [
        "Service and customers",
        "Morrow Transit operates commuter shuttles for employers and campuses.",
      ],
      [
        "Peak demand",
        "Changes in hybrid working can make seat demand less predictable. Consider how to separate weekday patterns from long-term trends.",
      ],
      [
        "Operations dashboard",
        "Route-level dashboards surface late trips and occupancy. SQL is central to the reporting workflow.",
      ],
      [
        "High · Stakeholder communication",
        "Give a concise example of turning a confusing metric into a decision for a nontechnical audience.",
      ],
    ],
    questions: [
      "Why do you want to work in transport analytics?",
      "Tell me about a time you questioned a KPI.",
    ],
    groups: {
      "Company & motivation": [
        "Explain the commuter shuttle business",
        "Connect your experience to transit operations",
        "Prepare two recruiter questions",
      ],
      "Experience stories": [
        "Describe a dashboard that changed a decision",
        "Explain a data quality issue to a manager",
        "Summarise a stakeholder disagreement",
      ],
      "Role fundamentals": [
        "Define an on-time arrival metric",
        "Explain how duplicate rows affect counts",
      ],
    },
  },
];
const demoProfiles = [
  {
    companyDescription:
      "Canopy Signal builds a document search service for maintenance teams. Field engineers use it to find repair instructions in large equipment manuals, check the model number and trace a recommendation to the relevant page before they start work on a machine.",
    roleImportance:
      "Maintenance teams need a reliable way to distinguish between similar machine models. An AI engineer could improve how the service ranks competing procedures, test whether each result matches the requested equipment and monitor regressions when new manuals arrive. Those checks could help engineers find the correct repair instructions under time pressure.",
    qualifications: [
      "Experience building retrieval services",
      "Python API development",
      "Relevance testing",
      "Production monitoring",
    ],
    technicalSkills: [
      "Python",
      "API development",
      "Document retrieval",
      "Ranking evaluation",
      "Production monitoring",
    ],
    professionalSkills: [
      "Problem-solving",
      "Technical communication",
      "Attention to detail",
    ],
  },
  {
    companyDescription:
      "Morrow Transit operates commuter shuttles for employers and university campuses. Its operations team tracks demand, punctuality and seat occupancy across routes. Planners use those measures to adjust peak schedules as hybrid working patterns change the number of passengers travelling each weekday.",
    roleImportance:
      "Route planners need to distinguish a short dip in demand from a lasting change in commuter behaviour. A data analyst could compare similar weekdays, check records for duplicates and show how late departures affect passengers. These findings could help operations managers decide where an additional shuttle would have the greatest impact.",
    qualifications: [
      "Experience with operational data",
      "SQL reporting",
      "Dashboard development",
      "Presenting route performance to managers",
    ],
    technicalSkills: [
      "SQL",
      "Dashboard development",
      "Demand analysis",
      "Data quality checks",
    ],
    professionalSkills: [
      "Stakeholder communication",
      "Analytical thinking",
      "Attention to detail",
    ],
  },
];
export function seed(repo: Repo) {
  examples.forEach((e, i) => {
    const id = repo.save({
      ...blank,
      company: e.company,
      title: e.title,
      city: e.city,
      country: e.country,
      description: e.description,
      stage: stages[i ? 0 : 1],
    });
    const run = repo.run(id, "fictional");
    steps.forEach((_, step) => {
      if (![0, 6, 9, 10].includes(step)) return;
      let content: Content = {};
      if (step === 10) {
        const d = demoProfiles[i];
        const rows = (names: string[]) =>
          names.map((text) => ({ text, source: "input" }));
        content.brief = {
          companyName: e.company,
          companyDescription: d.companyDescription,
          roleImportance: d.roleImportance,
          officialWebsite: "",
          evidence: [],
          relevantProjects: [
            {
              name: e.insights[2][0],
              purpose: e.insights[2][1].split(". ")[0] + ".",
              source: "input",
            },
          ],
          qualifications: rows(d.qualifications),
          technicalSkills: rows(d.technicalSkills),
          professionalSkills: rows(d.professionalSkills),
          businessChallenges: [e.insights[1][0]],
          relevantTechnologies: [],
        };
      }
      if (step === 6) content = { reported: [], predicted: e.questions };
      repo.section(id, run, {
        step,
        status: "Completed",
        content,
        error: "",
        updated: "",
      });
    });
    repo.topics(
      id,
      Object.entries(e.groups).flatMap(([category, items], g) =>
        items.map((title: string, k: number) => ({
          id: randomUUID(),
          category,
          title,
          objective: "",
          priority:
            k === 0
              ? ("Critical" as const)
              : k === 1
                ? ("High" as const)
                : ("Medium" as const),
          basis: e.insights[g + 1][0],
          refs: ["input"],
          custom: false,
          done: g === 0 || (g === 1 && k === 0 && !i),
        })),
      ),
    );
    repo.finish(id, run, "Ready");
  });
}
