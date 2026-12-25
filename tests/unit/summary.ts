import type { Brief } from "../../src/shared";
export const sample: Brief = {
  companyName: "Example",
  companyDescription: "Example provides analytics for retailers.",
  officialWebsite: "https://example.org/",
  evidence: ["https://example.org/role"],
  roleImportance: "Better reports help retailers anticipate demand.",
  relevantProjects: [
    {
      name: "Sales",
      purpose: "Tracks demand across stores.",
      source: "https://example.org/role",
    },
  ],
  qualifications: [{ text: "Data analysis", source: "" }],
  technicalSkills: [{ text: "SQL", source: "input" }],
  professionalSkills: [{ text: "Communication", source: "" }],
  businessChallenges: ["Forecast accuracy"],
  relevantTechnologies: ["SQL"],
};
