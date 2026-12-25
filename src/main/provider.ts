import { safeContext } from "./privacy";
import { z } from "zod";
import { createParser } from "eventsource-parser";
import { setTimeout as delay } from "node:timers/promises";
import { randomUUID } from "node:crypto";
import { url, type Source } from "../shared";
import type { Account } from "./auth";
import { instructions } from "./prompts";
import { Failure, Trace, explain, fields, remote } from "./diagnostics";

export async function stream(
  response: Response,
  section: number,
  trace = new Trace(),
) {
  if (!response.body)
    throw new Failure("Incomplete model response. Empty stream.");
  trace.completion = "streaming";
  let complete = false,
    searched = false,
    total = 0;
  const refs = new Map<string, Source>();
  const messages = new Map<number, Map<number, string>>();
  const commentary = new Set<number>();
  function source(hit: Record<string, unknown>, kind: string) {
    const checked = url.safeParse(hit?.url);
    if (!checked.success) return;
    const link = checked.data;
    if (refs.size >= 100 && !refs.has(link)) return;
    if (refs.has(link) && kind === "Search result") return;
    refs.set(link, {
      id: randomUUID(),
      url: link,
      title:
        typeof hit.title === "string"
          ? hit.title.slice(0, 400)
          : new URL(link).hostname,
      kind,
      published:
        typeof hit.published_at === "string"
          ? hit.published_at.slice(0, 80)
          : "",
      retrieved: new Date().toISOString(),
      section,
    });
  }
  function part(i: number, j: number, text: string, append = false) {
    if (typeof text !== "string" || !text) return;
    const pieces = messages.get(i) ?? new Map<number, string>();
    pieces.set(j, (append ? (pieces.get(j) ?? "") : "") + text);
    messages.set(i, pieces);
  }
  const parser = createParser({
    onEvent({ data }) {
      if (complete || data === "[DONE]") return;
      let e;
      try {
        e = JSON.parse(data);
      } catch {
        throw new Failure("Invalid JSON in stream event. Retry the section.");
      }
      if (!e || typeof e.type !== "string")
        throw new Failure("Invalid JSON event.");
      const i = e.output_index ?? 0,
        j = e.content_index ?? 0;
      if (
        ["response.failed", "response.incomplete", "error"].includes(e.type)
      ) {
        trace.completion = e.type;
        throw remote(
          JSON.stringify(
            e.response?.error ?? e.error ?? e.code ?? e.message ?? "",
          ),
        );
      }
      if (
        e.type === "response.output_item.added" &&
        e.item?.phase === "commentary"
      )
        commentary.add(i);
      if (e.type === "response.output_text.delta") part(i, j, e.delta, true);
      if (e.type === "response.output_text.done") part(i, j, e.text);
      if (
        e.type === "response.output_text.annotation.added" &&
        e.annotation?.type === "url_citation"
      )
        source(e.annotation, "Web citation");
      if (e.type === "response.web_search_call.completed") searched = true;
      if (e.type === "response.completed") {
        if (e.response?.status && e.response.status !== "completed")
          throw remote(JSON.stringify(e.response.error));
        complete = true;
        trace.completion = "completed";
        const usage = e.response?.usage;
        if (
          Number.isSafeInteger(usage?.input_tokens) &&
          Number.isSafeInteger(usage?.output_tokens)
        )
          trace.event(
            "tokens in=" + usage.input_tokens + " out=" + usage.output_tokens,
          );
      }
      const output =
        e.type === "response.completed"
          ? (e.response?.output ?? [])
          : e.type === "response.output_item.done"
            ? [e.item]
            : [];
      for (const [k, item] of output.entries()) {
        const index = e.type === "response.completed" ? k : i;
        if (item.type === "web_search_call" && item.status === "completed") {
          searched = true;
          for (const hit of item.action?.sources ?? [])
            source(hit, "Search result");
        }
        if (item.type !== "message") continue;
        if (item.status === "incomplete" || item.status === "failed")
          throw new Failure("Incomplete model response. Retry this section.");
        if (item.phase === "commentary") commentary.add(index);
        for (const [p, c] of (item.content ?? []).entries()) {
          if (c.type === "refusal")
            throw new Failure(
              "Model declined this request. Review the interview inputs.",
            );
          if (c.type !== "output_text") continue;
          part(index, p, c.text);
          for (const a of c.annotations ?? [])
            if (a.type === "url_citation") source(a, "Web citation");
        }
      }
    },
  });
  const decoder = new TextDecoder();
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    total += chunk.length;
    if (total > 8000000)
      throw new Failure(
        "Response too large. Reduce the job description and retry.",
      );
    parser.feed(decoder.decode(chunk, { stream: true }));
    if (complete) break;
  }
  parser.feed(decoder.decode() + "\n\n");
  if (!complete) {
    trace.completion = "interrupted";
    throw new Failure(
      "Incomplete model response. Stream ended before completion. Retry this section.",
    );
  }
  const answers = [...messages]
    .filter(([i]) => !commentary.has(i))
    .sort(([a], [b]) => a - b);
  const text = answers
    .map(([, m]) =>
      [...m]
        .sort(([a], [b]) => a - b)
        .map(([, s]) => s)
        .join(""),
    )
    .join("");
  trace.event(
    "messages=" +
      messages.size +
      " commentary=" +
      commentary.size +
      " chars=" +
      text.length +
      " search=" +
      searched +
      " links=" +
      refs.size,
  );
  return { text, searched, sources: searched ? [...refs.values()] : [] };
}

// Locate a single complete object, respecting escaped JSON strings and nested braces.
export function decode(raw: string): unknown {
  if (raw.length > 250000) throw new Failure("Response too large.");
  const value = raw.trim();
  try {
    return JSON.parse(value);
  } catch {
    /* handle wrappers below */
  }
  let depth = 0,
    quoted = false,
    escape = false,
    start = -1;
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (depth === 0 && c !== "{") continue;
    if (escape) {
      escape = false;
      continue;
    }
    if (quoted && c === "\\") {
      escape = true;
      continue;
    }
    if (c === '"') quoted = !quoted;
    if (quoted) continue;
    if (c === "{") {
      if (!depth) start = i;
      depth++;
    }
    if (c === "}" && --depth === 0) {
      if (value.slice(i + 1).includes("{") || value.startsWith("[")) break;
      try {
        return JSON.parse(value.slice(start, i + 1));
      } catch {
        break;
      }
    }
  }
  throw new Failure("Invalid JSON. Expected one complete object.");
}
export type Ask = (
  step: number,
  stage: string,
  context: unknown,
  schema: z.ZodType,
  signal: AbortSignal,
  trace?: Trace,
) => Promise<{ data: unknown; sources: Source[]; degraded: boolean }>;
export function provider(account: Account, model: string): Ask {
  let searchAvailable = true,
    native = true,
    includeSources = true;
  return async (step, stage, context, schema, signal, trace = new Trace()) => {
    context = safeContext(step, context);
    const external = step === 10 || step === 6;
    let previous = "",
      issue = "",
      retries = 0;
    const shape = z.toJSONSchema(schema);
    delete shape.$schema;
    const schemaText = JSON.stringify(shape, (key, value) =>
      key === "default" ? undefined : value,
    );
    let evidence: Source[] = [],
      searched = false;
    while (trace.attempts < 4) {
      signal.throwIfAborted();
      const web = external && searchAvailable && !issue;
      const structured = native && !web;
      const payload = {
        model,
        stream: true,
        store: false,
        instructions:
          instructions(step, stage, web) +
          (structured ? "" : "\nRequired output schema: " + schemaText) +
          (issue
            ? "\nRepair the previous JSON. Preserve facts and original source URLs, correct these problems: " +
              issue +
              ". No new research."
            : ""),
        input: [
          {
            role: "user",
            content: JSON.stringify(
              issue
                ? {
                    previous,
                    allowedSources: evidence.map((a) => a.url),
                    ...(previous ? {} : { context }),
                  }
                : context,
            ),
          },
        ],
        ...(web
          ? {
              tools: [{ type: "web_search" }],
              ...(includeSources
                ? { include: ["web_search_call.action.sources"] }
                : {}),
            }
          : {}),
        ...(structured
          ? {
              text: {
                format: {
                  type: "json_schema",
                  name: "section",
                  strict: true,
                  schema: JSON.parse(schemaText),
                },
              },
            }
          : {}),
      };
      trace.attempts++;
      trace.completion = "requesting";
      trace.event(web ? "web" : structured ? "schema" : "json");
      let result;
      try {
        const res = await account.request("responses", {
          method: "POST",
          body: JSON.stringify(payload),
          signal: AbortSignal.any([signal, AbortSignal.timeout(150000)]),
        });
        trace.event("HTTP " + res.status);
        if (!res.ok) {
          const reader = res.body?.getReader();
          const reason = new TextDecoder().decode(
            (await reader?.read())?.value?.slice(0, 4000),
          );
          await reader?.cancel();
          trace.completion = "rejected";
          const failure = remote(reason, res.status);
          if (
            [400, 422].includes(res.status) &&
            web &&
            includeSources &&
            /include|action.sources/i.test(reason)
          ) {
            trace.event("source expansion unavailable");
            includeSources = false;
            continue;
          }
          if (
            [400, 403, 422].includes(res.status) &&
            web &&
            /web.search|tools?|search.*disabled/i.test(reason) &&
            !/not_eligible|usage_limit/.test(reason)
          ) {
            trace.event("web unavailable");
            searchAvailable = false;
            continue;
          }
          if (
            [400, 422].includes(res.status) &&
            structured &&
            /schema|format|structured/i.test(reason)
          ) {
            trace.event("schema unavailable");
            native = false;
            continue;
          }
          if (res.status >= 500 && retries++ < 1) {
            await delay(1000, undefined, { signal });
            continue;
          }
          throw failure;
        }
        result = await stream(res, step, trace);
      } catch (e) {
        const failure = explain(e);
        trace.event(failure.message);
        if (
          !signal.aborted &&
          web &&
          failure.message.startsWith("Web search unavailable")
        ) {
          searchAvailable = false;
          continue;
        }
        if (signal.aborted) throw e;
        if (
          /^Network/.test(failure.message) &&
          trace.completion === "requesting" &&
          retries++ < 1
        ) {
          await delay(1000, undefined, { signal });
          continue;
        }
        throw failure;
      }
      if (result.searched) {
        searched = true;
        evidence = result.sources;
      }
      let problem = "";
      try {
        const parsed = schema.safeParse(decode(result.text));
        if (parsed.success) {
          const json = JSON.stringify(parsed.data);
          const sources = evidence.filter((a) => json.includes(a.url));
          return {
            data: parsed.data,
            sources,
            degraded:
              external &&
              (!searched ||
                (step !== 6 && !sources.some((a) => json.includes(a.url)))),
          };
        }
        problem = "Schema validation failure — " + fields(parsed.error);
      } catch (e) {
        problem = explain(e).message;
      }
      trace.event(problem);
      if (issue)
        throw new Failure(
          problem + " After one repair attempt. Retry this section.",
        );
      issue = problem;
      previous = result.text.slice(0, 60000);
    }
    throw new Failure("Request retry budget reached. Retry the section.");
  };
}
