import { createServer } from "node:http";
import { randomBytes, createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { z } from "zod";
const issuer = "https://auth.openai.com",
  resource = "https://api.openai.com/v1",
  dynamic = "dynamic_agent_client";
const random = () => randomBytes(32).toString("base64url");
const token = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive(),
  scope: z.string().optional(),
  refresh_token: z.string().optional(),
  id_token: z.string().optional(),
  earliest_refresh_at: z.number().optional(),
});
type Tokens = z.infer<typeof token> & { expires: number };
type Profile = { client: string; sub: string; name: string; tokens?: Tokens };
export type Vault = { host: string; profiles: Profile[]; active?: number };
export function readVault(raw: string): Vault {
  return z
    .object({
      host: z.string().min(1).max(256),
      active: z.number().int().nonnegative().optional(),
      profiles: z.array(
        z.object({
          client: z.string().min(1),
          sub: z.string().min(1),
          name: z.string(),
          tokens: token.extend({ expires: z.number() }).optional(),
        }),
      ),
    })
    .refine((v) => v.active === undefined || v.active < v.profiles.length)
    .parse(JSON.parse(raw));
}
export function callback(q: URLSearchParams, state: string, saved?: string) {
  if (
    ["code", "client_id", "state", "error"].some((k) => q.getAll(k).length > 1)
  )
    throw Error("Ambiguous callback.");
  if (q.get("state") !== state) throw Error("Sign-in state mismatch.");
  if (q.has("error")) throw Error("Sign-in declined. No code exchanged.");
  const client = q.get("client_id") ?? saved,
    code = q.get("code");
  if (!client || client === dynamic || !code || (saved && saved !== client))
    throw Error("Incomplete or mismatched account registration.");
  return { client, code };
}
async function discovery() {
  const res = await fetch(issuer + "/.well-known/openid-configuration", {
    signal: AbortSignal.timeout(15000),
    redirect: "error",
  });
  if (!res.ok) throw Error("Discovery unavailable.");
  const endpoint = z.url({ protocol: /^https$/ }).refine((v) => {
    const u = new URL(v);
    return u.origin === issuer && !u.username && !u.password && !u.hash;
  });
  return z
    .object({
      issuer: z.literal(issuer),
      jwks_uri: endpoint,
      revocation_endpoint: endpoint,
    })
    .parse(await res.json());
}
export async function verify(id: string, client: string, nonce: string) {
  const meta = await discovery();
  return identity(
    id,
    client,
    nonce,
    createRemoteJWKSet(new URL(meta.jwks_uri)),
  );
}
export async function identity(
  id: string,
  client: string,
  nonce: string,
  key: JWTVerifyGetKey,
) {
  const { payload } = await jwtVerify(id, key, {
    issuer,
    audience: client,
    requiredClaims: ["exp", "sub", "nonce"],
    algorithms: ["RS256", "ES256"],
  });
  if (
    (payload.azp !== undefined && payload.azp !== client) ||
    (Array.isArray(payload.aud) &&
      payload.aud.length > 1 &&
      payload.azp !== client) ||
    payload.nonce !== nonce ||
    !payload.sub
  )
    throw Error("Invalid sign-in identity.");
  return {
    sub: payload.sub,
    name: String(payload.email || payload.name || payload.sub),
  };
}
async function exchange(fields: Record<string, string>) {
  const res = await fetch(issuer + "/api/accounts/oauth/token", {
    method: "POST",
    body: new URLSearchParams({ ...fields, resource }),
    signal: AbortSignal.timeout(20000),
    redirect: "error",
  });
  if (!res.ok)
    throw Error(
      /invalid_grant|invalid_refresh_token|token_expired|refresh_token_expired|refresh_token_invalidated|refresh_token_reused/.test(
        await res.text(),
      )
        ? "Grant expired or revoked. Reconnect in Settings."
        : "OpenAI token service unavailable. Try again.",
    );
  const t = token.parse(await res.json());
  return { ...t, expires: Date.now() + t.expires_in * 1000 };
}
export class Account {
  constructor(
    readonly vault: Vault,
    private persist: (v: Vault) => void,
    private check = verify,
  ) {}
  get current() {
    return this.vault.active === undefined
      ? undefined
      : this.vault.profiles[this.vault.active];
  }
  get enabled() {
    return this.current?.tokens?.scope
      ?.split(" ")
      .includes("chatgpt.tokens.use.direct");
  }
  async login(
    index: number,
    open: (s: string) => Promise<void>,
    signal: AbortSignal,
    retryClient?: string,
  ): Promise<void> {
    const prior = this.vault.profiles[index];
    if (index !== -1 && !prior) throw Error("Unknown profile.");
    const state = random(),
      nonce = random(),
      verifier = random();
    signal.throwIfAborted();
    let consumed = false;
    const server = createServer({
      requestTimeout: 10000,
      headersTimeout: 8000,
      maxHeaderSize: 16384,
    });
    server.maxConnections = 8;
    try {
      await new Promise<void>((ok, no) => {
        server.once("error", no);
        server.listen(0, "127.0.0.1", ok);
      });
      const addr = server.address();
      if (!addr || typeof addr === "string")
        throw Error("Loopback listener unavailable.");
      const redirect_uri = "http://127.0.0.1:" + addr.port + "/auth/callback";
      const q = new URLSearchParams({
        client_id: retryClient || prior?.client || dynamic,
        ext_agent_host_id: this.vault.host,
        response_type: "code",
        redirect_uri,
        resource,
        state,
        nonce,
        scope:
          "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct",
        code_challenge_method: "S256",
        code_challenge: createHash("sha256")
          .update(verifier)
          .digest("base64url"),
      });
      if (!prior && !retryClient) q.set("agent_name_hint", "InterviewOS");
      if (prior?.tokens?.id_token)
        q.set("id_token_hint", prior.tokens.id_token);
      if (
        prior?.tokens &&
        !prior.tokens.scope?.split(" ").includes("chatgpt.tokens.use.direct")
      )
        q.set("prompt", "consent");
      const { client, code } = await new Promise<ReturnType<typeof callback>>(
        (resolve, reject) => {
          const stop = AbortSignal.any([signal, AbortSignal.timeout(180000)]);
          stop.addEventListener(
            "abort",
            () => reject(Error("Sign-in cancelled or timed out.")),
            { once: true },
          );
          server.on("request", (req, res) => {
            if (consumed || !req.url?.startsWith("/auth/callback?")) {
              res.writeHead(400).end();
              return;
            }
            const url = new URL("http://127.0.0.1" + req.url);
            if (
              req.method !== "GET" ||
              req.headers.host !== "127.0.0.1:" + addr.port ||
              url.pathname !== "/auth/callback" ||
              url.searchParams.get("state") !== state
            ) {
              res.writeHead(400).end();
              return;
            }
            consumed = true;
            server.close();
            res
              .writeHead(200, {
                "Content-Type": "text/plain",
                "Cache-Control": "no-store",
                Connection: "close",
                "Referrer-Policy": "no-referrer",
              })
              .end("Return to InterviewOS to check sign-in.");
            try {
              resolve(
                callback(url.searchParams, state, retryClient || prior?.client),
              );
            } catch (e) {
              reject(e);
            }
          });
          open(issuer + "/api/accounts/authorize?" + q).catch(() =>
            reject(Error("Cannot open the system browser.")),
          );
        },
      );
      signal.throwIfAborted();
      let t: Tokens;
      try {
        t = await exchange({
          grant_type: "authorization_code",
          client_id: client,
          code,
          code_verifier: verifier,
          redirect_uri,
        });
      } catch (e) {
        if (
          !retryClient &&
          e instanceof Error &&
          e.message.startsWith("Grant expired") &&
          !signal.aborted
        ) {
          server.close();
          server.closeAllConnections();
          return this.login(index, open, signal, client);
        }
        throw e;
      }
      if (!t.id_token) throw Error("Missing identity token.");
      const who = await this.check(t.id_token, client, nonce).catch(() => {
        throw Error(
          "Could not verify OpenAI identity. Check your connection and try again.",
        );
      });
      if (prior && prior.sub !== who.sub)
        throw Error("Different ChatGPT account returned.");
      signal.throwIfAborted();
      const i = this.vault.profiles.findIndex(
        (p) => p.client === client && p.sub === who.sub,
      );
      const profiles = this.vault.profiles.slice(),
        active = i < 0 ? profiles.length : i;
      profiles[active] = { client, ...who, tokens: t };
      const next = { ...this.vault, profiles, active };
      this.persist(next);
      Object.assign(this.vault, next);
    } finally {
      server.close();
      server.closeAllConnections();
    }
  }
  private refreshing?: Promise<string>;
  async access(force = false): Promise<string> {
    const p = this.current,
      t = p?.tokens;
    if (!p || !t || !this.enabled)
      throw Error("ChatGPT plan access disabled. Reconnect in Settings.");
    if (!force && t.expires > Date.now() + 60000) return t.access_token;
    if (this.refreshing) return this.refreshing;
    if (!t.refresh_token || (t.earliest_refresh_at || 0) * 1000 > Date.now())
      throw Error("Session expired or renewal unavailable. Reconnect.");
    const refresh_token = t.refresh_token;
    this.refreshing = (async () => {
      try {
        const fresh = await exchange({
          client_id: p.client,
          grant_type: "refresh_token",
          refresh_token,
        });
        if (p !== this.current || p.tokens !== t)
          throw Error("Session changed.");
        if (!fresh.refresh_token) throw Error("Grant expired. Reconnect.");
        p.tokens = {
          ...t,
          ...fresh,
          scope: fresh.scope ?? t.scope,
          earliest_refresh_at: fresh.earliest_refresh_at,
        };
        this.persist(this.vault);
        if (!this.enabled) throw Error("Plan permission removed. Reconnect.");
        return fresh.access_token;
      } catch (e) {
        if (e instanceof Error && e.message.startsWith("Grant expired")) {
          delete p.tokens;
          this.persist(this.vault);
        }
        throw e;
      }
    })();
    try {
      return await this.refreshing;
    } finally {
      this.refreshing = undefined;
    }
  }
  async request(path: "models" | "responses", init: RequestInit = {}) {
    for (const force of [false, true]) {
      const bearer = await this.access(force);
      const r = await fetch(resource + "/" + path, {
        ...init,
        redirect: "error",
        headers: {
          Authorization: "Bearer " + bearer,
          "Content-Type": "application/json",
        },
      });
      if (r.status !== 401) return r;
      await r.body?.cancel();
    }
    throw Error("Authorization failed. Reconnect in Settings.");
  }
  async models() {
    const r = await this.request("models", {
      signal: AbortSignal.timeout(20000),
    });
    if (r.status === 403)
      throw Error(
        "ChatGPT plan usage unavailable for this account, workspace or region.",
      );
    if (!r.ok)
      throw Error(
        "Model catalogue unavailable (" +
          r.status +
          "). Check plan eligibility and reconnect.",
      );
    return z
      .object({
        models: z.array(
          z.object({
            visibility: z.string().optional(),
            slug: z.string().min(1).max(200),
            display_name: z.string().max(200),
          }),
        ),
      })
      .parse(await r.json())
      .models.filter((m) => m.visibility === "list")
      .map(({ slug, display_name }) => ({ slug, display_name }));
  }
  async logout(forget = false) {
    const p = this.current;
    let ok = !p?.tokens?.refresh_token;
    if (p?.tokens?.refresh_token)
      for (let i = 0; i < 3; i++) {
        try {
          const { revocation_endpoint } = await discovery();
          const r = await fetch(revocation_endpoint, {
            method: "POST",
            signal: AbortSignal.timeout(8000),
            redirect: "error",
            body: new URLSearchParams({
              token: p.tokens.refresh_token,
              token_type_hint: "refresh_token",
              client_id: p.client,
            }),
          });
          ok = r.status === 200;
          if (r.status < 500) break;
        } catch {
          /* retry */
        }
        await delay(500 * 2 ** i);
      }
    if (p) delete p.tokens;
    if (forget && p) this.vault.profiles.splice(this.vault.active!, 1);
    delete this.vault.active;
    this.persist(this.vault);
    return ok
      ? ""
      : "Local sign-out complete. Remote revocation unconfirmed. Disconnect in ChatGPT Settings.";
  }
}
