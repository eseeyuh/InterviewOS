import {
  trusted,
  requireStore,
  installId,
  replaceVault,
  exportRecord,
  userError,
} from "./security";
import {
  app,
  BrowserWindow,
  ipcMain,
  shell,
  safeStorage,
  dialog,
  session,
} from "electron";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { existsSync, readFileSync } from "node:fs";
import { command, meaningful, type State, type Reply } from "../shared";
import { Account, readVault, type Vault } from "./auth";
import { connect, Repo } from "./database";
import { extract, destination, resumeText, resetCache } from "./extract";
import { provider } from "./provider";
import { explain } from "./diagnostics";
import { research } from "./research";
import { seed } from "./demo";
const root = app.getPath("userData");
const file = join(root, "session.vault");
function checkStore() {
  requireStore(
    safeStorage.isEncryptionAvailable(),
    process.platform === "linux"
      ? safeStorage.getSelectedStorageBackend()
      : "os",
  );
}
function protect(v: Vault) {
  checkStore();
  replaceVault(file, safeStorage.encryptString(JSON.stringify(v)));
}
let account: Account,
  repo: Repo | undefined,
  models: State["models"] = [],
  warning = "",
  busy = "",
  controller: AbortController | undefined;
function state(): State {
  return {
    account:
      repo?.owner === "demo"
        ? "Demo workspace"
        : repo
          ? account.current?.name || ""
          : "",
    demo: repo?.owner === "demo",
    model: repo?.model || "",
    models,
    version: app.getVersion(),
    profiles:
      repo?.owner === "demo" ? [] : account.vault.profiles.map((p) => p.name),
    active: repo?.owner === "demo" ? undefined : account.vault.active,
    items:
      repo?.list().map((item) => ({
        ...item,
        // Keep legacy reports and roadmap evidence available for local export and research only.
        sections: item.sections.map((s) =>
          [0, 6, 9, 10].includes(s.step) ? s : { ...s, content: {} },
        ),
        sources: item.sources.filter((source) => source.section === 6),
      })) || [],
    warning,
    busy,
  };
}
async function start() {
  const db = connect(join(root, "interviews.sqlite"));
  let locked = false;
  let vault: Vault = {
    host: installId(join(root, "installation.id")),
    profiles: [],
  };
  try {
    if (existsSync(file)) {
      checkStore();
      vault = readVault(safeStorage.decryptString(readFileSync(file)));
    }
  } catch {
    locked = true;
    warning = "Cannot unlock saved credentials. Check your OS keychain.";
  }
  account = new Account(vault, protect);
  async function activate() {
    const profile = account.current;
    if (!profile?.tokens) return;
    warning = "";
    models = [];
    repo = new Repo(
      db,
      JSON.stringify([profile.sub, profile.client]),
      profile.name,
    );
    if (!account.enabled) {
      warning = "Plan usage disabled. Reconnect to grant permission.";
      return;
    }
    try {
      models = await account.models();
      if (!models.some((m) => m.slug === repo?.model))
        repo.model = models[0]?.slug || "";
      if (!models.length)
        warning = "No eligible models returned. Check your ChatGPT plan.";
    } catch (e) {
      warning =
        e instanceof Error &&
        e.name === "Error" &&
        /^(Plan|ChatGPT|Model|Grant|Session|Authorization)/.test(e.message)
          ? e.message
          : "Cannot verify model access. Check your connection and reconnect in Settings.";
      if (!profile.tokens) repo = undefined;
    }
  }
  const html = pathToFileURL(join(__dirname, "index.html")).href;
  const win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 860,
    minHeight: 620,
    backgroundColor: "#101113",
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      webviewTag: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      devTools: !app.isPackaged,
    },
  });
  win.setMenu(null);
  win.webContents.on("will-attach-webview", (e) => e.preventDefault());
  win.webContents.on("will-frame-navigate", (e) => e.preventDefault());
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.on("will-download", (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  session.defaultSession.setPermissionRequestHandler((_wc, _p, cb) =>
    cb(false),
  );
  let changing = false;
  ipcMain.handle("interview", async (event, raw): Promise<Reply> => {
    if (
      !trusted(
        event.sender,
        win.webContents,
        event.senderFrame,
        win.webContents.mainFrame,
        event.senderFrame?.url ?? "",
        html,
      )
    )
      throw Error("Denied");
    const extra: Partial<Reply> = {};
    const checked = command.safeParse(raw);
    if (!checked.success)
      return {
        state: state(),
        error: "Invalid request. Check fields, URL and attachment size.",
      };
    const c = checked.data;
    if (c.op === "read") return { state: state() };
    if (c.op === "cancel") {
      controller?.abort();
      return { state: state() };
    }
    if (
      changing ||
      (busy && !["open", "export", "change", "topic"].includes(c.op))
    )
      return {
        state: state(),
        error: "Wait for the current operation or cancel it first.",
      };
    changing = true;
    try {
      if (c.op === "login") {
        if (repo?.owner === "demo") throw Error("Denied");
        if (locked) throw Error("Cannot unlock credential store.");
        protect(account.vault);
        controller = new AbortController();
        busy = "login";
        await account.login(
          c.profile,
          (s) => shell.openExternal(s),
          controller.signal,
        );
        resetCache();
        await activate();
      } else if (c.op === "demo" && !repo) {
        const first = !db
          .prepare("SELECT 1 FROM accounts WHERE id='demo'")
          .get();
        repo = new Repo(db, "demo", "Demo");
        if (first) seed(repo);
        warning = "";
        models = [];
      } else if (repo) {
        if ("id" in c && c.id) repo.get(c.id);
        switch (c.op) {
          case "logout":
          case "clear": {
            const demo = repo.owner === "demo";
            if (c.op === "clear") repo.clear();
            if (!demo)
              try {
                extra.message = await account.logout(c.op === "clear");
              } catch {
                locked = true;
                extra.error =
                  "Cannot update saved credentials. Disconnect InterviewOS in ChatGPT Settings before restarting.";
              }
            resetCache();
            repo = undefined;
            models = [];
            warning = "";
            break;
          }
          case "model":
            if (models.some((m) => m.slug === c.slug)) repo.model = c.slug;
            break;
          case "open": {
            if (
              c.url !== "https://chatgpt.com/settings/usage" &&
              !repo
                .list()
                .some(
                  (i) =>
                    i.sections[10].content.brief?.officialWebsite === c.url ||
                    i.sources.some((a) => a.url === c.url),
                )
            )
              throw Error("Unknown source link.");
            const target = await destination(c.url);
            await shell.openExternal(target.u.href);
            break;
          }
          case "extract":
            extra.extracted = await extract(c.url);
            break;
          case "save":
            extra.saved = repo.save(
              c.data,
              c.id,
              c.resume
                ? {
                    name: c.resume.name,
                    body: await resumeText(
                      c.resume.name,
                      c.resume.bytes,
                      c.resume.mime,
                    ),
                  }
                : c.resume,
            );
            break;
          case "delete":
            repo.remove(c.id);
            break;
          case "archive":
            repo.archive(c.id);
            break;
          case "export": {
            const { filePath } = await dialog.showSaveDialog(win, {
              defaultPath: "InterviewOS.json",
              filters: [{ name: "JSON", extensions: ["json"] }],
            });
            if (filePath) {
              exportRecord(filePath, repo.get(c.id));
              extra.message = "Interview exported.";
            }
            break;
          }
          case "topic":
          case "change": {
            const list = repo.get(c.id).topics;
            const i = list.findIndex((t) => t.id === c.topic);
            if (c.topic && i < 0) throw Error("Topic unavailable.");
            if (c.op === "topic") {
              if (!c.topic)
                list.push({
                  ...c.data,
                  id: randomUUID(),
                  custom: true,
                  done: false,
                  basis: "Custom topic",
                  refs: [],
                });
              else if (list[i].custom) Object.assign(list[i], c.data);
            } else if (c.mode === "toggle") list[i].done = !list[i].done;
            else if (c.mode === "remove") list.splice(i, 1);
            else {
              const direction = c.mode === "up" ? -1 : 1;
              let j = i + direction;
              while (list[j] && list[j].category !== list[i].category)
                j += direction;
              if (list[j]) [list[i], list[j]] = [list[j], list[i]];
            }
            repo.topics(c.id, list);
            break;
          }
          case "research": {
            if (
              repo.owner === "demo" ||
              !models.some((m) => m.slug === repo?.model)
            )
              throw Error("Connect an eligible ChatGPT account in Settings.");
            if (!meaningful(repo.get(c.id)))
              throw Error(
                "Add a company, job title, posting URL or description.",
              );
            controller = new AbortController();
            busy = c.id;
            void research(
              repo,
              c.id,
              provider(account, repo.model),
              controller.signal,
              c.step,
            )
              .catch((e) => {
                warning = explain(e).message;
              })
              .finally(() => {
                busy = "";
                controller = undefined;
                if (!account.current?.tokens) {
                  warning = "Session revoked. Reconnect.";
                  repo = undefined;
                  models = [];
                }
              });
            break;
          }
        }
      } else throw Error("Connect an account or enter Demo Mode.");
    } catch (e) {
      extra.error = userError(e);
    } finally {
      changing = false;
      if (busy === "login") {
        busy = "";
        controller = undefined;
      }
    }
    return { ...extra, state: state() };
  });
  if (account.current?.tokens) {
    busy = "connecting";
    void activate().finally(() => {
      busy = "";
    });
  }
  await win.loadURL(html);
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app
    .whenReady()
    .then(start)
    .catch(() => {
      dialog.showErrorBox(
        "InterviewOS",
        "Cannot open workspace. Check local storage permissions.",
      );
      app.quit();
    });
  app.on("second-instance", () => BrowserWindow.getAllWindows()[0]?.focus());
  app.on("window-all-closed", () => app.quit());
}
