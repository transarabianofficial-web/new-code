import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { BrowserViewport } from "@opencrew/contracts";
import { isPrivateOrReservedIp } from "../path-safety";
import { redactText } from "../redact";

const DISALLOWED_CHROMIUM_FLAGS = new Set([
  "--disable-web-security",
  "--allow-running-insecure-content",
  "--disable-site-isolation-trials",
]);

const SENSITIVE_QUERY_KEYS = new Set([
  "token",
  "access_token",
  "refresh_token",
  "id_token",
  "api_key",
  "apikey",
  "key",
  "secret",
  "client_secret",
  "password",
  "passwd",
  "auth",
  "authorization",
  "code",
  "session",
  "session_id",
  "sig",
  "signature",
  "x-amz-credential",
  "x-amz-signature",
  "x-amz-security-token",
  "private_key",
]);

const CLOUD_METADATA_HOSTS = new Set([
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
  "metadata.azure.com",
  "metadata.packet.net",
]);

const CLOUD_METADATA_IPS = new Set([
  "169.254.169.254",
  "169.254.170.2",
  "100.100.100.200",
  "fd00:ec2::254",
]);

const protectedOrigins = new Set<string>();
const dnsCache = new Map<string, { ips: string[]; expiresAt: number }>();

export function registerProtectedBrowserOrigin(origin: string): void {
  try {
    protectedOrigins.add(new URL(origin).origin.toLowerCase());
  } catch {
    // ignore malformed origin
  }
}

export function unregisterProtectedBrowserOrigin(origin: string): void {
  try {
    protectedOrigins.delete(new URL(origin).origin.toLowerCase());
  } catch {
    // ignore
  }
}

export function getProtectedBrowserOrigins(): string[] {
  const out = new Set(protectedOrigins);
  const envUrl = process.env.OPENCREW_BROWSER_URL?.trim();
  if (envUrl) {
    try {
      const parsed = new URL(envUrl);
      out.add(parsed.origin.toLowerCase());
      if (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost" || parsed.hostname === "[::1]" || parsed.hostname === "0.0.0.0") {
        const portSuffix = parsed.port ? `:${parsed.port}` : "";
        out.add(`${parsed.protocol}//127.0.0.1${portSuffix}`);
        out.add(`${parsed.protocol}//localhost${portSuffix}`);
        out.add(`${parsed.protocol}//[::1]${portSuffix}`);
        out.add(`${parsed.protocol}//0.0.0.0${portSuffix}`);
      }
    } catch {
      // ignore invalid env URL
    }
  }
  return [...out];
}

function normalizePort(parsed: URL): string {
  if (parsed.port) return parsed.port;
  return parsed.protocol === "https:" || parsed.protocol === "wss:" ? "443" : "80";
}

function isAnyLocalInterfaceHost(rawHost: string): boolean {
  const host = rawHost.trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  return host === "0.0.0.0" || host === "::" || isLoopbackHost(host);
}

export function isProtectedBrowserOrigin(rawUrl: string): boolean {
  let target: URL;
  try {
    target = new URL(rawUrl);
  } catch {
    return false;
  }
  const targetOrigin = target.origin.toLowerCase();
  const targetPort = normalizePort(target);
  const targetIsLocal = isAnyLocalInterfaceHost(target.hostname);

  for (const rawProt of getProtectedBrowserOrigins()) {
    if (rawProt === targetOrigin) return true;
    if (!targetIsLocal) continue;
    try {
      const prot = new URL(rawProt);
      if (isAnyLocalInterfaceHost(prot.hostname) && normalizePort(prot) === targetPort) {
        return true;
      }
    } catch {
      // ignore
    }
  }
  return false;
}

/**
 * Strips security-weakening flags (such as --disable-web-security,
 * --allow-running-insecure-content, and site-isolation disabling flags)
 * before launching Chromium for virtual browser tabs.
 */
export function buildSafeChromiumArgs(baseArgs: string[], profileDir: string): string[] {
  const disabledFeatures = new Set(["Translate", "MediaRouter", "OptimizationHints"]);
  const sanitized = baseArgs
    .filter((arg) => !arg.startsWith("--headless") && !DISALLOWED_CHROMIUM_FLAGS.has(arg))
    .filter((arg) => {
      if (!arg.startsWith("--disable-features=")) return true;
      for (const feat of arg.slice("--disable-features=".length).split(",")) {
        const trimmed = feat.trim();
        if (trimmed && trimmed !== "IsolateOrigins" && trimmed !== "site-per-process") {
          disabledFeatures.add(trimmed);
        }
      }
      return false;
    });

  return [
    ...sanitized,
    "--remote-debugging-port=0",
    "--remote-debugging-address=127.0.0.1",
    `--user-data-dir=${profileDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-default-apps",
    "--disable-extensions",
    "--disable-file-system",
    "--disable-notifications",
    "--deny-permission-prompts",
    `--disable-features=${[...disabledFeatures].join(",")}`,
    "--disable-sync",
    "--metrics-recording-only",
    "--no-pings",
    "--password-store=basic",
    "--use-mock-keychain",
    "--hide-scrollbars",
    "--mute-audio",
    "--window-size=1280,800",
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "about:blank",
  ];
}

export function isLoopbackHost(rawHost: string): boolean {
  const host = rawHost.trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host) return false;
  if (host === "localhost" || host.endsWith(".localhost") || host === "::1" || host === "0:0:0:0:0:0:0:1") {
    return true;
  }
  if (isIP(host) === 4) {
    return host.startsWith("127.");
  }
  if (host.startsWith("::ffff:")) {
    const mapped = host.slice("::ffff:".length);
    if (mapped.startsWith("127.")) return true;
    const hexParts = mapped.split(":").filter(Boolean);
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0]!, 16);
      if (Number.isFinite(hi) && ((hi >> 8) & 0xff) === 127) return true;
    }
    return mapped === "7f00:1";
  }
  return false;
}

function isCloudMetadataHostOrIp(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (CLOUD_METADATA_HOSTS.has(host) || CLOUD_METADATA_IPS.has(host)) return true;
  if (host.startsWith("169.254.") || host.startsWith("fe80:") || host === "0.0.0.0" || host === "::") return true;
  return false;
}

function allowPrivateNetwork(): boolean {
  return process.env.OPENCREW_BROWSER_ALLOW_PRIVATE === "1";
}

function validateUrlSyncInternal(
  rawUrl: string,
  options: { agentId?: string; allowPrivate?: boolean; allowedProtocols?: Set<string> } = {},
): URL | null {
  if (/[\x00-\x1f\x7f]/.test(rawUrl)) {
    throw new Error("Browser URL contains invalid control characters");
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed === "about:blank") return null;
  if (/^data:text\/(?:html|plain)|^data:image\/(?:png|jpeg|webp|gif)/i.test(trimmed)) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Invalid browser URL");
  }
  const allowedProtocols = options.allowedProtocols ?? new Set(["http:", "https:"]);
  if (!allowedProtocols.has(parsed.protocol)) {
    throw new Error(`Blocked unsafe URL scheme "${parsed.protocol}" in browser navigation`);
  }
  if (parsed.username || parsed.password) {
    throw new Error("URLs with embedded credentials are not allowed in browser navigation");
  }
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!hostname) {
    throw new Error("Browser URL is missing a hostname");
  }
  if (isCloudMetadataHostOrIp(hostname)) {
    throw new Error(`Blocked restricted metadata/link-local host "${hostname}"`);
  }
  if (options.agentId && isProtectedBrowserOrigin(parsed.origin)) {
    throw new Error("Agent browser tabs cannot navigate to the OpenCrew control plane");
  }
  const allowPriv = options.allowPrivate ?? allowPrivateNetwork();
  if (!isLoopbackHost(hostname) && !allowPriv) {
    if (hostname.endsWith(".local") || hostname.endsWith(".internal")) {
      throw new Error(`Blocked internal hostname "${hostname}"`);
    }
    if (isIP(hostname) !== 0 && isPrivateOrReservedIp(hostname)) {
      throw new Error(`Blocked private or reserved IP address "${hostname}"`);
    }
  }
  return parsed;
}

/**
 * Synchronous navigation guard used by Electron handlers and URL normalizers.
 */
export function assertBrowserNavigationUrl(
  rawUrl: string,
  options: { agentId?: string; allowPrivate?: boolean } = {},
): void {
  validateUrlSyncInternal(rawUrl, options);
}

async function resolveHostnameIps(hostname: string): Promise<string[]> {
  const nowMs = Date.now();
  const cached = dnsCache.get(hostname);
  if (cached && cached.expiresAt > nowMs) return cached.ips;
  const records = await lookup(hostname, { all: true }).catch(() => null);
  const ips = records?.map((r) => r.address) ?? [];
  dnsCache.set(hostname, { ips, expiresAt: nowMs + 5_000 });
  if (dnsCache.size > 512) {
    const oldest = dnsCache.keys().next().value;
    if (oldest) dnsCache.delete(oldest);
  }
  return ips;
}

/**
 * Async navigation guard adding DNS resolution checks to prevent DNS rebinding
 * to cloud metadata, loopback, or private networks.
 */
export async function assertBrowserNavigationUrlAsync(
  rawUrl: string,
  options: { agentId?: string; allowPrivate?: boolean } = {},
): Promise<void> {
  const parsed = validateUrlSyncInternal(rawUrl, options);
  if (!parsed) return;
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const allowPriv = options.allowPrivate ?? allowPrivateNetwork();
  if (isIP(hostname) === 0 && !isLoopbackHost(hostname)) {
    const ips = await resolveHostnameIps(hostname);
    for (const ip of ips) {
      if (isCloudMetadataHostOrIp(ip)) {
        throw new Error(`Blocked DNS resolution of "${hostname}" to metadata/link-local IP (${ip})`);
      }
      if (!allowPriv && isPrivateOrReservedIp(ip)) {
        throw new Error(`Blocked DNS resolution of "${hostname}" to private/reserved IP (${ip})`);
      }
    }
  }
}

export interface BrowserSubrequestCheckInput {
  requestUrl: string;
  agentId?: string;
  tabUrl?: string;
  explicitNavigateUrl?: string;
  initiatorOrigin?: string;
  redirectedFromUrl?: string;
  resourceType?: string;
  allowPrivate?: boolean;
}

function originIsLoopbackHttp(raw: string | undefined): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return (u.protocol === "http:" || u.protocol === "https:") && isLoopbackHost(u.hostname);
  } catch {
    return false;
  }
}

/**
 * Evaluates CDP Fetch.requestPaused requests inside a virtual browser tab.
 * Blocks SSRF against cloud metadata/private LAN, cross-origin public->loopback requests,
 * redirects into private/loopback targets, DNS rebinding, and OpenCrew control-plane access.
 */
export async function shouldBlockBrowserSubrequest(input: BrowserSubrequestCheckInput): Promise<string | null> {
  if (/[\x00-\x1f\x7f]/.test(input.requestUrl)) {
    return "Blocked request URL with control characters";
  }
  const trimmed = input.requestUrl.trim();
  if (!trimmed || trimmed === "about:blank") return null;
  if (/^data:text\/(?:html|plain)|^data:image\/(?:png|jpeg|webp|gif)/i.test(trimmed)) {
    return null;
  }
  if (/^blob:https?:\/\//i.test(trimmed)) {
    const inner = trimmed.slice(5);
    if (input.agentId && isProtectedBrowserOrigin(inner)) {
      return "Agent tabs cannot access protected blob origins";
    }
    return null;
  }
  if (/^data:|^blob:|^file:|^javascript:|^vbscript:|^chrome:|^chrome-extension:|^devtools:|^view-source:|^ftp:/i.test(trimmed)) {
    return `Blocked unsafe subrequest URL scheme`;
  }

  let parsed: URL;
  try {
    parsed = validateUrlSyncInternal(trimmed, {
      agentId: input.agentId,
      allowPrivate: input.allowPrivate,
      allowedProtocols: new Set(["http:", "https:", "ws:", "wss:"]),
    })!;
    if (!parsed) return null;
  } catch (err) {
    return err instanceof Error ? err.message : "Blocked unsafe URL";
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const targetIsProtected = isProtectedBrowserOrigin(parsed.origin);

  // Never allow untrusted pages (or agent tabs) to contact OpenCrew's own HTTP/WS endpoints.
  if (targetIsProtected) {
    if (input.agentId) {
      return "Agent tabs cannot access the OpenCrew control plane";
    }
    const initiatorProtected = input.initiatorOrigin ? isProtectedBrowserOrigin(input.initiatorOrigin) : false;
    const tabProtected = input.tabUrl ? isProtectedBrowserOrigin(input.tabUrl) : false;
    const explicitProtected = input.explicitNavigateUrl ? isProtectedBrowserOrigin(input.explicitNavigateUrl) : false;
    if (!initiatorProtected && !tabProtected && !explicitProtected) {
      return "Cross-origin access to the OpenCrew control plane is blocked";
    }
  }

  // Block public/untrusted origins from probing or redirecting to localhost/loopback.
  if (isLoopbackHost(hostname)) {
    if (input.redirectedFromUrl && !originIsLoopbackHttp(input.redirectedFromUrl)) {
      return "Blocked redirect from remote origin to loopback";
    }
    if (input.initiatorOrigin && !originIsLoopbackHttp(input.initiatorOrigin)) {
      return "Blocked cross-origin request from untrusted origin to loopback";
    }
    const isDocument = input.resourceType === "Document";
    if (!isDocument) {
      if (!originIsLoopbackHttp(input.tabUrl)) {
        return "Blocked subresource request from non-loopback page to loopback";
      }
    } else {
      const explicitSameOrigin = (() => {
        if (!input.explicitNavigateUrl) return false;
        try {
          return new URL(input.explicitNavigateUrl).origin === parsed.origin;
        } catch {
          return false;
        }
      })();
      if (!explicitSameOrigin && input.tabUrl && !originIsLoopbackHttp(input.tabUrl)) {
        return "Blocked page-initiated navigation from remote origin to loopback";
      }
    }
    return null;
  }

  const allowPriv = input.allowPrivate ?? allowPrivateNetwork();
  if (isIP(hostname) === 0) {
    const ips = await resolveHostnameIps(hostname);
    for (const ip of ips) {
      if (isCloudMetadataHostOrIp(ip)) {
        return `Blocked DNS resolution to metadata/link-local IP (${ip})`;
      }
      if (!allowPriv && isPrivateOrReservedIp(ip)) {
        return `Blocked DNS resolution to private/reserved IP (${ip})`;
      }
    }
  }

  return null;
}

/**
 * Redacts credentials, sensitive query parameters, and secret tokens from recorded network URLs.
 */
export function sanitizeNetworkUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.username) parsed.username = "***";
    if (parsed.password) parsed.password = "***";
    for (const [k] of [...parsed.searchParams.entries()]) {
      if (SENSITIVE_QUERY_KEYS.has(k.toLowerCase())) {
        parsed.searchParams.set(k, "[redacted]");
      }
    }
    return redactText(parsed.toString()).slice(0, 4_000);
  } catch {
    return redactText(trimmed).slice(0, 4_000);
  }
}

export function sanitizeConsoleText(rawText: string): string {
  return redactText(rawText).slice(0, 4_000);
}

export function validateBrowserExpression(expression: string): string {
  if (typeof expression !== "string" || !expression.trim()) {
    throw new Error("JavaScript expression is required");
  }
  if (expression.length > 32_768) {
    throw new Error("JavaScript expression exceeds 32 KB limit");
  }
  return expression;
}

export function validateSelector(selector: string): string {
  if (typeof selector !== "string" || !selector.trim()) {
    throw new Error("CSS selector is required");
  }
  if (selector.length > 2_048) {
    throw new Error("CSS selector exceeds 2048 character limit");
  }
  return selector;
}

export function clampViewport(viewport?: Partial<BrowserViewport>): BrowserViewport {
  const widthRaw = Number(viewport?.width ?? 1280);
  const heightRaw = Number(viewport?.height ?? 800);
  const scaleRaw = Number(viewport?.deviceScaleFactor ?? 1);
  const width = Number.isFinite(widthRaw) ? Math.max(100, Math.min(3840, Math.round(widthRaw))) : 1280;
  const height = Number.isFinite(heightRaw) ? Math.max(100, Math.min(2160, Math.round(heightRaw))) : 800;
  const deviceScaleFactor = Number.isFinite(scaleRaw) ? Math.max(0.5, Math.min(3, scaleRaw)) : 1;
  return {
    width,
    height,
    deviceScaleFactor,
    mobile: Boolean(viewport?.mobile),
  };
}

/**
 * Ensures the browser MCP bridge only sends OPENCREW_BROWSER_TOKEN to a local loopback URL.
 */
export function assertLoopbackControlPlaneUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Invalid OPENCREW_BROWSER_URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("OPENCREW_BROWSER_URL must use http or https");
  }
  if (parsed.username || parsed.password) {
    throw new Error("OPENCREW_BROWSER_URL must not contain credentials");
  }
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!isLoopbackHost(hostname)) {
    throw new Error(`OPENCREW_BROWSER_URL must point to loopback (got "${hostname}")`);
  }
  return parsed.toString().replace(/\/$/, "");
}

const ZERO_WIDTH_AND_BIDI_RE = /[\u200B-\u200D\u202A-\u202E\u2060\uFEFF]/g;

export function stripInvisiblePromptSmuggling(text: string): string {
  return text.replace(ZERO_WIDTH_AND_BIDI_RE, "");
}

export function isSafeBrowserImageDataUrl(dataUrl: string | undefined): boolean {
  if (typeof dataUrl !== "string") return false;
  return /^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(dataUrl);
}
