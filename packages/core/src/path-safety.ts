import { existsSync, realpathSync } from "node:fs";
import { lstat, realpath } from "node:fs/promises";
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import ipaddr from "ipaddr.js";
import { isIP } from "node:net";
import { dirname, resolve, sep } from "node:path";

const ADDITIONAL_RESERVED_IPV4 = [ipaddr.IPv4.parseCIDR("198.18.0.0/15")];
const ADDITIONAL_RESERVED_IPV6 = [
  ipaddr.IPv6.parseCIDR("::/96"),
  ipaddr.IPv6.parseCIDR("100::/64"),
  ipaddr.IPv6.parseCIDR("64:ff9b:1::/48"),
  ipaddr.IPv6.parseCIDR("2001:2::/48"),
  ipaddr.IPv6.parseCIDR("2001:10::/28"),
  ipaddr.IPv6.parseCIDR("2001:20::/28"),
  ipaddr.IPv6.parseCIDR("3fff::/20"),
];

/**
 * Resolves `untrustedPath` inside `rootDir`, ensuring lexical containment
 * (`resolved === root || resolved.startsWith(root + sep)`) and rejecting null bytes.
 */
export function resolvePathInsideRoot(rootDir: string, untrustedPath: string): string {
  if (typeof untrustedPath !== "string" || untrustedPath.includes("\0")) {
    throw new Error("Invalid file path");
  }
  const root = resolve(rootDir);
  const candidate = resolve(root, untrustedPath || ".");
  if (candidate !== root && !candidate.startsWith(root + sep)) {
    throw new Error(`Path "${untrustedPath}" escapes workspace root`);
  }
  return candidate;
}

/**
 * Synchronous realpath confinement check (walks up to the nearest existing ancestor
 * when the target leaf does not yet exist). Rejects symlinks pointing outside `rootDir`.
 */
export function resolveRealPathInsideRootSync(
  rootDir: string,
  untrustedPath: string,
  options: { allowMissingLeaf?: boolean } = {},
): string {
  const candidate = resolvePathInsideRoot(rootDir, untrustedPath);
  const root = resolve(rootDir);
  const realRoot = existsSync(root) ? realpathSync(root) : root;

  if (existsSync(candidate)) {
    const realTarget = realpathSync(candidate);
    if (realTarget !== realRoot && !realTarget.startsWith(realRoot + sep)) {
      throw new Error(`Symlink "${untrustedPath}" escapes workspace root`);
    }
    return candidate;
  }

  if (!options.allowMissingLeaf) {
    throw new Error(`Path "${untrustedPath}" does not exist`);
  }

  // Walk up to nearest existing parent directory and confirm realpath stays inside realRoot
  let cur = dirname(candidate);
  while (!existsSync(cur)) {
    const parent = dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  if (existsSync(cur)) {
    const realAncestor = realpathSync(cur);
    if (realAncestor !== realRoot && !realAncestor.startsWith(realRoot + sep)) {
      throw new Error(`Ancestor symlink for "${untrustedPath}" escapes workspace root`);
    }
  }
  return candidate;
}

/**
 * Async realpath confinement check. Rejects symlink escapes both on existing paths
 * and on missing-leaf parent paths (e.g. symlinked directories before writing).
 */
export async function resolveRealPathInsideRoot(
  rootDir: string,
  untrustedPath: string,
  options: { allowMissingLeaf?: boolean } = {},
): Promise<string> {
  const candidate = resolvePathInsideRoot(rootDir, untrustedPath);
  const root = resolve(rootDir);
  const realRoot = await realpath(root).catch(() => root);

  const leafStat = await lstat(candidate).catch(() => null);
  if (leafStat) {
    const realTarget = await realpath(candidate);
    if (realTarget !== realRoot && !realTarget.startsWith(realRoot + sep)) {
      throw new Error(`Symlink "${untrustedPath}" escapes workspace root`);
    }
    return candidate;
  }

  if (!options.allowMissingLeaf) {
    throw new Error(`Path "${untrustedPath}" does not exist`);
  }

  let cur = dirname(candidate);
  while (cur && cur !== dirname(cur)) {
    const st = await lstat(cur).catch(() => null);
    if (st) {
      const realAncestor = await realpath(cur);
      if (realAncestor !== realRoot && !realAncestor.startsWith(realRoot + sep)) {
        throw new Error(`Ancestor symlink for "${untrustedPath}" escapes workspace root`);
      }
      return candidate;
    }
    cur = dirname(cur);
  }
  return candidate;
}

/** Reject non-global and special-use addresses, including alternate IPv6 spellings. */
export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, "").split("%")[0] ?? "";
  if (!isIP(ip)) return true;
  try {
    // process() normalizes IPv4-mapped IPv6 before classification. ipaddr.js does
    // not enumerate every IANA special-purpose range, so cover additional
    // non-global benchmark, transition, and documentation blocks explicitly.
    const parsed = ipaddr.process(ip);
    if (parsed.range() !== "unicast") return true;
    if (parsed.kind() === "ipv4") {
      const address = parsed as ipaddr.IPv4;
      return ADDITIONAL_RESERVED_IPV4.some((range) => address.match(range));
    }
    const address = parsed as ipaddr.IPv6;
    return ADDITIONAL_RESERVED_IPV6.some((range) => address.match(range));
  } catch {
    return true;
  }
}

export interface SafeFetchOptions {
  allowlistHosts?: Set<string>;
  allowlistSuffixes?: string[];
  accept?: string;
  userAgent?: string;
  maxBytes?: number;
  maxRedirects?: number;
  timeoutMs?: number;
  allowHttp?: boolean;
}

function matchesHostAllowlist(hostname: string, opts: SafeFetchOptions): boolean {
  const host = hostname.toLowerCase();
  if (opts.allowlistHosts?.has(host)) return true;
  if (opts.allowlistSuffixes?.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))) return true;
  return !opts.allowlistHosts && !opts.allowlistSuffixes;
}

/**
 * Validates scheme, credentials, port, host allowlist, literal IP, and DNS records
 * to block SSRF against localhost, metadata IPs, CGNAT, or private networks.
 */
function validateRemoteUrl(rawUrl: string, opts: SafeFetchOptions = {}): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Invalid remote URL format");
  }
  const allowedProtocols = opts.allowHttp ? new Set(["https:", "http:"]) : new Set(["https:"]);
  if (!allowedProtocols.has(parsed.protocol)) {
    throw new Error(`Unsupported URL scheme "${parsed.protocol}"`);
  }
  if (parsed.username || parsed.password) {
    throw new Error("URLs with embedded credentials are not allowed");
  }
  if (parsed.port && parsed.port !== "443" && !(opts.allowHttp && parsed.port === "80")) {
    throw new Error(`Non-standard port "${parsed.port}" is not permitted`);
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!hostname || hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".internal") || hostname.endsWith(".local")) {
    throw new Error(`Blocked local/internal host "${hostname}"`);
  }
  if (!matchesHostAllowlist(hostname, opts)) {
    throw new Error(`Host "${hostname}" is not in the approved remote host allowlist`);
  }

  if (isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error(`Blocked private or reserved IP address "${hostname}"`);
    }
    return parsed;
  }

  return parsed;
}

export async function assertSafeRemoteUrl(rawUrl: string, opts: SafeFetchOptions = {}): Promise<URL> {
  const parsed = validateRemoteUrl(rawUrl, opts);
  const hostname = parsed.hostname.replace(/^\[|\]$/g, "");
  if (!isIP(hostname)) {
    const records = await dns.promises.lookup(hostname, { all: true });
    if (!records.length || records.some((record) => isPrivateOrReservedIp(record.address))) {
      throw new Error(`Host "${hostname}" resolved to blocked private/reserved IP or no addresses`);
    }
  }
  return parsed;
}

async function resolveWithTimeout(hostname: string, timeoutMs: number): Promise<dns.LookupAddress[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      dns.promises.lookup(hostname, { all: true }),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Remote DNS lookup timed out")), timeoutMs); }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Direct HTTP(S) request pinned to a freshly validated DNS result on every hop.
 * TLS verification and the original hostname/SNI remain enabled. Environment proxy
 * variables are deliberately not used: a proxy would resolve the host separately.
 */
export async function safePublicFetchText(
  rawUrl: string,
  opts: SafeFetchOptions = {},
): Promise<{ ok: boolean; status: number; contentType: string; text: string; finalUrl: string }> {
  const maxRedirects = opts.maxRedirects ?? 4;
  const maxBytes = opts.maxBytes ?? 4 * 1024 * 1024;
  const timeoutMs = opts.timeoutMs ?? 15_000;
  const accept = opts.accept ?? "text/plain, text/markdown, application/json";
  const userAgent = opts.userAgent ?? "OpenCrew-Studio/0.1";
  let currentUrl = validateRemoteUrl(rawUrl, opts);

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const hostname = currentUrl.hostname.replace(/^\[|\]$/g, "");
    const addresses = isIP(hostname)
      ? [{ address: hostname, family: isIP(hostname) }]
      : await resolveWithTimeout(hostname, timeoutMs);
    if (!addresses.length || addresses.some(({ address }) => isPrivateOrReservedIp(address))) {
      throw new Error(`Host "${hostname}" resolved to blocked private/reserved IP or no addresses`);
    }
    const selected = addresses[0]!;
    const result = await new Promise<{ status: number; location?: string; contentType: string; text: string }>((resolveRequest, reject) => {
      const request = currentUrl.protocol === "https:" ? https.request : http.request;
      const req = request(currentUrl, {
        method: "GET",
        agent: false,
        family: selected.family,
        lookup: (_host, _options, callback) => callback(null, selected.address, selected.family),
        headers: { "User-Agent": userAgent, Accept: accept, "Accept-Encoding": "identity" },
      }, (res) => {
        const status = res.statusCode ?? 0;
        const location = res.headers.location;
        const contentType = res.headers["content-type"] ?? "";
        if (status >= 300 && status < 400 && location) {
          res.destroy();
          resolveRequest({ status, location, contentType, text: "" });
          return;
        }
        const declared = Number(res.headers["content-length"]);
        if (Number.isFinite(declared) && declared > maxBytes) {
          res.destroy();
          reject(new Error(`Remote response exceeded max size (${maxBytes} bytes)`));
          return;
        }
        const chunks: Buffer[] = [];
        let total = 0;
        res.on("data", (chunk: Buffer) => {
          total += chunk.length;
          if (total > maxBytes) {
            res.destroy(new Error(`Remote response exceeded max size (${maxBytes} bytes)`));
          } else chunks.push(chunk);
        });
        res.on("error", reject);
        res.on("aborted", () => reject(new Error("Remote response aborted")));
        res.on("end", () => resolveRequest({ status, location, contentType, text: Buffer.concat(chunks).toString("utf8") }));
      });
      const timer = setTimeout(() => req.destroy(new Error("Remote request timed out")), timeoutMs);
      req.on("close", () => clearTimeout(timer));
      req.on("error", reject);
      req.end();
    });
    if (result.status >= 300 && result.status < 400 && result.location) {
      if (hop >= maxRedirects) throw new Error(`Too many redirects (${maxRedirects}) from ${currentUrl.hostname}`);
      currentUrl = validateRemoteUrl(new URL(result.location, currentUrl).toString(), opts);
      continue;
    }
    return { ok: result.status >= 200 && result.status < 300, status: result.status, contentType: result.contentType, text: result.text, finalUrl: currentUrl.toString() };
  }
  throw new Error(`Exceeded redirect limit for ${rawUrl}`);
}

/**
 * Validates that a URL is safe to render in `<a href>` / open in browser (no `javascript:`, `vbscript:`, `data:text/html`, `file:`).
 */
export function isSafeHttpUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    try {
      const base = new URL("https://safe-public-url.invalid/");
      return new URL(trimmed, base).origin === base.origin;
    } catch {
      return false;
    }
  }
  try {
    const parsed = new URL(trimmed);
    return !parsed.username && !parsed.password &&
      (parsed.protocol === "https:" || parsed.protocol === "http:" || parsed.protocol === "mailto:");
  } catch {
    return false;
  }
}
