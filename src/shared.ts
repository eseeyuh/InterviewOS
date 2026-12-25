import { z } from "zod";
export const stages = [
  "Screening Interview",
  "Technical & Coding Interview",
] as const;
export const steps = [
  "Input",
  "Identification",
  "Company",
  "Business Challenges",
  "Projects & Tech Stack",
  "Role Analysis",
  "Interview Experiences",
  "Candidate",
  "Evidence",
  "Preparation Roadmap",
  "Company and role",
] as const;
export const priorities = ["Critical", "High", "Medium", "Low"] as const;
export const statuses = [
  "Draft",
  "Researching",
  "Incomplete",
  "Ready",
  "Failed",
] as const;
export const line = z.string().trim().max(400);
export const url = z
  .url({ protocol: /^https?$/ })
  .max(2048)
  .refine((v) => {
    if (!URL.canParse(v)) return false;
    const u = new URL(v);
    return (
      /^https?:\/\/[^/]/i.test(v) &&
      !/[\\\s<>"\u0000-\u001f]/.test(v) &&
      !u.username &&
      !u.password
    );
  }, "Credentials in link");
export const draft = z.strictObject({
  company: line,
  title: line,
  country: line,
  city: line,
  description: z.string().trim().max(50000),
  url: z.union([z.literal(""), url]),
  date: z.union([z.literal(""), z.iso.date()]),
  stage: z.union([z.literal(""), z.enum(stages)]),
});
export type Draft = z.infer<typeof draft>;
export const blank: Draft = {
  company: "",
  title: "",
  city: "",
  country: "",
  description: "",
  stage: "",
  date: "",
  url: "",
};
export const meaningful = (d: Draft) =>
  !!(d.company || d.title || d.description || d.url);
export const custom = z.strictObject({
  title: line.min(1),
  category: line.min(1),
  priority: z.enum(priorities),
  objective: line,
});
export const suggested = custom.extend({
  objective: line.default(""),
  basis: line.min(1),
  refs: z.array(z.string().max(2048)).max(8).default([]),
});
export type Topic = z.infer<typeof suggested> & {
  id: string;
  done: boolean;
  custom: boolean;
};
export const finding = z.strictObject({
  heading: line.min(1),
  detail: z.string().trim().min(1).max(1600),
  state: z.enum(["Confirmed", "Inferred", "Unverified", "Not found"]),
  refs: z.array(z.string().max(2048)).max(8).default([]),
});
export const report = z.strictObject({
  findings: z.array(finding).min(1).max(30),
});
export const experiences = z.strictObject({
  reported: z
    .array(
      z.strictObject({
        company: line.min(1),
        position: line.min(1),
        location: line.default(""),
        stage: line.default(""),
        date: line.default(""),
        topics: line.default(""),
        questions: z.array(line.min(1)).max(30),
        source: z.string().max(2048),
        relevance: line.min(1),
      }),
    )
    .max(15),
  predicted: z.array(line.min(1)).max(20),
});
export const roadmap = z.strictObject({
  topics: z.array(suggested).min(1).max(60),
});
export type Source = {
  id: string;
  url: string;
  title: string;
  kind: string;
  published: string;
  retrieved: string;
  section: number;
};
// Preserve the original numeric keys so old research and source references remain readable.
export const workflow = [0, 10, 6, 9] as const;
const label = z.string().trim().min(1).max(80);
const attributed = z.strictObject({
  text: z.string().trim().min(1).max(155),
  source: z.string().max(2048),
});
const skill = attributed.extend({ text: label });
export const brief = z.strictObject({
  companyName: line,
  roleTitle: line.optional(),
  responsibilities: z
    .array(z.string().trim().min(1).max(120))
    .max(4)
    .optional(),
  companyDescription: z.string().trim().max(660),
  officialWebsite: z.union([z.literal(""), url]),
  evidence: z.array(url).max(6),
  relevantProjects: z
    .array(
      z.strictObject({
        name: label,
        purpose: z.string().trim().min(1).max(195),
        source: z.string().max(2048),
      }),
    )
    .max(5),
  roleImportance: z.string().trim().max(810),
  qualifications: z.array(attributed).max(8),
  technicalSkills: z.array(skill).max(18),
  professionalSkills: z.array(skill).max(10),
  businessChallenges: z.array(z.string().trim().min(1).max(125)).max(4),
  relevantTechnologies: z.array(label).max(12),
});
export type Brief = z.infer<typeof brief>;
export type Content = Partial<
  z.infer<typeof report> & z.infer<typeof experiences>
> & {
  brief?: Brief;
  cached?: boolean;
  note?: string;
  degraded?: boolean;
  preliminary?: boolean;
  gaps?: number[];
};
export type Section = {
  step: number;
  status: "Pending" | "Running" | "Completed" | "Failed" | "Skipped";
  content: Content;
  error: string;
  updated: string;
};
export type Interview = Draft & {
  id: string;
  archived: boolean;
  status: (typeof statuses)[number];
  resume: string;
  sections: Section[];
  topics: Topic[];
  sources: Source[];
};
export type State = {
  account: string;
  demo: boolean;
  models: { slug: string; display_name: string }[];
  model: string;
  warning: string;
  version: string;
  active?: number;
  profiles: string[];
  items: Interview[];
  busy: string;
};
export function progress(topics: Topic[]) {
  const count = topics.filter((t) => t.done).length;
  return {
    count,
    percent: topics.length ? Math.round((100 * count) / topics.length) : 0,
  };
}
const id = z.uuid();
const action = <T extends string>(v: T) =>
  z.object({ op: z.literal(v) }).strict();
const item = <T extends string>(v: T) => action(v).extend({ id });
export const command = z.discriminatedUnion("op", [
  action("read"),
  action("demo"),
  action("logout"),
  action("cancel"),
  action("clear"),
  action("login").extend({ profile: z.number().int().min(-1) }),
  action("model").extend({ slug: line }),
  action("extract").extend({ url }),
  action("open").extend({ url }),
  action("save").extend({
    id: id.optional(),
    data: draft,
    resume: z
      .union([
        z.literal(""),
        z.strictObject({
          name: line
            .min(1)
            .max(180)
            .regex(
              /^[^\\/:*?"<>|\u0000-\u001f\u202a-\u202e]+\.(txt|docx|pdf)$/i,
            ),
          mime: z.string().max(120).optional(),
          bytes: z.instanceof(Uint8Array).refine((b) => b.length <= 8_000_000),
        }),
      ])
      .optional(),
  }),
  item("delete"),
  item("archive"),
  item("export"),
  item("research").extend({ step: z.literal(workflow).optional() }),
  item("topic").extend({ topic: id.optional(), data: custom }),
  item("change").extend({
    topic: id,
    mode: z.enum(["toggle", "remove", "up", "down"]),
  }),
]);
export type Command = z.infer<typeof command>;
export type Reply = {
  state: State;
  extracted?: Partial<Draft>;
  saved?: string;
  error?: string;
  message?: string;
};
export type Bridge = (cmd: Command) => Promise<Reply>;
