import { useState, useRef } from "react";
import { useNavigate, useParams, Link, Navigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowUpRight,
  ArrowUp,
  ArrowDown,
  Plus,
  Pencil,
  Trash2,
  Download,
  RefreshCw,
  Check,
  LoaderCircle,
  Play,
  Paperclip,
  ChevronDown,
  X,
} from "lucide-react";
import {
  blank,
  stages,
  priorities,
  steps,
  workflow,
  type Brief,
  meaningful,
  type Topic,
  type Interview,
  type Draft,
  type Content,
  progress,
} from "../shared";
import { send, useData, useApp, lookup } from "./store";
import { Actions, Details, Status, Meter, Mark } from "./app";
const privacy =
  "Research sends job details and optional résumé text to OpenAI and uses ChatGPT allowance. Web search is limited to public role and company research.";
type Step = (typeof workflow)[number];
function begin(id: string, step?: Step) {
  if (
    (step === 9 || step === undefined) &&
    lookup(id)?.topics.length &&
    !confirm(
      "Research can introduce new topics and replace unfinished suggestions. Completed and custom topics will be kept. Continue?",
    )
  )
    return;
  return send({ op: "research", id, step });
}
export function Editor() {
  const { id } = useParams(),
    nav = useNavigate(),
    d = useData(),
    item = lookup(id);
  const [form, set] = useState<Draft>(
    () =>
      Object.fromEntries(
        Object.keys(blank).map((k) => [k, item?.[k as keyof Draft] || ""]),
      ) as Draft,
  );
  const [file, attach] = useState<File | null>(),
    [busy, wait] = useState(false);
  const upload = useRef<HTMLInputElement>(null);
  function update(key: keyof Draft, value: string) {
    set((old) => ({ ...old, [key]: value }));
  }
  function field(key: keyof Draft, name: string, type = "text") {
    return (
      <label>
        {name}
        <input
          maxLength={key === "url" ? 2048 : 400}
          type={type}
          value={form[key]}
          onChange={(e) => update(key, e.target.value)}
        />
      </label>
    );
  }
  if (id && !item) return <Navigate to="/" />;
  async function fill() {
    wait(true);
    const r = await send({ op: "extract", url: form.url });
    if (r?.extracted) {
      set((old) => ({
        ...old,
        ...Object.fromEntries(
          Object.entries(r.extracted!).filter(
            ([k, v]) => v && !old[k as keyof Draft],
          ),
        ),
      }));
      useApp.setState({
        flash: "Review the extracted fields. Existing entries were kept.",
      });
    }
    wait(false);
  }
  async function save(run: boolean) {
    wait(true);
    try {
      if (file && file.size > 8000000) {
        useApp.setState({ flash: "Choose a résumé under 8 MB." });
        return;
      }
      const r = await send({
        op: "save",
        id,
        data: form,
        resume:
          file === null
            ? ""
            : file
              ? {
                  name: file.name,
                  mime: file.type,
                  bytes: new Uint8Array(await file.arrayBuffer()),
                }
              : undefined,
      });
      if (r?.saved) {
        if (run) await begin(r.saved);
        nav("/view/" + r.saved);
      }
    } finally {
      wait(false);
    }
  }
  return (
    <div className="narrow">
      <Link className="back" to="/">
        <ArrowLeft />
        Interviews
      </Link>
      <h1>{id ? "Edit interview" : "New Interview"}</h1>
      <p>All fields are optional. Save a draft and come back any time.</p>
      <form
        className="panel editor"
        onSubmit={(e) => {
          e.preventDefault();
          void save(false);
        }}
      >
        <div className="flex items-end gap-2">
          {field("url", "Job posting URL", "url")}
          <button type="button" disabled={!form.url || busy} onClick={fill}>
            Extract details
          </button>
        </div>
        <div className="grid grid-cols-2 gap-4">
          {field("company", "Company name")}
          {field("title", "Job title")}
          {field("country", "Country")}
          {field("city", "City")}
          <label>
            Interview stage
            <select
              value={form.stage}
              onChange={(e) => update("stage", e.target.value)}
            >
              <option value="">Undecided</option>
              {stages.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          {field("date", "Interview date", "date")}
        </div>
        <label>
          Job description
          <textarea
            maxLength={50000}
            rows={6}
            placeholder="Paste the role, requirements and responsibilities…"
            value={form.description}
            onChange={(e) => update("description", e.target.value)}
          />
        </label>
        <input
          hidden
          ref={upload}
          type="file"
          accept=".pdf,.txt,.docx"
          onChange={(e) => {
            if (e.target.files?.length) attach(e.target.files[0]);
          }}
        />
        <div className="flex gap-2">
          <button type="button" onClick={() => upload.current?.click()}>
            <Paperclip />
            {file?.name || (file !== null && item?.resume) || "Attach résumé"}
          </button>
          {file || (file !== null && item?.resume) ? (
            <button
              type="button"
              title="Remove résumé"
              onClick={() => {
                attach(null);
                upload.current!.value = "";
              }}
            >
              <X />
            </button>
          ) : (
            <small>PDF, DOCX or TXT · 8 MB</small>
          )}
        </div>
        <p>
          {d.demo
            ? "Demo Mode saves local drafts. Live research requires ChatGPT."
            : privacy}
        </p>
        <div className="flex justify-end gap-3">
          <button className={d.demo ? "primary" : ""} disabled={busy}>
            {id ? "Save changes" : "Save draft"}
          </button>
          {!d.demo && (
            <button
              className="primary"
              disabled={busy || !meaningful(form)}
              type="button"
              onClick={() => save(true)}
            >
              <Play />
              Start research
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
function SourceLink({ url, title }: { url: string; title?: string }) {
  return (
    <button
      className="cite"
      title={title || url}
      onClick={() => send({ op: "open", url })}
    >
      {new URL(url).hostname.replace(/^www\./, "")}
      <ArrowUpRight />
    </button>
  );
}
function List({
  values = [],
  skills = false,
}: {
  values?: Brief["qualifications"];
  skills?: boolean;
}) {
  if (!values.length) return <small>No supported items yet.</small>;
  return (
    <>
      {[true, false].map((confirmed) => {
        const rows = values.filter((r) => !!r.source === confirmed);
        return rows.length ? (
          <div key={String(confirmed)} className="requirements">
            <small>
              {confirmed
                ? "Confirmed vacancy requirements"
                : "Typical expectations · Inferred"}
            </small>
            <ul className={skills ? "skills" : ""}>
              {rows.map((r) => (
                <li key={r.text}>{r.text}</li>
              ))}
            </ul>
          </div>
        ) : null;
      })}
    </>
  );
}
function Summary({ item, tab }: { item: Interview; tab: number }) {
  const b = item.sections[10].content.brief;
  const description =
    b?.companyDescription || "No verified company description available.";
  return (
    <div className={"summary " + (tab === 5 ? "columns" : "")}>
      {tab === 0 ? (
        <>
          <section className="panel">
            <h2>{item.company || b?.companyName || "Company"}</h2>
            <p>{description}</p>
            {b?.officialWebsite && <SourceLink url={b.officialWebsite} />}
          </section>
          <section className="panel">
            <h2>Relevant Projects &amp; Products</h2>
            {b?.relevantProjects.length ? (
              <ul className="products">
                {b.relevantProjects.map((p) => (
                  <li key={p.name}>
                    <strong>{p.name}</strong>
                    <span>{p.purpose}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <small>No relevant products could be verified.</small>
            )}
          </section>
          <section className="panel">
            <h2>Required Qualifications</h2>
            <List values={b?.qualifications} />
          </section>
        </>
      ) : tab === 2 ? (
        <>
          <section className="panel">
            <h2>Company Overview</h2>
            <p>{description}</p>
          </section>
          <section className="panel">
            <h2>Why This Role Matters</h2>
            {b?.roleImportance ? (
              <>
                <small>Inferred role impact</small>
                <p>{b.roleImportance}</p>
              </>
            ) : (
              <small>Insufficient role evidence.</small>
            )}
          </section>
        </>
      ) : (
        <>
          <section className="panel">
            <h2>Technical Skills</h2>
            <List skills values={b?.technicalSkills} />
          </section>
          <section className="panel">
            <h2>Professional Skills</h2>
            <List skills values={b?.professionalSkills} />
          </section>
        </>
      )}
    </div>
  );
}
function Results({ item, c }: { item: Interview; c: Content }) {
  return (
    <>
      {c.degraded && (
        <p className="notice">
          No usable web citations returned for this section. Treat findings as
          provisional.
        </p>
      )}
      {c.note && <p>{c.note}</p>}
      {c.reported && (
        <>
          <h3>Reported interview questions</h3>
          {!c.reported.length && (
            <p>
              No verified interview experiences were found for this specific
              position.
            </p>
          )}
          {c.reported.map((r, i) => (
            <section className="panel" key={i}>
              <b>
                {[r.company, r.position, r.location, r.stage, r.date]
                  .filter(Boolean)
                  .join(" · ")}
              </b>
              <p>
                {r.relevance} · {r.topics}
              </p>
              {r.questions.map((q, j) => (
                <p key={j}>{q}</p>
              ))}
              {item.sources
                .filter((a) => a.id === r.source)
                .map((a) => (
                  <SourceLink key={a.id} url={a.url} title={a.title} />
                ))}
            </section>
          ))}
          <h3>Predicted interview questions</h3>
          {c.predicted?.map((q, i) => (
            <p key={i}>{q}</p>
          ))}
        </>
      )}
    </>
  );
}
function Roadmap({ item }: { item: Interview }) {
  const id = item.id,
    [priority, setP] = useState("All priorities"),
    [show, setS] = useState("All topics"),
    [editing, edit] = useState<Partial<Topic>>({});
  const modal = useRef<HTMLDialogElement>(null);
  function open(t: Partial<Topic>) {
    edit(t);
    modal.current?.showModal();
  }
  const filtered = item.topics.filter(
    (t) =>
      (priority === "All priorities" || t.priority === priority) &&
      (show === "All topics" || t.done === (show === "Completed")),
  );
  return (
    <>
      <div className="filters">
        <select
          aria-label="Priority"
          value={priority}
          onChange={(e) => setP(e.target.value)}
        >
          {["All priorities", ...priorities].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <select
          aria-label="Completion"
          value={show}
          onChange={(e) => setS(e.target.value)}
        >
          {["All topics", "Incomplete", "Completed"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <button
          className="primary ml-auto"
          onClick={() => open({ category: "Personal", priority: "Medium" })}
        >
          <Plus />
          Add topic
        </button>
      </div>
      {!filtered.length && (
        <p>
          {item.topics.length
            ? "No topics match your filters."
            : "Add a topic to start your checklist."}
        </p>
      )}
      {Array.from(new Set(filtered.map((t) => t.category))).map((category) => {
        const group = item.topics.filter((t) => t.category === category);
        return (
          <details key={category} open className="panel group">
            <summary>
              <ChevronDown />
              {category}
              <small>
                {progress(group).count} / {group.length}
              </small>
            </summary>
            {filtered
              .filter((t) => t.category === category)
              .map((t) => {
                const change = (mode: "toggle" | "up" | "down" | "remove") =>
                  send({ op: "change", id, topic: t.id, mode });
                return (
                  <div className="topic" key={t.id}>
                    <input
                      type="checkbox"
                      aria-label={t.title}
                      checked={t.done}
                      onChange={() => change("toggle")}
                    />
                    <div className="grow">
                      <strong className={t.done ? "done" : ""}>
                        {t.title}
                      </strong>
                      {t.objective && <p>{t.objective}</p>}
                      <small>{t.basis}</small>
                    </div>
                    <span className={"priority " + t.priority}>
                      {t.priority}
                    </span>
                    <div className="actions">
                      <button
                        title="Move up"
                        disabled={group[0] === t}
                        onClick={() => change("up")}
                      >
                        <ArrowUp />
                      </button>
                      <button
                        title="Move down"
                        disabled={group.at(-1) === t}
                        onClick={() => change("down")}
                      >
                        <ArrowDown />
                      </button>
                      {t.custom && (
                        <button title="Edit topic" onClick={() => open(t)}>
                          <Pencil />
                        </button>
                      )}
                      <button
                        title="Delete topic"
                        onClick={() => {
                          if (confirm("Delete this topic?"))
                            void change("remove");
                        }}
                      >
                        <Trash2 />
                      </button>
                    </div>
                  </div>
                );
              })}
          </details>
        );
      })}
      <dialog ref={modal}>
        <form
          className="editor"
          key={editing.id || "new"}
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await send({
              op: "topic",
              id,
              topic: editing.id,
              data: {
                title: editing.title || "",
                category: editing.category || "",
                priority: editing.priority || "Medium",
                objective: editing.objective || "",
              },
            });
            if (r) modal.current?.close();
          }}
        >
          <h2>{editing.id ? "Edit topic" : "Add topic"}</h2>
          {(["title", "category", "objective"] as const).map((k) => (
            <label key={k} className="capitalize">
              {k}
              <input
                required={k !== "objective"}
                maxLength={400}
                value={editing[k] || ""}
                onChange={(e) => edit({ ...editing, [k]: e.target.value })}
              />
            </label>
          ))}
          <label>
            Priority
            <select
              value={editing.priority}
              onChange={(e) =>
                edit({
                  ...editing,
                  priority: e.target.value as Topic["priority"],
                })
              }
            >
              {priorities.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <div className="row">
            <button type="button" onClick={() => modal.current?.close()}>
              Cancel
            </button>
            <button className="primary">Save topic</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
const tabs = [0, 2, 5, 6, 9];
export function Workspace() {
  const d = useData(),
    { id } = useParams(),
    item = d.items.find((i) => i.id === id);
  const [tab, select] = useState(0);
  if (!item) return <Navigate to="/" />;
  const active = workflow.map((n) => item.sections[n]);
  const s = item.sections[tab],
    running = d.busy === item.id;
  const retry = (step: Step) => (
    <button
      disabled={!!d.busy || !meaningful(item)}
      onClick={() => begin(item.id, step)}
    >
      <RefreshCw />
      {step === 9 && item.sections[9].status === "Running"
        ? "Generating roadmap…"
        : step === 9
          ? item.topics.length
            ? "Regenerate Roadmap"
            : "Generate Roadmap"
          : item.sections[step].status === "Failed"
            ? "Retry"
            : "Regenerate"}
    </button>
  );
  return (
    <>
      <Link className="back" to="/">
        <ArrowLeft />
        Interviews
      </Link>
      <div className="row">
        <div className="flex items-center gap-4">
          <Mark item={item} />
          <div>
            <h1>
              {item.company ||
                item.sections[10].content.brief?.companyName ||
                "Untitled interview"}
            </h1>
            <div className="role">
              {item.title ||
                item.sections[10].content.brief?.roleTitle ||
                "Role undecided"}
            </div>
          </div>
          <Status item={item} />
        </div>
        <div className="flex gap-2">
          <button
            title="Export JSON"
            onClick={() => send({ op: "export", id: item.id })}
          >
            <Download />
          </button>
          <Actions item={item} />
        </div>
      </div>
      <div className="row meta">
        <Details item={item} />
        <Meter item={item} />
      </div>
      <div className="tabs">
        {tabs.map((n) => (
          <button key={n} aria-pressed={tab === n} onClick={() => select(n)}>
            {n === 0 ? "Overview" : steps[n]}
          </button>
        ))}
      </div>
      {!d.demo && (running || tab === 0) && (
        <div className="research-state">
          {(running || item.status !== "Ready") && (
            <div className="row">
              <span>
                {running ? (
                  <>
                    <LoaderCircle className="animate-spin" />{" "}
                    {
                      steps[
                        active.find((a) => a.status === "Running")?.step ?? 0
                      ]
                    }{" "}
                    · {active.filter((a) => a.status === "Completed").length}/
                    {active.length} complete
                  </>
                ) : !meaningful(item) ? (
                  "Add a company, title, description or URL."
                ) : (
                  active.find((a) => a.error)?.error ||
                  (active.some((a) => a.content.degraded)
                    ? "Limited web evidence. Resume to refresh."
                    : privacy)
                )}
              </span>
              {running ? (
                <button onClick={() => send({ op: "cancel" })}>Cancel</button>
              ) : (
                <button
                  className="primary"
                  disabled={!meaningful(item) || !!d.busy}
                  onClick={() => begin(item.id)}
                >
                  <Play />
                  {item.status === "Draft"
                    ? "Start research"
                    : "Resume research"}
                </button>
              )}
            </div>
          )}
          {item.status !== "Draft" && (
            <details key={String(running)} open={running}>
              <summary>
                <ChevronDown />
                Workflow details
              </summary>
              {workflow.map((step) => {
                const a = item.sections[step];
                return (
                  <div className="row record" key={step}>
                    <span>
                      {steps[step]}
                      <small>
                        {a.error ||
                          (a.content.degraded
                            ? "Limited evidence"
                            : a.content.cached
                              ? "Reused recent research"
                              : a.status === "Completed" && a.updated
                                ? new Date(a.updated).toLocaleString()
                                : "")}
                      </small>
                    </span>
                    <small>
                      {a.status === "Completed" && <Check />}
                      {a.status}
                    </small>
                    {!running && retry(step)}
                  </div>
                );
              })}
            </details>
          )}
        </div>
      )}
      {tab === 0 || tab === 2 || tab === 5 ? (
        <Summary item={item} tab={tab} />
      ) : (
        <>
          <div className="row">
            <h2>{steps[tab]}</h2>
            {!d.demo &&
              (item.status !== "Draft" || (tab === 9 && meaningful(item))) &&
              retry(tab === 9 ? 9 : 6)}
          </div>
          {tab === 9 &&
            !d.demo &&
            (s.content.preliminary ||
              item.status === "Incomplete" ||
              !item.topics.length) && (
              <p className="notice">
                {!item.topics.length
                  ? meaningful(item)
                    ? "Generate a roadmap now using available interview details, even if research is incomplete."
                    : "Add a company, role, posting or description to generate a roadmap."
                  : s.content.preliminary
                    ? "Preliminary roadmap · " +
                      s.content.note +
                      " Resume research to refine these topics. Completed and custom topics are kept."
                    : "Research is incomplete. Your existing checklist is saved."}
              </p>
            )}
          {s.error && <p className="notice">{s.error}</p>}
          {tab === 9 ? (
            <Roadmap item={item} />
          ) : (
            <>
              <Results item={item} c={s.content} />
              {s.status === "Pending" && (
                <p>Run research from Overview to populate this section.</p>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}
