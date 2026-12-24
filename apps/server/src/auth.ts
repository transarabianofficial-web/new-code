import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";

export const AUTH_SESSION_COOKIE = "opencrew_session";
export const AUTH_SESSION_TTL_SECONDS = 12 * 60 * 60;
export const AUTH_TOKEN_MIN_BYTES = 32;

const LOOPBACK_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1"]);

export function isLoopbackBindHost(host: string): boolean {
  const normalized = host.trim().toLowerCase().replace(/^\[|\]$/g, "").split("%", 1)[0] ?? "";
  return normalized === "localhost" || normalized === "::1" || /^127(?:\.\d{1,3}){3}$/.test(normalized);
}

/**
 * Parse an explicit hostname allowlist for externally bound servers. Wildcards,
 * URL paths, userinfo, and empty hostnames are intentionally rejected.
 */
export function parseAllowedHostnames(value: string | undefined): Set<string> {
  const hosts = new Set<string>();
  for (const item of (value ?? "").split(",")) {
    const entry = item.trim();
    if (!entry) continue;
    if (/[*/?#@\\]/.test(entry)) throw new Error(`Invalid OPENCREW_ALLOWED_HOSTS entry: ${entry}`);
    let parsed: URL;
    try {
      parsed = new URL(`http://${entry}`);
    } catch {
      throw new Error(`Invalid OPENCREW_ALLOWED_HOSTS entry: ${entry}`);
    }
    if (parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash || !parsed.hostname) {
      throw new Error(`Invalid OPENCREW_ALLOWED_HOSTS entry: ${entry}`);
    }
    hosts.add(parsed.hostname.toLowerCase().replace(/^\[|\]$/g, ""));
  }
  return hosts;
}

export function tokenMatches(candidate: string, expected: string): boolean {
  const a = Buffer.from(candidate, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function issueAuthSession(secret: string, now = Date.now()): string {
  const expiresAt = Math.floor(now / 1000) + AUTH_SESSION_TTL_SECONDS;
  const payload = `${expiresAt}.${randomBytes(16).toString("base64url")}`;
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function isValidAuthSession(cookieValue: string | undefined, secret: string, now = Date.now()): boolean {
  if (!cookieValue) return false;
  const parts = cookieValue.split(".");
  if (parts.length !== 3) return false;
  const [expiresText, nonce, suppliedSignature] = parts as [string, string, string];
  if (!/^\d{10}$/.test(expiresText) || !/^[A-Za-z0-9_-]{22}$/.test(nonce) || !/^[A-Za-z0-9_-]{43}$/.test(suppliedSignature)) {
    return false;
  }
  const expiresAt = Number(expiresText);
  const nowSeconds = Math.floor(now / 1000);
  if (expiresAt <= nowSeconds || expiresAt > nowSeconds + AUTH_SESSION_TTL_SECONDS + 5) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${expiresText}.${nonce}`).digest("base64url"));
  const supplied = Buffer.from(suppliedSignature);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function cookieValue(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const item of cookieHeader.split(";")) {
    const separator = item.indexOf("=");
    if (separator < 0 || item.slice(0, separator).trim() !== name) continue;
    return item.slice(separator + 1).trim();
  }
  return undefined;
}

export function isAuthenticatedRequest(req: IncomingMessage, secret: string | undefined, now = Date.now()): boolean {
  if (!secret) return true;
  const session = cookieValue(req.headers.cookie, AUTH_SESSION_COOKIE);
  if (isValidAuthSession(session, secret, now)) return true;
  const authorization = req.headers.authorization;
  const bearer = authorization?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
  return Boolean(bearer && tokenMatches(bearer, secret));
}

export function isSecureTransport(req: IncomingMessage, trustProxy: boolean): boolean {
  if ((req.socket as typeof req.socket & { encrypted?: boolean }).encrypted) return true;
  if (!trustProxy) return false;
  const forwarded = req.headers["x-forwarded-proto"];
  const first = Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(",", 1)[0];
  return first?.trim().toLowerCase() === "https";
}

export function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return LOOPBACK_HOSTNAMES.has(normalized) || /^127(?:\.\d{1,3}){3}$/.test(normalized);
}

export function authCookie(session: string, secure: boolean): string {
  const embeddingAttributes = secure ? "; SameSite=None; Secure; Partitioned" : "; SameSite=Strict";
  return `${AUTH_SESSION_COOKIE}=${session}; Path=/; HttpOnly; Max-Age=${AUTH_SESSION_TTL_SECONDS}${embeddingAttributes}`;
}

export function clearAuthCookie(secure: boolean): string {
  const embeddingAttributes = secure ? "; SameSite=None; Secure; Partitioned" : "; SameSite=Strict";
  return `${AUTH_SESSION_COOKIE}=; Path=/; HttpOnly; Max-Age=0${embeddingAttributes}`;
}
