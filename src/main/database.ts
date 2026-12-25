import { projectLegacy, dedupeExperiences } from "./brief";
import { brief } from "../shared";
import type { Trace } from "./diagnostics";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import {
  draft,
  steps,
  type Draft,
  type Section,
  type Interview,
  type Topic,
  type Source,
} from "../shared";
const migration = `
CREATE TABLE accounts(id TEXT PRIMARY KEY,name TEXT,model TEXT DEFAULT '',created TEXT DEFAULT CURRENT_TIMESTAMP,updated TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE interviews(id TEXT PRIMARY KEY,owner TEXT REFERENCES accounts ON DELETE CASCADE,company TEXT,title TEXT,city TEXT,country TEXT,description TEXT,stage TEXT,date TEXT,url TEXT,archived INTEGER DEFAULT 0,status TEXT DEFAULT 'Draft',created TEXT DEFAULT CURRENT_TIMESTAMP,updated TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE resumes(interview TEXT PRIMARY KEY REFERENCES interviews ON DELETE CASCADE,name TEXT,body TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE runs(id TEXT PRIMARY KEY,interview TEXT REFERENCES interviews ON DELETE CASCADE,model TEXT,version TEXT,status TEXT,start TEXT DEFAULT CURRENT_TIMESTAMP,finish TEXT,error TEXT);
CREATE TABLE sections(interview TEXT REFERENCES interviews ON DELETE CASCADE,step INTEGER,run TEXT REFERENCES runs ON DELETE CASCADE,status TEXT,content TEXT,error TEXT,updated TEXT,PRIMARY KEY(interview,step));
CREATE TABLE sources(id TEXT PRIMARY KEY,interview TEXT REFERENCES interviews ON DELETE CASCADE,section INTEGER,title TEXT,url TEXT,kind TEXT,published TEXT,retrieved TEXT);
CREATE TABLE categories(id TEXT PRIMARY KEY,interview TEXT REFERENCES interviews ON DELETE CASCADE,name TEXT,position INTEGER,UNIQUE(interview,name));
CREATE TABLE topics(id TEXT PRIMARY KEY,interview TEXT REFERENCES interviews ON DELETE CASCADE,categoryId TEXT REFERENCES categories ON DELETE CASCADE,title TEXT,priority TEXT,objective TEXT,basis TEXT,refs TEXT,custom INTEGER,position INTEGER,created TEXT DEFAULT CURRENT_TIMESTAMP,completed TEXT);
CREATE INDEX owners ON interviews(owner);
PRAGMA user_version=1;`;
export function connect(path: string) {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON;");
  if (!db.prepare("pragma user_version").get()?.user_version)
    db.exec("BEGIN;" + migration + "COMMIT;");
  if (db.prepare("PRAGMA user_version").get()?.user_version === 1)
    db.exec(`BEGIN;
CREATE TABLE diagnostics(run TEXT REFERENCES runs ON DELETE CASCADE, step INTEGER, model TEXT, outcome TEXT, completion TEXT, retries INTEGER, duration_ms INTEGER, details TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
PRAGMA user_version=2;COMMIT;`);
  db.exec(
    "UPDATE interviews SET status='Incomplete' WHERE status='Researching';UPDATE sections SET status='Failed',error='Interrupted. Resume to continue.' WHERE status='Running'; UPDATE runs SET status='Interrupted', finish=CURRENT_TIMESTAMP WHERE status='Researching'",
  );
  return db;
}
function sectionContent(step: number, json: string): Section["content"] {
  const content = JSON.parse(json);
  if (
    step === 9 &&
    content.preliminary === false &&
    content.note === "No external evidence validated."
  )
    delete content.note;
  return content;
}
export class Repo {
  constructor(
    private db: DatabaseSync,
    readonly owner: string,
    name: string,
  ) {
    db.prepare(
      "INSERT INTO accounts(id,name) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,updated=CURRENT_TIMESTAMP",
    ).run(owner, name);
  }
  private transaction<T>(fn: () => T) {
    this.db.exec("BEGIN");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  get model() {
    return String(
      this.db.prepare("SELECT model FROM accounts WHERE id=?").get(this.owner)
        ?.model || "",
    );
  }
  set model(m: string) {
    this.db
      .prepare(
        "UPDATE accounts SET model=?,updated=CURRENT_TIMESTAMP WHERE id=?",
      )
      .run(m, this.owner);
  }
  private guard(id: string) {
    const row = this.db
      .prepare("SELECT * FROM interviews WHERE id=? AND owner=?")
      .get(id, this.owner);
    if (!row) throw Error("Interview unavailable");
    return row;
  }
  list() {
    return this.db
      .prepare(
        "SELECT id FROM interviews WHERE owner=? ORDER BY updated DESC,rowid DESC",
      )
      .all(this.owner)
      .map((r) => this.get(String(r.id)));
  }
  get(id: string): Interview {
    const r = this.guard(id);
    const sections = this.db
      .prepare("SELECT * FROM sections WHERE interview=?")
      .all(id);
    const item: Interview = {
      ...draft.parse(
        Object.fromEntries(Object.keys(draft.shape).map((k) => [k, r[k]])),
      ),
      id,
      status: r.status as Interview["status"],
      archived: !!r.archived,
      resume: String(
        this.db.prepare("SELECT name FROM resumes WHERE interview=?").get(id)
          ?.name || "",
      ),
      sections: steps.map((_, step) => {
        const s = sections.find((x) => x.step === step);
        return {
          step,
          status: s?.status || "Pending",
          content: sectionContent(step, String(s?.content || "{}")),
          error: s?.error || "",
          updated: s?.updated || "",
        } as Section;
      }),
      sources: this.db
        .prepare(
          "SELECT id,section,title,url,kind,published,retrieved FROM sources WHERE interview=?",
        )
        .all(id) as unknown as Source[],
      topics: this.db
        .prepare(
          "SELECT t.id,c.name category,title,priority,objective,basis,refs,custom,completed FROM topics t JOIN categories c ON t.categoryId=c.id WHERE t.interview=? ORDER BY t.position",
        )
        .all(id)
        .map(
          (t) =>
            ({
              id: t.id,
              category: t.category,
              title: t.title,
              priority: t.priority,
              objective: t.objective,
              basis: t.basis,
              refs: JSON.parse(String(t.refs)),
              custom: !!t.custom,
              done: !!t.completed,
            }) as Topic,
        ),
    };
    projectLegacy(item);
    dedupeExperiences(item);
    return item;
  }
  cachedBrief(id: string, version: string) {
    const j = this.get(id);
    const hit = this.db
      .prepare(
        `SELECT s.interview FROM sections s JOIN interviews i ON i.id=s.interview JOIN runs r ON r.id=s.run
WHERE i.owner=? AND i.id<>? AND i.company=? AND i.title=? AND i.city=? AND i.country=? AND i.url=? AND i.description=? AND r.model=? AND r.version=? AND s.step=10 AND s.status='Completed' AND julianday(s.updated)>julianday('now','-1 day') AND json_extract(s.content,'$.degraded')=0 AND json_extract(s.content,'$.cached') IS NULL ORDER BY s.updated DESC LIMIT 1`,
      )
      .get(
        this.owner,
        id,
        j.company,
        j.title,
        j.city,
        j.country,
        j.url,
        j.description,
        this.model,
        version,
      );
    if (!hit) return;
    const other = this.get(String(hit.interview));
    const parsed = brief.safeParse(other.sections[10].content.brief);
    if (!parsed.success) return;
    const b = parsed.data;
    const used = new Set([
      ...b.evidence,
      ...b.relevantProjects.map((p) => p.source),
      ...[
        ...b.technicalSkills,
        ...b.professionalSkills,
        ...b.qualifications,
      ].map((row) => row.source),
    ]);
    const sources = other.sources
      .filter((s) => s.section === 10 && used.has(s.url))
      .map((s) => ({ ...s, id: randomUUID() }));
    if (sources.length) return { brief: b, sources };
  }
  resume(id: string) {
    this.guard(id);
    return String(
      this.db.prepare("SELECT body FROM resumes WHERE interview=?").get(id)
        ?.body || "",
    );
  }
  save(
    data: Draft,
    key?: string,
    resume?: { name: string; body: string } | "",
  ) {
    return this.transaction(() => {
      const id = key || randomUUID();
      if (key) this.guard(id);
      else
        this.db
          .prepare("INSERT INTO interviews(id,owner) VALUES(?,?)")
          .run(id, this.owner);
      const fields = Object.keys(draft.shape) as (keyof Draft)[];
      const old = this.guard(id);
      this.db
        .prepare(
          "UPDATE interviews SET " +
            fields.map((k) => k + "=?").join(",") +
            ",updated=CURRENT_TIMESTAMP WHERE id=?",
        )
        .run(...fields.map((k) => data[k]), id);
      if (resume !== undefined) {
        this.db.prepare("DELETE FROM resumes WHERE interview=?").run(id);
        if (resume)
          this.db
            .prepare("INSERT INTO resumes(interview,name,body) VALUES(?,?,?)")
            .run(id, resume.name, resume.body);
      }
      if (
        key &&
        (resume !== undefined ||
          fields.some((k) => k !== "date" && data[k] !== old[k]))
      ) {
        const from = fields.some(
          (k) => !["date", "stage"].includes(k) && data[k] !== old[k],
        )
          ? 0
          : old.stage !== data.stage
            ? 6
            : 7;
        this.db
          .prepare(
            "UPDATE sections SET status='Pending',content='{}',error='' WHERE interview=? AND step>=? AND (step<10 OR ?=0)",
          )
          .run(id, from, from);
        this.db
          .prepare(
            "UPDATE interviews SET status='Incomplete' WHERE id=? AND status!='Draft'",
          )
          .run(id);
      }
      return id;
    });
  }
  remove(id: string) {
    this.guard(id);
    this.db.prepare("DELETE FROM interviews WHERE id=?").run(id);
  }
  archive(id: string) {
    this.guard(id);
    this.db
      .prepare("UPDATE interviews SET archived=1-archived WHERE id=?")
      .run(id);
  }
  clear() {
    this.db.prepare("DELETE FROM accounts WHERE id=?").run(this.owner);
  }
  run(id: string, version: string) {
    this.guard(id);
    if (
      this.db
        .prepare(
          "SELECT 1 FROM runs WHERE interview=? AND status='Researching'",
        )
        .get(id)
    )
      throw Error("Research already running.");
    const run = randomUUID();
    this.db
      .prepare(
        "INSERT INTO runs(id,interview,model,version,status) VALUES(?,?,?,?,'Researching')",
      )
      .run(run, id, this.model, version);
    this.db
      .prepare(
        "UPDATE interviews SET status='Researching',updated=CURRENT_TIMESTAMP WHERE id=?",
      )
      .run(id);
    return run;
  }
  private guardRun(id: string, run: string) {
    this.guard(id);
    if (
      !this.db
        .prepare("SELECT 1 FROM runs WHERE id=? AND interview=?")
        .get(run, id)
    )
      throw Error("Run unavailable");
  }
  finish(id: string, run: string, status: Interview["status"], error = "") {
    this.guardRun(id, run);
    this.db
      .prepare(
        "UPDATE runs SET status=?,finish=CURRENT_TIMESTAMP,error=? WHERE id=? AND interview=?",
      )
      .run(status, error, run, id);
    this.db
      .prepare("UPDATE interviews SET status=? WHERE id=?")
      .run(status, id);
  }
  record(id: string, run: string, step: number, outcome: string, t: Trace) {
    this.guardRun(id, run);
    this.db
      .prepare(
        "INSERT INTO diagnostics(run,step,model,outcome,completion,retries,duration_ms,details) SELECT id,?,model,?,?,?,?,? FROM runs WHERE id=? AND interview=?",
      )
      .run(
        step,
        outcome,
        t.completion,
        Math.max(t.attempts - 1, 0),
        Date.now() - t.start,
        JSON.stringify(t.events),
        run,
        id,
      );
  }
  section(
    id: string,
    run: string,
    s: Section,
    sources: Source[] = [],
    topics?: Topic[],
  ) {
    this.guardRun(id, run);
    this.transaction(() => {
      this.db
        .prepare("INSERT OR REPLACE INTO sections VALUES(?,?,?,?,?,?,?)")
        .run(
          id,
          s.step,
          run,
          s.status,
          JSON.stringify(s.content),
          s.error,
          new Date().toISOString(),
        );
      if (topics) this.writeTopics(id, topics);
      for (const a of sources)
        this.db
          .prepare("INSERT INTO sources VALUES(?,?,?,?,?,?,?,?)")
          .run(
            a.id,
            id,
            a.section,
            a.title,
            a.url,
            a.kind,
            a.published,
            a.retrieved,
          );
    });
  }
  topics(id: string, topics: Topic[]) {
    this.guard(id);
    this.transaction(() => {
      this.writeTopics(id, topics);
      if (!topics.length) {
        this.db
          .prepare(
            "UPDATE interviews SET status='Incomplete' WHERE id=? AND status='Ready'",
          )
          .run(id);
        this.db
          .prepare(
            "UPDATE sections SET status='Pending' WHERE interview=? AND step=9 AND status='Completed'",
          )
          .run(id);
      }
    });
  }
  private writeTopics(id: string, topics: Topic[]) {
    this.db
      .prepare(
        "DELETE FROM topics WHERE interview=? AND id NOT IN (SELECT value FROM json_each(?))",
      )
      .run(id, JSON.stringify(topics.map((t) => t.id)));
    topics.forEach((t, i) => {
      this.db
        .prepare("INSERT OR IGNORE INTO categories VALUES(?,?,?,?)")
        .run(randomUUID(), id, t.category, i);
      const category = String(
        this.db
          .prepare("SELECT id FROM categories WHERE interview=? AND name=?")
          .get(id, t.category)?.id,
      );
      this.db
        .prepare(
          `INSERT INTO topics(id,interview,categoryId,title,priority,objective,basis,refs,custom,position,completed) VALUES(?,?,?,?,?,?,?,?,?,?,?)
ON CONFLICT(id) DO UPDATE SET categoryId=excluded.categoryId,title=excluded.title,priority=excluded.priority,objective=excluded.objective,basis=excluded.basis,refs=excluded.refs,position=excluded.position,completed=CASE WHEN excluded.completed IS NULL THEN NULL ELSE coalesce(completed,excluded.completed) END WHERE topics.interview=excluded.interview`,
        )
        .run(
          t.id,
          id,
          category,
          t.title,
          t.priority,
          t.objective,
          t.basis,
          JSON.stringify(t.refs),
          +t.custom,
          i,
          t.done ? new Date().toISOString() : null,
        );
    });
    this.db
      .prepare(
        "DELETE FROM categories WHERE interview=? AND id NOT IN (SELECT categoryId FROM topics)",
      )
      .run(id);
  }
}
