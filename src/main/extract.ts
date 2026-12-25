import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import ip from "ipaddr.js";
import { Parser } from "htmlparser2";
function readMarkup(html: string) {
  const scripts: string[] = [];
  let metadata = 0,
    pageTitle = "";
  let depth = 0,
    skip = 0,
    json = 0,
    heading = 0,
    section = 0,
    title = "",
    description = "",
    text = "";
  new Parser({
    onopentag(tag, a) {
      depth++;
      if (skip) return;
      if (
        [
          "script",
          "style",
          "nav",
          "footer",
          "form",
          "iframe",
          "noscript",
        ].includes(tag)
      ) {
        skip = depth;
        if (tag === "script" && a.type === "application/ld+json") {
          json = depth;
          scripts.push("");
        }
        return;
      }
      if (tag === "title") metadata = depth;
      if (tag === "h1" && !title) heading = depth;
      if (
        !section &&
        !description &&
        (["main", "article"].includes(tag) ||
          a.itemprop === "description" ||
          a.class?.includes("job-description"))
      )
        section = depth;
      if (/^(p|div|li|br|h\d)$/.test(tag)) {
        text += "\n";
        if (section) description += "\n";
      }
    },
    ontext(v) {
      if (json) {
        scripts[scripts.length - 1] += v;
        return;
      }
      if (skip) return;
      if (metadata) pageTitle += v;
      text += v;
      if (heading) title += v;
      if (section) description += v;
    },
    onclosetag() {
      if (depth === metadata) metadata = 0;
      if (depth === skip) skip = json = 0;
      if (depth === section) section = 0;
      if (depth === heading) heading = 0;
      depth--;
    },
  }).end(html);
  return { scripts, title, description, text, pageTitle };
}
import { url, type Draft } from "../shared";
export function publicAddress(address: string) {
  const a = ip.process(address);
  return (
    a.range() === "unicast" &&
    (a.kind() === "ipv4" || (a.toByteArray()[0] & 224) === 32)
  );
}
export async function destination(
  value: string,
  resolve = (host: string) => lookup(host, { all: true }),
  signal = AbortSignal.timeout(5000),
) {
  const u = new URL(url.parse(value));
  const host = u.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (
    u.port ||
    /(^|\.)(localhost|local|internal|home|lan|arpa)$/.test(host) ||
    (!host.includes(".") && !host.includes(":"))
  )
    throw Error("Only public HTTP and HTTPS sites are supported.");
  signal.throwIfAborted();
  let abort!: () => void;
  const answers = await Promise.race([
    resolve(host),
    new Promise<never>((_, no) => {
      abort = () => no(signal.reason);
      signal.addEventListener("abort", abort, { once: true });
    }),
  ]).finally(() => signal.removeEventListener("abort", abort));
  if (!answers.length || answers.some((a) => !publicAddress(a.address)))
    throw Error("Private network addresses are blocked.");
  return { u, ...answers[0] };
}
export async function page(
  value: string,
  signal: AbortSignal,
  redirects = 0,
): Promise<string> {
  if (redirects > 4) throw Error("Too many redirects.");
  const { u, address, family } = await destination(value, undefined, signal);
  const res = await new Promise<http.IncomingMessage>((ok, no) => {
    const client = u.protocol === "https:" ? https : http;
    client
      .get(
        u,
        {
          signal,
          agent: false,
          family,
          lookup: (_host, _opts, cb) => cb(null, address, family),
          headers: { "User-Agent": "InterviewOS/1.0", Accept: "text/html" },
        },
        ok,
      )
      .on("error", no);
  });
  if (res.statusCode! >= 300 && res.statusCode! < 400 && res.headers.location) {
    res.destroy();
    const next = new URL(res.headers.location, u);
    if (u.protocol === "https:" && next.protocol !== "https:")
      throw Error("Insecure redirect.");
    return page(next.href, signal, redirects + 1);
  }
  if (
    res.statusCode !== 200 ||
    !/^text\/html(?:;|$)/i.test(res.headers["content-type"] ?? "") ||
    Number(res.headers["content-length"]) > 3000000 ||
    (res.headers["content-encoding"] &&
      res.headers["content-encoding"] !== "identity")
  ) {
    res.destroy();
    throw Error("Posting unavailable.");
  }
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of res) {
    size += chunk.length;
    if (size > 3000000) throw Error("Page too large.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString();
}
export function parseJob(html: string): Partial<Draft> {
  const parsed = readMarkup(html);
  const clean = (v: unknown) =>
    typeof v === "string"
      ? readMarkup(v)
          .text.replace(/[ \t]+/g, " ")
          .replace(/\n\s*\n/g, "\n")
          .trim()
      : "";
  const first = (a: unknown) => (Array.isArray(a) ? a[0] : a);
  for (const tag of parsed.scripts) {
    try {
      const obj = JSON.parse(tag);
      const j = [obj]
        .flat()
        .flatMap((v) => v["@graph"] || v)
        .find((v) => [v["@type"]].flat().includes("JobPosting"));
      if (!j) continue;
      const a = first(j.jobLocation)?.address;
      return {
        company: clean(j.hiringOrganization?.name),
        title: clean(j.title),
        city: clean(a?.addressLocality),
        country: clean(a?.addressCountry?.name || a?.addressCountry),
        description: [
          "description",
          "responsibilities",
          "qualifications",
          "preferredQualifications",
          "skills",
          "experienceRequirements",
          "technologyStack",
        ]
          .map((k) => {
            const v = clean(
              [j[k]]
                .flat()
                .filter((x) => typeof x === "string")
                .join(", "),
            );
            return v && (k === "description" ? "" : k + ": ") + v;
          })
          .filter(Boolean)
          .join("\n")
          .slice(0, 50000),
      };
    } catch {
      continue;
    }
  }
  const description = parsed.description.trim();
  if (
    description.length < 120 ||
    /captcha|access denied|sign in to view|job (has )?expired/i.test(
      description,
    )
  )
    throw Error("No readable posting.");
  const title = parsed.title.trim().slice(0, 400);
  const prefix = "Job Application for " + title + " at ";
  const company =
    title && parsed.pageTitle.startsWith(prefix)
      ? parsed.pageTitle.slice(prefix.length).trim().slice(0, 400)
      : "";
  return { description: description.slice(0, 50000), title, company };
}
const cache = new Map<string, { time: number; data: Partial<Draft> }>();
export function resetCache() {
  cache.clear();
}
export async function extract(
  value: string,
  signal = AbortSignal.timeout(15000),
  refresh = false,
) {
  const hit = cache.get(value);
  if (!refresh && hit && Date.now() - hit.time < 3600000) return hit.data;
  try {
    const data = parseJob(
      await page(value, AbortSignal.any([signal, AbortSignal.timeout(15000)])),
    );
    if (cache.size >= 25) cache.clear();
    cache.set(value, { time: Date.now(), data });
    return data;
  } catch {
    throw Error(
      "Cannot read this posting. Check the public URL or paste the job description manually.",
    );
  }
}
export function merge(d: Draft, e: Partial<Draft>) {
  return Object.fromEntries(
    Object.entries(d).map(([k, v]) => [k, v || e[k as keyof Draft] || ""]),
  ) as Draft;
}
import { Worker } from "node:worker_threads";
import { join } from "node:path";
export function readDocument(
  path: string,
  bytes: Uint8Array,
  pdf: boolean,
  timeout = 12000,
) {
  return new Promise<string>((ok, no) => {
    const worker = new Worker(path, {
      workerData: { pdf, bytes },
      resourceLimits: {
        maxOldGenerationSizeMb: 160,
        maxYoungGenerationSizeMb: 24,
        stackSizeMb: 4,
      },
      stdout: true,
      stderr: true,
    });
    const timer = setTimeout(() => {
      no(Error("Parser timeout"));
      void worker.terminate();
    }, timeout);
    worker.once("message", (value) => {
      ok(value);
      void worker.terminate();
    });
    worker.once("error", no);
    worker.once("exit", () => {
      clearTimeout(timer);
      no(Error("Parser exited"));
    });
  });
}
export async function resumeText(name: string, bytes: Uint8Array, mime = "") {
  try {
    if (
      (mime &&
        mime !== "application/octet-stream" &&
        mime !==
          (/\.pdf$/i.test(name)
            ? "application/pdf"
            : /\.txt$/i.test(name)
              ? "text/plain"
              : "application/vnd.openxmlformats-officedocument.wordprocessingml.document")) ||
      !bytes.length ||
      bytes.length > 8000000 ||
      !/^[^\\/:*?"<>|\u0000-\u001f\u202a-\u202e]{1,175}\.(txt|pdf|docx)$/i.test(
        name,
      )
    )
      throw Error();
    const header = Buffer.from(bytes.subarray(0, 8)).toString("latin1");
    const pdf = header.startsWith("%PDF-"),
      docx = header.startsWith("PK\x03\x04");
    if (pdf !== /\.pdf$/i.test(name) || docx !== /\.docx$/i.test(name))
      throw Error();
    const text =
      pdf || docx
        ? await readDocument(
            join(__dirname, "main", "document-worker.cjs"),
            bytes,
            pdf,
          )
        : new TextDecoder("utf8", { fatal: true }).decode(bytes);
    if (text.trim() && !text.includes("\0")) return text.trim().slice(0, 30000);
  } catch {
    /* no parser details in IPC */
  }
  throw Error(
    "Cannot extract résumé text. Use a readable PDF, DOCX or UTF-8 TXT.",
  );
}
