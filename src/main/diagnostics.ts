import { z } from "zod";
export class Failure extends Error {
  constructor(
    message: string,
    readonly stop = false,
  ) {
    super(message);
  }
}
export class Trace {
  start = Date.now();
  attempts = 0;
  completion = "local";
  events: string[] = [];
  event(detail: string) {
    if (this.events.length < 32) this.events.push(detail.slice(0, 350));
  }
}
export function fields(error: z.ZodError) {
  return error.issues
    .slice(0, 5)
    .map(
      (i) =>
        (i.path.join(".") || "root") +
        " " +
        i.code +
        ("maximum" in i ? " max " + String(i.maximum) : ""),
    )
    .join(", ");
}
export function explain(e: unknown) {
  if (e instanceof Failure) return e;
  if (e instanceof z.ZodError)
    return new Failure("Schema validation failed — " + fields(e));
  const cause = e instanceof Error ? e.cause : undefined;
  const code = String(
    (cause as { code?: string })?.code ?? (e as { code?: string })?.code ?? "",
  );
  if (e instanceof SyntaxError)
    return new Failure(
      "Invalid JSON in a response or stored section. Retry the affected section.",
    );
  if (/SQLITE/.test(code))
    return new Failure(
      "Database persistence failure. Check disk space and permissions before retrying.",
      true,
    );
  if (e instanceof Error) {
    if (
      /reconnect|grant expired|authorization|plan permission/i.test(e.message)
    )
      return new Failure(
        "Authentication failure. Reconnect in Settings.",
        true,
      );
    if (e.name === "TimeoutError" || /TIMEOUT|ETIMEDOUT/.test(code))
      return new Failure(
        "Network timeout. Retry this stage when the connection is stable.",
      );
    if (
      (e instanceof TypeError &&
        /fetch|network|terminated|socket/i.test(e.message)) ||
      /ECONN|ENOTFOUND|EAI_AGAIN|UND_ERR/.test(code)
    ) {
      const safe = [
        "ECONNRESET",
        "ENOTFOUND",
        "EAI_AGAIN",
        "UND_ERR_SOCKET",
        "ECONNREFUSED",
      ].includes(code)
        ? " (" + code + ")"
        : "";
      return new Failure(
        "Network interruption" +
          safe +
          ". Check connectivity and retry this stage.",
      );
    }
  }
  return new Failure(
    "Research processing error. Retry this section and inspect the stage diagnostics.",
  );
}
export function remote(reason: string, status = 0) {
  if (
    /quota|usage_limit|usage_unavailable|budget_exceeded|allowance|insufficient_credits/i.test(
      reason,
    ) ||
    status === 402 ||
    status === 429
  )
    return new Failure(
      "Subscription or usage limit reached. Review ChatGPT usage and retry later.",
      true,
    );
  if (status === 401 || /expired_token|invalid_token/.test(reason))
    return new Failure("Authentication failure. Reconnect in Settings.", true);
  if (status === 403 || /not_eligible|scope_not_authorized/.test(reason))
    return new Failure(
      "Plan access unavailable for this account, model or workspace.",
      true,
    );
  if (/web.search|search.*disabled/i.test(reason))
    return new Failure(
      "Web search unavailable. Choose another eligible model or retry later.",
    );
  if (
    status === 400 ||
    status === 422 ||
    /unsupported|invalid_request/.test(reason)
  )
    return new Failure(
      "Unsupported API feature or model. Check the model in Settings.",
    );
  return new Failure(
    status
      ? "OpenAI service error (HTTP " + status + "). Retry later."
      : "Incomplete model response. Retry the section.",
  );
}
