import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

function authConfiguration() {
  // Read the persisted account so worker reloads cannot resurrect an old password.
  return parseEnv(readFileSync(resolve(".env"), "utf8"));
}

function matchesPassword(supplied: string, username: string) {
  const configured = authConfiguration();
  const encoded = configured["APP_PASSWORD_HASH"];
  if (encoded) {
    const [salt, hash] = encoded.split(":");
    if (!salt || !hash || !/^[a-f0-9]{64}$/.test(hash)) return false;
    return timingSafeEqual(scryptSync(supplied, salt, 32), Buffer.from(hash, "hex"));
  }
  return timingSafeEqual(
    scryptSync(supplied, username, 32),
    scryptSync(configured["APP_PASSWORD"] ?? "", username, 32),
  );
}

function persistPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = `${salt}:${scryptSync(password, salt, 32).toString("hex")}`;
  const path = resolve(".env");
  const original = readFileSync(path, "utf8");
  const next = original.replace(/^APP_PASSWORD(?:_HASH)?=.*(?:\r?\n|$)/gm, "");
  const temporary = `${path}.${randomBytes(8).toString("hex")}.tmp`;
  writeFileSync(temporary, `${next.trimEnd()}\nAPP_PASSWORD_HASH=${hash}\n`, { mode: 0o600 });
  renameSync(temporary, path);
  process.env["APP_PASSWORD_HASH"] = hash;
  delete process.env["APP_PASSWORD"];
}

const sessions = new Map<string, { username: string; expires: number }>();
const attempts = new Map<string, { count: number; until: number }>();
const cookieName = "webkarma_session";
const reply = (body: unknown, status = 200, cookie?: string) =>
  Response.json(body, {
    status,
    headers: { "cache-control": "no-store", ...(cookie ? { "set-cookie": cookie } : {}) },
  });
const cookie = (token: string, age: number) =>
  `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${process.env["APP_COOKIE_SECURE"] === "true" ? "; Secure" : ""}`;
function token(request: Request) {
  return (
    request.headers
      .get("cookie")
      ?.split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith(`${cookieName}=`))
      ?.slice(cookieName.length + 1) ?? ""
  );
}
export function identity(request: Request) {
  const key = token(request),
    session = sessions.get(key);
  if (session && session.expires > Date.now())
    return { username: session.username, role: "admin" as const };
  sessions.delete(key);
  return null;
}
/** APP_ORIGIN accepts one origin or a comma/space separated list (local + public). */
function trustedOrigins(request: Request) {
  const configured = (
    process.env["APP_ORIGIN"] ??
    authConfiguration()["APP_ORIGIN"] ??
    ""
  ).trim();
  const origins = configured
    .split(/[,\s]+/)
    .filter(Boolean)
    .map((value) => {
      try {
        return new URL(value).origin;
      } catch {
        return "";
      }
    })
    .filter(Boolean);
  return origins.length ? origins : [new URL(request.url).origin];
}
export async function authorize(request: Request): Promise<Response | undefined> {
  const path = new URL(request.url).pathname;
  if (!path.startsWith("/api/") || path === "/api/health") return undefined;
  if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) {
    const origin = request.headers.get("origin");
    // A reverse proxy may use HTTP internally while the browser uses HTTPS.
    // Accept only explicitly configured origins; never trust forwarded input.
    if (origin && !trustedOrigins(request).includes(origin))
      return reply({ error: "Untrusted request origin." }, 403);
  }
  if (path === "/api/auth/login" && request.method === "POST") {
    const configured = authConfiguration();
    const username = configured["APP_USERNAME"],
      password = configured["APP_PASSWORD"];
    if (!username || (!password && !configured["APP_PASSWORD_HASH"]))
      return reply({ error: "Configure APP_USERNAME and APP_PASSWORD in .env." }, 503);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return reply({ error: "Invalid login request." }, 400);
    // One configured account: limit by account, never trust a spoofable forwarded IP.
    const limit = attempts.get(username);
    if (limit && limit.until > Date.now() && limit.count >= 10)
      return reply({ error: "Too many attempts. Try again in 15 minutes." }, 429);
    const supplied =
      typeof body.password === "string" && body.password.length <= 1024 ? body.password : "";
    const valid = matchesPassword(supplied, username);
    if (!valid || body.username !== username) {
      attempts.set(username, {
        count: limit && limit.until > Date.now() ? limit.count + 1 : 1,
        until: Date.now() + 900000,
      });
      return reply({ error: "Incorrect username or password." }, 401);
    }
    attempts.delete(username);
    for (const [key, session] of sessions) if (session.expires <= Date.now()) sessions.delete(key);
    sessions.delete(token(request));
    const key = randomBytes(32).toString("hex"),
      age = Number(process.env["APP_SESSION_SECONDS"] ?? 28800);
    sessions.set(key, { username, expires: Date.now() + age * 1000 });
    return reply({ user: { username, role: "admin" } }, 200, cookie(key, age));
  }
  if (path === "/api/auth/session") return reply({ user: identity(request) });
  if (path === "/api/auth/logout" && request.method === "POST") {
    sessions.delete(token(request));
    return reply({ ok: true }, 200, cookie("", 0));
  }
  if (!identity(request)) return reply({ error: "Sign in to access the database." }, 401);
  if (path === "/api/auth/password" && request.method === "POST") {
    const body = await request.json().catch(() => null);
    if (
      !body ||
      typeof body.currentPassword !== "string" ||
      body.currentPassword.length > 1024 ||
      typeof body.newPassword !== "string" ||
      body.newPassword.length < 5 ||
      body.newPassword.length > 1024
    )
      return reply(
        { error: "Supply your current password and a new password of 5–1024 characters." },
        400,
      );
    const username = identity(request)!.username;
    const limit = attempts.get(`change:${username}`);
    if (limit && limit.until > Date.now() && limit.count >= 10)
      return reply({ error: "Too many attempts. Try again in 15 minutes." }, 429);
    if (!matchesPassword(body.currentPassword, username)) {
      attempts.set(`change:${username}`, {
        count: limit && limit.until > Date.now() ? limit.count + 1 : 1,
        until: Date.now() + 900000,
      });
      return reply({ error: "Current password is incorrect." }, 400);
    }
    try {
      persistPassword(body.newPassword);
    } catch {
      return reply(
        { error: "Unable to save password to .env. The password was not changed." },
        500,
      );
    }
    attempts.delete(`change:${username}`);
    const current = token(request);
    for (const key of sessions.keys()) if (key !== current) sessions.delete(key);
    return reply({ ok: true });
  }
  return undefined;
}
