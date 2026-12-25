import { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  HashRouter,
  NavLink,
  Link,
  Routes,
  Route,
  useNavigate,
  useLocation,
  Navigate,
} from "react-router-dom";
import {
  Layers,
  PanelsTopLeft,
  Plus,
  Settings2,
  PanelLeft,
  ArrowUpRight,
  FlaskConical,
  ChevronRight,
  ShieldCheck,
  Search,
  SlidersHorizontal,
  Archive,
  ArchiveRestore,
  Trash2,
  Pencil,
  Download,
  MapPin,
  CalendarDays,
  ArrowRight,
  UserRound,
  X,
  Sun,
  Moon,
  Monitor,
  Leaf,
  TramFront,
  Building2,
} from "lucide-react";
import "@fontsource-variable/inter";
import "./style.css";
import { type Interview, progress, statuses } from "../shared";
import { send, useApp, useData } from "./store";
import { Editor, Workspace } from "./workspace";
export function Brand() {
  return (
    <div className="brand">
      <span className="logo">
        <Layers size={22} />
      </span>
      <strong>
        Interview<span>OS</span>
      </strong>
    </div>
  );
}
function Connect() {
  const d = useData(),
    pending = useApp((s) => s.pending);
  return (
    <div className="connect">
      <div className="panel">
        <Brand />
        <h1>Prepare for your next interview</h1>
        <p>
          Research a company, understand the role and track what to prepare in
          one place.
        </p>
        {pending || d.busy ? (
          <>
            <p>
              {pending
                ? "Complete sign-in in your browser…"
                : "Checking account access…"}
            </p>
            {pending && (
              <button onClick={() => send({ op: "cancel" })}>Cancel</button>
            )}
          </>
        ) : (
          <>
            {d.profiles.map((p, i) => (
              <button key={i} onClick={() => send({ op: "login", profile: i })}>
                Reconnect {p}
              </button>
            ))}
            <button
              className="primary"
              onClick={() => send({ op: "login", profile: -1 })}
            >
              Continue with ChatGPT <ArrowUpRight />
            </button>
            <button onClick={() => send({ op: "demo" })}>
              <FlaskConical />
              Explore Demo Mode
            </button>
          </>
        )}
        <small>
          <ShieldCheck />
          Interviews stay on this device. Research uses eligible ChatGPT plan
          allowance. No API key required.
        </small>
      </div>
    </div>
  );
}
export function Status({ item }: { item: Interview }) {
  return <span className={"badge " + item.status}>{item.status}</span>;
}
export function Meter({ item }: { item: Interview }) {
  const { count, percent } = progress(item.topics);
  return (
    <div className="meter">
      <div className="row">
        <span>
          {item.topics.length
            ? count + " of " + item.topics.length + " topics completed"
            : "No preparation topics"}
        </span>
        <strong>{percent}%</strong>
      </div>
      <progress max="100" value={percent} />
    </div>
  );
}
export function Details({ item: i }: { item: Interview }) {
  return (
    <div className="details">
      {(i.city || i.country) && (
        <span>
          <MapPin />
          {[i.city, i.country].filter(Boolean).join(", ")}
        </span>
      )}
      {i.date && (
        <span>
          <CalendarDays />
          {new Date(i.date + "T12:00").toLocaleDateString(undefined, {
            day: "numeric",
            month: "short",
            year: "numeric",
          })}
        </span>
      )}
      <span>{i.stage || "Stage undecided"}</span>
    </div>
  );
}
export function Actions({ item: i }: { item: Interview }) {
  const nav = useNavigate(),
    id = i.id;
  return (
    <div className="actions">
      <button title="Edit interview" onClick={() => nav("/edit/" + id)}>
        <Pencil />
      </button>
      <button
        title={i.archived ? "Restore" : "Archive"}
        onClick={() => send({ op: "archive", id })}
      >
        {i.archived ? <ArchiveRestore /> : <Archive />}
      </button>
      <button
        title="Delete interview"
        onClick={async () => {
          if (
            confirm(
              "Permanently delete this interview, résumé and progress?",
            ) &&
            (await send({ op: "delete", id }))
          )
            nav("/");
        }}
      >
        <Trash2 />
      </button>
    </div>
  );
}
export function Mark({ item }: { item: Interview }) {
  return (
    <span
      className={"mark " + (item.company === "Morrow Transit" ? "blue" : "")}
    >
      {item.company === "Canopy Signal" ? (
        <Leaf />
      ) : item.company === "Morrow Transit" ? (
        <TramFront />
      ) : (
        item.company?.[0] || <Building2 />
      )}
    </span>
  );
}
function Dashboard() {
  const d = useData(),
    [q, query] = useState(""),
    [status, filter] = useState("All statuses"),
    [archive, toggle] = useState(false);
  const items = d.items.filter(
    (i) =>
      i.archived === archive &&
      [i.company, i.title, i.city, i.country, i.stage]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()) &&
      (status === "All statuses" ||
        i.status === status ||
        (status === "Prepared" && progress(i.topics).percent === 100) ||
        (status === "To prepare" && progress(i.topics).percent < 100)),
  );
  return (
    <>
      <div className="row">
        <div>
          <h1>Interviews</h1>
          <p>Manage your interviews and track your preparation.</p>
        </div>
        <Link className="btn primary" to="/new">
          <Plus />
          New Interview
        </Link>
      </div>
      <div className="filters">
        <label className="search">
          <Search />
          <input
            aria-label="Search interviews"
            placeholder="Search interviews…"
            value={q}
            onChange={(e) => query(e.target.value)}
          />
        </label>
        <label className="select">
          <SlidersHorizontal />
          <select
            aria-label="Filter status"
            value={status}
            onChange={(e) => filter(e.target.value)}
          >
            {["All statuses", "To prepare", "Prepared", ...statuses].map(
              (v) => (
                <option key={v}>{v}</option>
              ),
            )}
          </select>
        </label>
        <button aria-pressed={archive} onClick={() => toggle(!archive)}>
          <Archive />
          {archive ? "Show active" : "Archived"}
        </button>
      </div>
      <div className="cards">
        {items.map((i) => (
          <article className="panel card" key={i.id}>
            <Link to={"/view/" + i.id}>
              <div className="row">
                <Mark item={i} />
                <Status item={i} />
              </div>
              <h2>{i.company || "Untitled interview"}</h2>
              <div className="role">{i.title || "Role undecided"}</div>
              <Details item={i} />
              <Meter item={i} />
            </Link>
            <footer className="row">
              <Link to={"/view/" + i.id}>
                Open interview <ArrowRight />
              </Link>
              <Actions item={i} />
            </footer>
          </article>
        ))}
      </div>
      {!items.length && (
        <div className="empty">
          <PanelsTopLeft />
          <h2>
            {d.items.length
              ? "No matching interviews"
              : "Create your first interview"}
          </h2>
          <p>
            {d.items.length
              ? "Try another search or filter."
              : "Start with a job posting, a company or an empty draft."}
          </p>
        </div>
      )}
    </>
  );
}
function Settings({ theme, set }: { theme: string; set: (v: string) => void }) {
  const d = useData(),
    nav = useNavigate(),
    pending = useApp((s) => s.pending);
  return (
    <div className="narrow">
      <h1>Settings</h1>
      <section className="panel">
        <h2>ChatGPT account</h2>
        <p>
          {d.account || "Disconnected"} ·{" "}
          {d.demo ? "Offline demo" : d.account ? "Connected" : "Not connected"}
        </p>
        {d.account && !d.demo && (
          <label>
            Research model
            <select
              value={d.model}
              onChange={(e) => send({ op: "model", slug: e.target.value })}
            >
              {!d.models.length && <option>Unavailable</option>}
              {d.models.map((m) => (
                <option value={m.slug} key={m.slug}>
                  {m.display_name}
                </option>
              ))}
            </select>
          </label>
        )}
        <p>
          Eligible Plus and Pro plans can use ChatGPT allowance. Model and web
          search access depend on the account. There is no paid API fallback.
        </p>
        <div className="flex flex-wrap gap-2">
          {pending ? (
            <button onClick={() => send({ op: "cancel" })}>
              Cancel sign-in
            </button>
          ) : d.account ? (
            <>
              {!d.demo && (
                <>
                  <button
                    onClick={() =>
                      send({ op: "login", profile: d.active ?? -1 })
                    }
                  >
                    Reconnect
                  </button>
                  <button
                    onClick={() =>
                      send({
                        op: "open",
                        url: "https://chatgpt.com/settings/usage",
                      })
                    }
                  >
                    ChatGPT usage <ArrowUpRight />
                  </button>
                </>
              )}
              <button
                onClick={async () => {
                  if (await send({ op: "logout" })) nav("/");
                }}
              >
                {d.demo ? "Exit Demo Mode" : "Disconnect"}
              </button>
            </>
          ) : (
            <Link className="btn" to="/">
              Continue with ChatGPT
            </Link>
          )}
        </div>
      </section>
      <section className="panel">
        <h2>Appearance</h2>
        <div className="flex gap-2">
          {[Moon, Sun, Monitor].map((Icon, i) => {
            const v = ["Dark", "Light", "System"][i];
            return (
              <button key={v} aria-pressed={theme === v} onClick={() => set(v)}>
                <Icon />
                {v}
              </button>
            );
          })}
        </div>
      </section>
      {d.account && (
        <section className="panel">
          <h2>Local data</h2>
          <p>
            JSON exports include the job description, research and preparation
            progress. Résumé text is excluded. Findings may include personal
            details.
          </p>
          {d.items.map((i) => (
            <div className="row record" key={i.id}>
              <span>
                {i.company || "Untitled"} · {i.title}
              </span>
              <div className="flex">
                <button
                  title="Export JSON"
                  onClick={() => send({ op: "export", id: i.id })}
                >
                  <Download />
                </button>
                <Actions item={i} />
              </div>
            </div>
          ))}
          <button
            className="danger mt-4"
            onClick={async () => {
              if (
                confirm(
                  "Delete all interviews, résumés, progress and the local account registration for this workspace? This cannot be undone.",
                ) &&
                (await send({ op: "clear" }))
              )
                nav("/");
            }}
          >
            Clear local data
          </button>
        </section>
      )}
      <section className="panel">
        <h2>InterviewOS {d.version}</h2>
        <p>
          MIT license · No analytics. Interview records are stored locally in
          SQLite. Credentials use OS encryption. Research sends job details and
          optional résumé text to OpenAI. Public job links are fetched directly.
          SQLite and JSON exports are unencrypted. Web research can use job
          details. Only the roadmap request includes résumé content. Contact
          filtering is imperfect. OpenAI may process and retain requests under
          its policies. Sign out removes local tokens and attempts session
          revocation. To withdraw access, disconnect InterviewOS in ChatGPT
          Settings.
        </p>
      </section>
    </div>
  );
}
function App() {
  const { data: d, flash, pending } = useApp(),
    [small, collapse] = useState(false),
    [theme, set] = useState(localStorage.theme || "Dark");
  const path = useLocation().pathname;
  useEffect(() => {
    void send({ op: "read" });
  }, []);
  useEffect(() => {
    if (!d?.busy) return;
    const timer = setInterval(() => send({ op: "read" }), 650);
    return () => clearInterval(timer);
  }, [d?.busy]);
  useEffect(() => {
    localStorage.theme = theme;
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    document.querySelector("main")?.scrollTo(0, 0);
  }, [path]);
  if (!d) return <Brand />;
  const links = [
    ["/", "Interviews", PanelsTopLeft],
    ["/new", "New Interview", Plus],
    ["/settings", "Settings", Settings2],
  ] as const;
  return (
    <div className={"shell " + (small ? "small" : "")}>
      <aside>
        <Brand />
        <nav>
          {links.map(([to, name, Icon]) => (
            <NavLink
              key={to}
              to={to}
              title={name}
              className={({ isActive }) =>
                isActive || (to === "/" && /^\/(view|edit)/.test(path))
                  ? "active"
                  : ""
              }
            >
              <Icon />
              <span>{name}</span>
            </NavLink>
          ))}
        </nav>
        <Link to="/settings" className="account">
          <div className="avatar">
            {d.demo ? <FlaskConical /> : <UserRound />}
          </div>
          <div>
            <b>{d.account || "ChatGPT"}</b>
            <small>
              {d.demo ? "Demo Mode" : d.account ? "Connected" : "Disconnected"}
            </small>
          </div>
        </Link>
      </aside>
      <div className="body">
        <header>
          <button title="Toggle sidebar" onClick={() => collapse(!small)}>
            <PanelLeft />
          </button>
          <span>Workspace</span>
          <ChevronRight />
          {path === "/settings"
            ? "Settings"
            : path === "/new"
              ? "New Interview"
              : path.startsWith("/edit")
                ? "Edit interview"
                : "Interviews"}
          {d.demo && (
            <em>
              <FlaskConical />
              Demo Mode · Fictional data
            </em>
          )}
        </header>
        <main>
          <div className="wrap">
            {d.warning && <p className="notice">{d.warning}</p>}
            {d.busy &&
              d.busy !== "connecting" &&
              d.busy !== "login" &&
              !path.includes(d.busy) && (
                <Link className="notice" to={"/view/" + d.busy}>
                  Research running · View progress
                </Link>
              )}
            {!d.account && path !== "/settings" ? (
              <Connect />
            ) : (
              <Routes>
                <Route path="/" element={<Dashboard />} />
                <Route path="/new" element={<Editor key="new" />} />
                <Route path="/edit/:id" element={<Editor key={path} />} />
                <Route path="/view/:id" element={<Workspace key={path} />} />
                <Route
                  path="/settings"
                  element={<Settings theme={theme} set={set} />}
                />
                <Route path="*" element={<Navigate to="/" />} />
              </Routes>
            )}
          </div>
        </main>
      </div>
      {flash && (
        <button
          role="alert"
          className="toast"
          onClick={() => useApp.setState({ flash: "" })}
        >
          {flash}
          <X />
        </button>
      )}
      {pending && d.account && (
        <button className="toast" onClick={() => send({ op: "cancel" })}>
          Waiting for sign-in · Cancel
        </button>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <HashRouter>
    <App />
  </HashRouter>,
);
