import { brief, type Brief, type Interview, type Source } from "../shared";
const key = (text: string) =>
  text
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[?.!]$/, "")
    .trim();
export function unique<T>(list: T[], name: (v: T) => string) {
  const seen = new Set<string>();
  return list.filter((x) => {
    const k = key(name(x));
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
function website(company: string, links: string[], proposed = "") {
  const brand = company
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(
      (x) =>
        x.length > 2 &&
        ![
          "the",
          "group",
          "inc",
          "ltd",
          "solutions",
          "limited",
          "company",
        ].includes(x),
    );
  for (const link of links) {
    const u = new URL(link);
    if (
      !/^(?:www\.)?[^.]+\.(?:[a-z]{2,12}|co\.uk|com\.au|co\.in)$/i.test(
        u.hostname,
      )
    )
      continue;
    if (u.protocol !== "https:" || u.port) continue;
    const label = u.hostname.replace(/^www\./, "").split(".")[0];
    if (!brand.includes(label) && brand.join("") !== label) continue;
    if (
      proposed &&
      new URL(proposed).hostname.replace(/^www\./, "") !==
        u.hostname.replace(/^www\./, "")
    )
      continue;
    return u.origin + "/";
  }
  return "";
}
export function verifyBrief(
  data: unknown,
  sources: Source[],
  job: Pick<Interview, "description" | "company" | "url">,
): Brief {
  const b = brief.parse(data);
  if (!job.description && !job.url) delete b.responsibilities;
  const links = new Set(sources.map((s) => s.url));
  const valid = (s: string) => (links.has(s) ? s : "");
  b.evidence = [...new Set(b.evidence.filter(valid))];
  b.officialWebsite = website(
    job.company || b.companyName,
    b.evidence,
    b.officialWebsite,
  );
  b.relevantProjects = unique(
    b.relevantProjects.filter((p) => valid(p.source)),
    (p) => p.name,
  );
  const requirements = (rows: Brief["technicalSkills"]) =>
    unique(
      rows
        .map((r) => ({
          ...r,
          source:
            r.source === "input" && job.description
              ? "input"
              : job.url && r.source === job.url
                ? valid(r.source)
                : "",
        }))
        .sort((a, b) => Number(!!b.source) - Number(!!a.source)),
      (r) => r.text,
    );
  b.qualifications = requirements(b.qualifications);
  b.technicalSkills = requirements(b.technicalSkills);
  b.professionalSkills = requirements(b.professionalSkills).filter(
    (x) => !b.technicalSkills.some((y) => key(x.text) === key(y.text)),
  );
  b.businessChallenges = unique(b.businessChallenges, (x) => x);
  b.relevantTechnologies = unique(b.relevantTechnologies, (x) => x);
  if (!b.evidence.length) {
    b.companyDescription = "";
    b.officialWebsite = "";
  }
  return b;
}
const lead = (s: string) => s.split(/(?<=[.!?])\s/)[0];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const concise = (s: string, max: number) =>
  s.length <= max ? s : s.slice(0, max - 1).replace(/\s+\S*$/, "") + "…";
const phrase = (s: string) =>
  s
    .replace(/^(Critical|High|Medium|Low)\s*[:·-]\s*/i, "")
    .replace(/^(technical|domain|professional) skills? (in|for) /i, "")
    .replace(/^(daily )?responsibilities (likely )?(involve|include) /i, "");
// Project earlier free-form findings without rewriting their stored evidence or initiating inference.
export function projectLegacy(i: Interview) {
  const dest = i.sections[10];
  if (dest.status !== "Pending" || dest.updated) return;
  const rows = (n: number) =>
    (i.sections[n].content.findings ?? []).filter(
      (f) => f.state !== "Not found" && f.state !== "Unverified",
    );
  const company = rows(2),
    role = rows(5),
    projects = rows(4);
  if (!company.length && !role.length && !projects.length) return;
  const demo = i.sections[8].content.note?.startsWith("Fictional");
  const lookup = (refs: string[]) =>
    i.sources.find((s) => refs.includes(s.id))?.url || "";
  const links = unique(
    company.flatMap((f) =>
      i.sources.filter((s) => f.refs.includes(s.id)).map((s) => s.url),
    ),
    (x) => x,
  );
  const summary =
    company.find(
      (f) =>
        f.state === "Confirmed" &&
        !/revenue|customer|history|finance|announcement|why /i.test(f.heading),
    ) || company.find((f) => f.state === "Confirmed");
  const why = company.find((f) =>
    /why |role |importance|value of|position /i.test(f.heading),
  );
  const qualifications = role.map((f) => ({
    text: cap(
      concise(
        phrase(f.heading)
          .replace(/^developing /i, "Experience developing ")
          .replace(/^communication skills for /i, "Communication in "),
        150,
      ),
    ),
    source:
      f.state === "Confirmed" && f.refs.includes("input") && i.description
        ? "input"
        : "",
  }));
  const technicalSkills: Brief["technicalSkills"] = [];
  const professionalSkills: Brief["professionalSkills"] = [];
  for (const f of role) {
    if (/responsibilities|unknown|unverified/i.test(f.heading)) continue;
    const soft =
      /communication|leadership|professional skills|teamwork|collaboration|interpersonal/i.test(
        f.heading,
      );
    if (soft) {
      for (const [match, label] of [
        [/communicat/i, "Communication"],
        [/collaborat/i, "Cross-functional collaboration"],
        [/translating .*requirements/i, "Requirements analysis"],
        [/explaining .*stakeholders/i, "Stakeholder communication"],
        [/leadership/i, "Leadership"],
      ] as const) {
        if (match.test(f.heading + " " + f.detail))
          professionalSkills.push({ text: label, source: "" });
      }
      if (professionalSkills.length) continue;
    }
    const text = lead(f.detail)
      .replace(/[.]$/, "")
      .replace(
        /^(prioriti[sz]e|prepare to demonstrate|develop familiarity with|likely (communication )?priorities include|experience with|knowledge of|skills include)\s+/i,
        "",
      );
    const list = text.split(
      /,\s*(?:and )?| and (?=(?:collaborating|communicating|human approval|retrieval-augmented|[A-Z]))/,
    );
    if (list.length >= 2)
      for (const entry of list) {
        if (
          entry.length < 3 ||
          entry.length > 75 ||
          /^(?:the |as |it |prepare |explain |likely |design |[\w]+ responsibilities )/i.test(
            entry,
          )
        )
          continue;
        const value = entry
          .replace(/^translating (.+) into /i, "Translating $1 into ")
          .replace(/^explaining /, "Explaining ")
          .replace(/^collaborating /, "Collaborating ");
        (soft ? professionalSkills : technicalSkills).push({
          text: cap(value),
          source: "",
        });
      }
  }
  const relevantProjects = projects.flatMap((f) => {
    const source = lookup(f.refs);
    if (f.state !== "Confirmed" || (!source && !demo)) return [];
    const sentence = lead(f.detail);
    const named = sentence.match(
      /^.+?['’]s ([A-Z][\w-]*(?: [A-Z][\w-]*){0,4})(?= [a-z])/,
    );
    const head = f.heading.split(":")[0];
    const name = named?.[1] && named[1].length > 3 ? named[1] : head;
    if (
      !demo &&
      (!/^[A-Z]/.test(name) ||
        /infrastructure|engineering|stack|vision|language|priorities|integration|technology|[?]/i.test(
          name,
        ))
    )
      return [];
    return [
      {
        name,
        purpose: concise(sentence.replace(/^.{1,35}['’]s /, ""), 185),
        source,
      },
    ];
  });
  const b: Brief = {
    companyName: i.company,
    roleTitle: i.title,
    companyDescription: concise(summary?.detail || "", 620),
    officialWebsite: website(i.company, links),
    evidence: links.slice(0, 6),
    roleImportance: concise(why?.detail || rows(3)[0]?.detail || "", 740),
    relevantProjects: unique(relevantProjects, (r) => r.name).slice(0, 5),
    qualifications: unique(qualifications, (r) => r.text).slice(0, 8),
    technicalSkills: unique(technicalSkills, (r) => r.text).slice(0, 14),
    professionalSkills: unique(professionalSkills, (r) => r.text).slice(0, 8),
    businessChallenges: rows(3)
      .slice(0, 4)
      .map((f) => concise(f.heading, 115)),
    relevantTechnologies: projects
      .filter((f) => f.state === "Confirmed")
      .flatMap((f) => f.heading.split(": ")[1]?.split(/, | and /) ?? [])
      .filter((x) => x.length <= 80)
      .slice(0, 12),
  };
  if (demo) {
    b.technicalSkills = unique(
      i.topics
        .filter((t) => !t.custom)
        .map((t) => ({ text: concise(t.title, 75), source: "" })),
      (x) => x.text,
    ).slice(0, 6);
    b.professionalSkills = [
      { text: "Communication", source: "" },
      { text: "Problem-solving", source: "" },
    ];
  }
  dest.content = { brief: b, degraded: !demo && !links.length };
  dest.status = [1, 2, 3, 4, 5].every(
    (n) => i.sections[n].status === "Completed",
  )
    ? "Completed"
    : "Pending";
  dest.updated = i.sections[2].updated;
}
export function dedupeExperiences(i: Interview) {
  const c = i.sections[6].content;
  if (!c.reported) return;
  const seen = new Set<string>();
  const questions = (q: string[]) =>
    q.filter((x) => {
      if (seen.has(key(x))) return false;
      seen.add(key(x));
      return true;
    });
  c.reported = unique(
    c.reported.map((r) => ({ ...r, questions: questions(r.questions) })),
    (r) =>
      [
        i.sources.find((s) => s.id === r.source)?.url,
        r.position,
        r.date,
        r.topics,
        ...r.questions,
      ].join("|"),
  );
  c.predicted = questions(c.predicted ?? []);
}
