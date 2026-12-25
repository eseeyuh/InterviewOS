import { randomUUID } from "node:crypto";
import {
  draft,
  meaningful,
  report,
  roadmap,
  experiences,
  steps,
  workflow,
  brief,
  type Interview,
  type Source,
  type Topic,
  type Content,
  type Draft,
} from "../shared";
import { extract, merge } from "./extract";
import type { Repo } from "./database";
import type { Ask } from "./provider";
import { Trace, explain, Failure } from "./diagnostics";
import { verifyBrief, unique } from "./brief";
import { version } from "./prompts";
export function reconcile(old: Topic[], fresh: Topic[]) {
  const words = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .split(/[^\p{L}\p{N}+#]+/u)
        .filter(
          (w) => w && !["a", "the", "and", "review", "practice"].includes(w),
        ),
    );
  const matches = (a: string, b: string) => {
    const x = words(a),
      y = words(b);
    return (
      a === b ||
      [...x].filter((w) => y.has(w)).length / new Set([...x, ...y]).size >= 0.8
    );
  };
  const used = new Set<string>();
  const kept = old.filter((t) => t.done || t.custom);
  for (const item of fresh) {
    if (kept.some((t) => matches(t.title, item.title))) continue;
    const prev = old.find(
      (t) => !used.has(t.id) && matches(t.title, item.title),
    );
    if (prev) used.add(prev.id);
    kept.push({ ...item, id: prev?.id || item.id });
  }
  return kept;
}
export function validate(
  step: number,
  data: unknown,
  sources: Source[],
  input: boolean,
): Content {
  const ref = (v: string) => sources.find((s) => s.url === v || s.id === v)?.id;
  if (step === 6) {
    const result = experiences.parse(data);
    const reported = result.reported.flatMap((r) => {
      const id = ref(r.source);
      return id ? [{ ...r, source: id }] : [];
    });
    return {
      reported,
      predicted: result.predicted,
      note:
        reported.length < result.reported.length
          ? "Uncited reports removed."
          : "",
    };
  }
  const { findings } = report.parse(data);
  return {
    findings: findings.map((f) => {
      const refs = f.refs.flatMap((v) =>
        (v === "input" && input) || (v === "resume" && step === 7)
          ? [v]
          : ref(v)
            ? [ref(v)!]
            : [],
      );
      return {
        ...f,
        refs,
        state: f.state === "Confirmed" && !refs.length ? "Unverified" : f.state,
      };
    }),
  };
}
function gaps(item: Interview): number[] {
  return workflow.filter(
    (n) =>
      n !== 9 &&
      (item.sections[n].status !== "Completed" ||
        item.sections[n].content.degraded),
  );
}
function compact(text: string, limit: number) {
  const lines = unique(
    text
      .split(/\n+/)
      .map((t) => t.trim())
      .filter(Boolean),
    (x) => x,
  ).join("\n");
  return lines.length <= limit
    ? lines
    : lines.slice(0, Math.floor(limit * 0.7)) +
        "\n…\n" +
        lines.slice(-Math.floor(limit * 0.3));
}
function inputs(current: Interview, job: Draft, n: number, repo: Repo) {
  const { company, title, city, country, description, stage } = job;
  const base = { company, title, city, country };
  const aliases = new Map<string, string>();
  const b = current.sections[10].content.brief;
  if (n === 10)
    return {
      aliases,
      context: {
        ...base,
        posting: job.url,
        description: compact(description, 10000),
      },
    };
  const c = current.sections[6].content;
  const context = {
    ...base,
    company: company || b?.companyName,
    title: title || b?.roleTitle,
    stage,
  };
  if (n === 6)
    return {
      aliases,
      context: {
        ...context,
        skills: b?.technicalSkills.map((s) => s.text),
        technologies: b?.relevantTechnologies,
        products: b?.relevantProjects.map((p) => p.name),
        ...(!b ? { description: compact(description, 2000) } : {}),
      },
    };
  function ref(source: string) {
    if (source === "input") return source;
    const row = current.sources.find(
      (a) => a.id === source || a.url === source,
    );
    if (!row) return "";
    const id = "s" + (current.sources.indexOf(row) + 1);
    aliases.set(id, row.id);
    return id;
  }
  const skill = (v: { text: string; source: string }) => [
    v.text,
    ref(v.source) || "inferred",
  ];
  const candidate = current.sections[7].content.findings?.map(
    (f) => f.heading + " — " + leadSentence(f.detail),
  );
  const reported = unique(
    c.reported || [],
    (r) => r.questions.join(" ") || r.topics,
  ).map((r) => ({
    questions: r.questions,
    topics: r.topics,
    relevance: r.relevance,
    ref: ref(r.source),
  }));
  return {
    aliases,
    context: {
      ...context,
      ...(!b ||
      !b.qualifications.length ||
      (!b.responsibilities?.length && description)
        ? {
            description: compact(
              description,
              b?.qualifications.length ? 1400 : 4500,
            ),
          }
        : {}),
      companyResearch: b && {
        description: b.companyDescription,
        products: b.relevantProjects.map((p) => [
          p.name,
          p.purpose,
          ref(p.source),
        ]),
        challenges: b.businessChallenges,
        responsibilities: b.responsibilities,
        technologies: b.relevantTechnologies,
        qualifications: b.qualifications.map(skill),
        technical: b.technicalSkills.map(skill),
        professional: b.professionalSkills.map(skill),
        refs: b.evidence.map(ref).filter(Boolean),
      },
      reported,
      predicted: unique(c.predicted ?? [], (q) => q),
      ...(current.resume
        ? {
            resume: candidate?.length
              ? compact(candidate.join("\n"), 4500)
              : compact(repo.resume(current.id), 9000),
          }
        : {}),
      previousTitles: current.topics.map((t) => t.title).slice(0, 80),
    },
  };
}
function leadSentence(s: string) {
  return s.split(/(?<=[.!?])\s/)[0];
}
const active = new WeakMap<Repo, Map<string, Promise<void>>>();
export function research(
  repo: Repo,
  id: string,
  ask: Ask,
  signal: AbortSignal,
  only?: number,
  posting = extract,
) {
  const running = active.get(repo) ?? new Map<string, Promise<void>>();
  active.set(repo, running);
  const existing = running.get(id);
  if (existing) return existing;
  const work = execute(repo, id, ask, signal, only, posting).finally(() =>
    running.delete(id),
  );
  running.set(id, work);
  return work;
}
async function execute(
  repo: Repo,
  id: string,
  ask: Ask,
  signal: AbortSignal,
  only?: number,
  posting = extract,
) {
  const item = repo.get(id);
  let job: Draft = draft.parse(
    Object.fromEntries(
      Object.keys(draft.shape).map((k) => [k, item[k as keyof typeof item]]),
    ),
  );
  if (!meaningful(job)) throw Error("Add a company, role, URL or description.");
  const run = repo.run(id, version);
  let error = "";
  try {
    for (const n of workflow) {
      const s = item.sections[n];
      if (only !== undefined && only !== n) continue;
      if (only === undefined && ["Completed", "Skipped"].includes(s.status)) {
        if (n !== 9 && !s.content.degraded) continue;
        if (n === 9) {
          const current = repo.get(id);
          const missing = gaps(current);
          if (
            current.topics.length &&
            !s.content.gaps?.some((k) => !missing.includes(k)) &&
            !(
              s.content.preliminary &&
              !missing.length &&
              !!current.sections[10].content.brief
            )
          )
            continue;
        }
      }
      const trace = new Trace();
      const previousContent = s.content;
      let pendingTopics: Topic[] | undefined;
      signal.throwIfAborted();
      s.status = "Running";
      s.error = "";
      repo.section(id, run, s);
      let sources: Source[] = [];
      try {
        let content: Content = {};
        if (n === 0) {
          if (job.url) {
            try {
              job = draft.parse(
                merge(job, await posting(job.url, signal, only === 0)),
              );
              sources = [
                {
                  id: randomUUID(),
                  title: job.title || "Job posting",
                  url: job.url,
                  section: 0,
                  kind: "Vacancy",
                  published: "",
                  retrieved: new Date().toISOString(),
                },
              ];
            } catch {
              if (!job.title && !job.company && !job.description)
                throw new Failure(
                  "Missing required dependency. Posting unavailable. Paste a description or supply a company or title.",
                );
              content.note =
                "Posting unavailable. Using manually supplied details.";
            }
          }
          content.findings = [
            {
              heading: "Vacancy",
              detail:
                [job.company, job.title, job.city, job.country]
                  .filter(Boolean)
                  .join(" · ") || "Provided description",
              refs: ["input"],
              state: "Confirmed",
            },
          ];
          if (
            job.description !== item.description ||
            job.company !== item.company ||
            job.title !== item.title ||
            job.city !== item.city ||
            job.country !== item.country
          )
            repo.save(job, id);
        } else {
          const current = repo.get(id);
          const cached =
            n === 10 && only === undefined && s.updated === ""
              ? repo.cachedBrief(id, version)
              : undefined;
          if (cached) {
            content = { brief: cached.brief, cached: true, degraded: false };
            sources = cached.sources;
            trace.event("account cache hit");
          } else {
            const { context, aliases } = inputs(current, job, n, repo);
            const result = await ask(
              n,
              job.stage,
              context,
              n === 10 ? brief : n === 6 ? experiences : roadmap,
              signal,
              trace,
            );
            signal.throwIfAborted();
            sources = unique(result.sources, (s) => s.url);
            if (n === 10) {
              const summary = verifyBrief(result.data, sources, job);
              content = {
                brief: summary,
                degraded: result.degraded || !summary.evidence.length,
              };
            } else if (n === 9) {
              const missing = gaps(current);
              content = {
                preliminary: !!missing.length,
                gaps: missing,
                note: missing.length
                  ? "Limited or missing research for " +
                    missing.map((k) => steps[k]).join(", ") +
                    "."
                  : undefined,
              };
              const fresh = roadmap.parse(result.data).topics.map((t) => ({
                ...t,
                id: randomUUID(),
                custom: false,
                done: false,
                refs: t.refs
                  .map((v) => aliases.get(v) ?? v)
                  .filter(
                    (v) =>
                      v === "input" ||
                      (v === "resume" && !!item.resume) ||
                      current.sources.some((a) => a.id === v),
                  ),
              }));
              pendingTopics = reconcile(repo.get(id).topics, fresh);
            } else {
              content = validate(n, result.data, sources, !!job.description);
              if (n === 6)
                for (const r of content.reported || []) {
                  const source = sources.find((a) => a.id === r.source);
                  if (source) {
                    source.kind = "Candidate report";
                    if (
                      !source.published &&
                      /^\d{4}(-\d{2}){0,2}$/.test(r.date)
                    )
                      source.published = r.date;
                  }
                }
              content.degraded = result.degraded;
              if (result.degraded)
                trace.event("web search unavailable or no usable citations");
              if (
                n === 6 &&
                content.reported?.length === 0 &&
                experiences.parse(result.data).reported.length > 0
              )
                content.degraded = true;
              content.predicted = unique(content.predicted || [], (q) => q);
            }
          }
        }
        signal.throwIfAborted();
        if (s.status === "Running") s.status = "Completed";
        s.content = content;
        repo.section(id, run, s, sources, pendingTopics);
      } catch (e) {
        s.status = "Failed";
        const failure = explain(e);
        s.content = previousContent;
        error = s.error = signal.aborted
          ? "Cancelled. Resume to continue."
          : failure.message;
        trace.event(error);
        repo.section(id, run, s);
        if (signal.aborted || failure.stop || n === 0) break;
      } finally {
        repo.record(id, run, n, s.status, trace);
      }
    }
  } finally {
    const saved = repo.get(id);
    const sections = saved.sections;
    repo.finish(
      id,
      run,
      !gaps(saved).length &&
        !!sections[10].content.brief?.evidence.length &&
        sections[9].status === "Completed" &&
        !sections[9].content.preliminary &&
        saved.topics.length > 0
        ? "Ready"
        : sections.some((s) => s.status === "Completed")
          ? "Incomplete"
          : "Failed",
      error,
    );
  }
}
