import { createHmac, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import { join } from "node:path";
import type {
  Agent,
  EnterpriseRole,
  SbomReport,
  SecretLeaseRecord,
  SecurityConfig,
} from "@opencrew/contracts";
import { runLicenseAudit } from "./license-audit";
import { id, now } from "./util";

export type SecurityPermission =
  | "agents:read"
  | "agents:write"
  | "skills:install"
  | "mcp:manage"
  | "secrets:lease"
  | "approvals:resolve"
  | "audit:read"
  | "audit:export"
  | "security:admin"
  | "killswitch:toggle";

const ROLE_PERMISSIONS: Record<EnterpriseRole, Set<SecurityPermission>> = {
  admin: new Set([
    "agents:read",
    "agents:write",
    "skills:install",
    "mcp:manage",
    "secrets:lease",
    "approvals:resolve",
    "audit:read",
    "audit:export",
    "security:admin",
    "killswitch:toggle",
  ]),
  operator: new Set([
    "agents:read",
    "agents:write",
    "skills:install",
    "mcp:manage",
    "secrets:lease",
    "approvals:resolve",
    "audit:read",
    "audit:export",
    "killswitch:toggle",
  ]),
  developer: new Set(["agents:read", "agents:write", "skills:install", "secrets:lease", "audit:read"]),
  auditor: new Set(["agents:read", "audit:read", "audit:export"]),
  viewer: new Set(["agents:read"]),
};

export function roleHasPermission(role: EnterpriseRole, permission: SecurityPermission): boolean {
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

function b64urlEncode(buf: Buffer | string): string {
  const b = typeof buf === "string" ? Buffer.from(buf, "utf8") : buf;
  return b.toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function b64urlDecode(str: string): Buffer {
  const pad = str.length % 4 === 0 ? "" : "=".repeat(4 - (str.length % 4));
  return Buffer.from(str.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64");
}

/** Signs a compact HS256 enterprise token for local/OIDC session simulation & RBAC enforcement. */
export function signEnterpriseToken(
  payload: { sub: string; role: EnterpriseRole; iss?: string; aud?: string; exp?: number; agentId?: string },
  signingSecret: string,
): string {
  const header = b64urlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const fullPayload = {
    sub: payload.sub,
    role: payload.role,
    iss: payload.iss ?? "https://opencrew.local/oidc",
    aud: payload.aud ?? "opencrew-api",
    iat: Math.floor(Date.now() / 1000),
    exp: payload.exp ?? Math.floor(Date.now() / 1000) + 3600,
    ...(payload.agentId ? { agentId: payload.agentId } : {}),
  };
  const body = b64urlEncode(JSON.stringify(fullPayload));
  const sig = createHmac("sha256", signingSecret).update(`${header}.${body}`).digest();
  return `${header}.${body}.${b64urlEncode(sig)}`;
}

export function verifyEnterpriseToken(
  token: string,
  config: SecurityConfig["enterpriseAuth"],
  signingSecret: string,
): { valid: boolean; subject?: string; role: EnterpriseRole; agentId?: string; reason?: string } {
  const fail = (reason: string) => ({ valid: false as const, role: config.defaultRole, reason });
  const clean = token.replace(/^Bearer\s+/i, "").trim();
  if (!signingSecret || clean.length > 16_384) return fail("Invalid token or signing key");
  const parts = clean.split(".");
  if (parts.length !== 3 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) return fail("Malformed JWT bearer token");
  const [headerB64, payloadB64, sigB64] = parts as [string, string, string];
  let header: unknown;
  let payload: Record<string, unknown>;
  try {
    if (parts.some(part => b64urlEncode(b64urlDecode(part)) !== part)) return fail("Non-canonical JWT encoding");
    header = JSON.parse(b64urlDecode(headerB64).toString("utf8"));
    const decoded: unknown = JSON.parse(b64urlDecode(payloadB64).toString("utf8"));
    if (!header || typeof header !== "object" || Array.isArray(header) || (header as Record<string, unknown>).alg !== "HS256" ||
        !decoded || typeof decoded !== "object" || Array.isArray(decoded)) return fail("Unsupported JWT algorithm or payload");
    payload = decoded as Record<string, unknown>;
  } catch {
    return fail("Invalid JWT encoding");
  }
  const expectedSig = createHmac("sha256", signingSecret).update(`${headerB64}.${payloadB64}`).digest();
  const providedSig = b64urlDecode(sigB64);
  if (expectedSig.length !== providedSig.length || !timingSafeEqual(expectedSig, providedSig)) return fail("Invalid JWT cryptographic signature");

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp) || payload.exp <= nowSec) return fail("Enterprise session token missing a valid expiry or expired");
  if (payload.nbf !== undefined && (typeof payload.nbf !== "number" || !Number.isFinite(payload.nbf) || payload.nbf > nowSec)) return fail("Invalid or future token not-before (nbf)");
  if (config.oidcIssuerUrl && payload.iss !== config.oidcIssuerUrl) return fail("Issuer missing or mismatched");
  if (config.oidcAudience && !(payload.aud === config.oidcAudience || (Array.isArray(payload.aud) && payload.aud.every(value => typeof value === "string") && payload.aud.includes(config.oidcAudience)))) return fail("Audience missing or mismatched");
  if (typeof payload.sub !== "string" || !payload.sub.trim()) return fail("Token subject missing");
  const subject = payload.sub;
  let agentId: string | undefined;
  if (payload.agentId !== undefined) {
    if (typeof payload.agentId !== "string" || !payload.agentId.trim() || payload.agentId.length > 256) return fail("Invalid agent-scoped token claim");
    agentId = payload.agentId.trim();
  }
  const mappedRole = Object.hasOwn(config.userRoles, subject) ? config.userRoles[subject] : undefined;
  const claimRole = typeof payload.role === "string" && Object.hasOwn(ROLE_PERMISSIONS, payload.role)
    ? (payload.role as EnterpriseRole)
    : undefined;
  return {
    valid: true,
    subject,
    role: agentId ? "developer" : mappedRole ?? claimRole ?? config.defaultRole,
    ...(agentId ? { agentId } : {}),
  };
}

/** Match socket addresses to real CIDR ranges. Invalid or empty input fails closed. */
export function isIpAllowedByCidrs(rawIp: string, cidrs: string[]): boolean {
  const ip = rawIp.trim();
  if (!isIP(ip) || !Array.isArray(cidrs) || cidrs.length === 0) return false;
  const address = ipaddr.parse(ip);
  for (const rawCidr of cidrs) {
    if (typeof rawCidr !== "string") continue;
    const parts = rawCidr.trim().split("/");
    if (parts.length > 2 || !parts[0] || !isIP(parts[0])) continue;
    const maxBits = isIP(parts[0]) === 4 ? 32 : 128;
    if (parts.length === 2 && (!/^(0|[1-9]\d*)$/.test(parts[1]!) || Number(parts[1]) > maxBits)) continue;
    const bits = parts.length === 2 ? Number(parts[1]) : maxBits;
    try {
      const network = ipaddr.parse(parts[0]);
      if (address.kind() === network.kind()) {
        if (address.match(network, bits)) return true;
      } else if (address.kind() === "ipv6" && network.kind() === "ipv4") {
        const v6 = address as ipaddr.IPv6;
        if (v6.isIPv4MappedAddress() && v6.toIPv4Address().match(network as ipaddr.IPv4, bits)) return true;
      }
    } catch { /* invalid ranges never grant access */ }
  }
  return false;
}

/**
 * Human-approved Opaque Secret Lease Broker (GrokBot-Bitwarden / Infisical / OpenBao style):
 * NEVER exposes raw vault values into agent prompts or tool outputs; issues short-lived opaque handles.
 */
export function buildSecretLease(input: {
  agent: Agent;
  scope: string;
  targetHost: string;
  label: string;
  ttlSeconds?: number;
  approvalId?: string;
  requireHumanApproval?: boolean;
}): SecretLeaseRecord {
  const ttl = Math.max(60, Math.min(86_400, Math.round(input.ttlSeconds ?? 900)));
  const createdMs = Date.now();
  return {
    id: id("lease"),
    agentId: input.agent.id,
    agentName: input.agent.name,
    scope: input.scope.trim(),
    targetHost: input.targetHost.trim().toLowerCase(),
    label: input.label.trim(),
    status: input.requireHumanApproval ? "pending-approval" : "active",
    approvalId: input.approvalId,
    createdAt: new Date(createdMs).toISOString(),
    expiresAt: new Date(createdMs + ttl * 1000).toISOString(),
  };
}

/**
 * Generates a CycloneDX-1.5-lite SBOM & Supply-Chain Integrity Report from package-lock.json + license audit.
 */
export function generateSbomReport(rootDir: string): SbomReport {
  const lockFile = join(rootDir, "package-lock.json");
  const licenseReport = runLicenseAudit(rootDir);
  const warnings: string[] = [];
  const components: SbomReport["components"] = [];
  let vulnerableHooksCount = 0;
  let unpinnedDepsCount = 0;

  if (existsSync(lockFile)) {
    try {
      const parsed = JSON.parse(readFileSync(lockFile, "utf8")) as {
        packages?: Record<string, { version?: string; license?: string; integrity?: string; hasInstallScript?: boolean; resolved?: string }>;
      };
      for (const [pkgPath, meta] of Object.entries(parsed.packages ?? {})) {
        if (!pkgPath) continue;
        const name = pkgPath.replace(/^node_modules\//, "");
        if (meta.hasInstallScript) {
          vulnerableHooksCount += 1;
          warnings.push(`Install lifecycle script declared on ${name}@${meta.version ?? "unknown"}`);
        }
        if (meta.resolved && !meta.integrity) {
          unpinnedDepsCount += 1;
          warnings.push(`Missing SHA integrity digest for ${name}`);
        }
        if (components.length < 250) {
          components.push({
            name,
            version: meta.version ?? "0.0.0",
            license: meta.license,
            integrity: meta.integrity,
          });
        }
      }
    } catch {
      warnings.push("Failed to parse package-lock.json");
    }
  }

  return {
    format: "CycloneDX-1.5-lite",
    generatedAt: now(),
    totalComponents: Math.max(components.length, licenseReport.totalPackages),
    vulnerableHooksCount,
    unpinnedDepsCount,
    commercialSafe: licenseReport.passed,
    warnings: warnings.slice(0, 30),
    components,
  };
}
