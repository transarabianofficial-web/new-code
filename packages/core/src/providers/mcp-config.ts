import { chmod, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import type { McpServer } from "@opencrew/contracts";
import { dataPaths } from "../paths";

export const LOCAL_AGENT_CONTROL_MCP_IDS: ReadonlySet<string> = new Set([
  "mcp_browser",
  "mcp_local_office",
  "mcp_vm",
  "mcp_openjev",
  "mcp_craft_rea",
  "mcp_sofa_knowledge",
  "mcp_vector_studio",
  "mcp_security_guard",
  "mcp_desktop_control",
]);

export function providerConfigProfileName(profile: string): string {
  const raw = profile || "default";
  const safe = raw.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "").slice(0, 48) || "profile";
  const digest = createHash("sha256").update(raw).digest("hex").slice(0, 24);
  return `${safe}-${digest}`;
}

export interface AttachedMcp {
  id: string;
  name: string;
  transport: McpServer["transport"];
  command?: string;
  args: string[];
  url?: string;
  headers?: Record<string, string>;
  env: Record<string, string>;
  enabled: boolean;
}

export function attachedMcp(servers: McpServer[]): AttachedMcp[] {
  return servers.filter((server) => server.enabled);
}

/** Strip control credentials at every provider/MCP subprocess boundary. */
export function mcpEnvironmentWithoutControlCredentials(
  env: Record<string, string | undefined> = {},
): Record<string, string> {
  const safe: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    const normalizedKey = key.toUpperCase();
    if (normalizedKey === "OPENCREW_BROWSER_TOKEN" || normalizedKey === "OPENCREW_CONTROL_TOKEN_SCOPED") continue;
    if (typeof value === "string") safe[key] = value;
  }
  return safe;
}

/** Enforce reserved MCP credential rules for all Store upsert and load paths. */
export function sanitizeMcpServerCredentials(server: McpServer): McpServer {
  // Clone nested caller-owned data as MCP records are exposed to trusted core
  // callers; mutating an input after upsert must not bypass sanitization.
  const copy = structuredClone(server);
  if (copy.id === "mcp_sofa") {
    // SOFA's remote bearer is injected from the credential store at runtime only.
    return { ...copy, headers: {}, env: {} };
  }
  const localControl = LOCAL_AGENT_CONTROL_MCP_IDS.has(copy.id);
  const env = mcpEnvironmentWithoutControlCredentials(copy.env ?? {});
  if (localControl) env.OPENCREW_BROWSER_TOKEN = "";
  return {
    ...copy,
    ...(localControl ? { headers: {} } : {}),
    env,
  };
}

const SENSITIVE_MCP_URL_PARAM = /key|secret|token|password|passwd|auth|credential|private|bearer|cookie|session|signature|sig/i;
const MCP_URL_REDACTION = "[redacted]";

function decodeUrlComponent(value: string): string {
  try { return decodeURIComponent(value); } catch { return value; }
}

function isRedactedMcpUrlValue(value: string): boolean {
  const decoded = decodeUrlComponent(value);
  return decoded === MCP_URL_REDACTION || decoded === "***" || decoded === "••••" || decoded.startsWith("••••");
}

/** Mask credentials embedded in a remote MCP URL before returning it to clients or events. */
export function publicMcpServerUrl(rawUrl: string | undefined): string | undefined {
  if (rawUrl === undefined) return undefined;
  try {
    const parsed = new URL(rawUrl);
    let changed = false;
    if (parsed.username) { parsed.username = MCP_URL_REDACTION; changed = true; }
    if (parsed.password) { parsed.password = MCP_URL_REDACTION; changed = true; }
    for (const key of [...parsed.searchParams.keys()]) {
      if (SENSITIVE_MCP_URL_PARAM.test(key) && parsed.searchParams.get(key)) {
        parsed.searchParams.set(key, MCP_URL_REDACTION);
        changed = true;
      }
    }
    // Some URL-based auth handshakes place access tokens in SPA fragments,
    // which URLSearchParams does not expose. Preserve the route prefix while
    // masking sensitive query-style fragment parameters too.
    const fragment = parsed.hash.slice(1);
    const fragmentQueryIndex = fragment.indexOf("?");
    const fragmentPrefix = fragmentQueryIndex >= 0 ? fragment.slice(0, fragmentQueryIndex + 1) : "";
    const fragmentParams = fragmentQueryIndex >= 0 ? fragment.slice(fragmentQueryIndex + 1) : fragment;
    if (fragmentParams.includes("=")) {
      const params = new URLSearchParams(fragmentParams);
      let fragmentChanged = false;
      for (const key of [...params.keys()]) {
        if (SENSITIVE_MCP_URL_PARAM.test(key) && params.get(key)) {
          params.set(key, MCP_URL_REDACTION);
          fragmentChanged = true;
        }
      }
      if (fragmentChanged) {
        parsed.hash = `${fragmentPrefix}${params.toString()}`;
        changed = true;
      }
    }
    return changed ? parsed.toString() : rawUrl;
  } catch {
    // Invalid legacy URLs are not useful as a client-side editable value; avoid
    // returning a possibly credential-bearing string verbatim.
    return MCP_URL_REDACTION;
  }
}

/** Preserve a URL secret when a client re-sends the masked value from a snapshot. */
export function mergeMaskedMcpServerUrl(incoming: string | undefined, existing: string | undefined): string | undefined {
  if (incoming === undefined || existing === undefined) return incoming;
  let next: URL;
  let previous: URL;
  try {
    next = new URL(incoming);
    previous = new URL(existing);
  } catch {
    return incoming;
  }
  // Never carry a credential to a different endpoint when a masked URL is edited.
  if (next.origin !== previous.origin || next.pathname !== previous.pathname) return incoming;

  let changed = false;
  if (isRedactedMcpUrlValue(next.username) && previous.username) {
    next.username = previous.username;
    changed = true;
  }
  if (isRedactedMcpUrlValue(next.password) && previous.password) {
    next.password = previous.password;
    changed = true;
  }
  for (const key of [...next.searchParams.keys()]) {
    if (!SENSITIVE_MCP_URL_PARAM.test(key) || !isRedactedMcpUrlValue(next.searchParams.get(key) ?? "")) continue;
    const previousKey = [...previous.searchParams.keys()].find((candidate) => candidate.toLowerCase() === key.toLowerCase());
    const previousValue = previousKey === undefined ? null : previous.searchParams.get(previousKey);
    if (previousValue !== null) {
      next.searchParams.set(key, previousValue);
      changed = true;
    }
  }
  return changed ? next.toString() : incoming;
}

/** Replace the runtime SOFA bearer with a provider-specific environment reference. */
export function mcpHeadersWithSecretReference(server: McpServer, reference: string): Record<string, string> {
  if (LOCAL_AGENT_CONTROL_MCP_IDS.has(server.id)) return {};
  if (server.id !== "mcp_sofa") return { ...(server.headers ?? {}) };
  const safe: Record<string, string> = {};
  for (const [key, value] of Object.entries(server.headers ?? {})) {
    if (/^authorization$/i.test(key)) safe[key] = `Bearer ${reference}`;
    else if (!/key|secret|token|password|auth|bearer/i.test(key)) safe[key] = value;
  }
  return safe;
}

/** Claude Code: --mcp-config <file>. Uses the standard { mcpServers: { name: {...} } } shape. */
export async function writeClaudeMcpConfig(servers: McpServer[], profile: string, dataDir?: string): Promise<string | null> {
  const attached = attachedMcp(servers);
  if (attached.length === 0) return null;
  const safeProfile = providerConfigProfileName(profile);
  const dir = join(dataPaths(dataDir).root, "provider-config", "claude", safeProfile);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
  const file = join(dir, "mcp.json");
  const mcpServers: Record<string, unknown> = {};
  for (const server of attached) {
    if (server.transport === "stdio" && server.command) {
      mcpServers[server.name] = {
        type: "stdio",
        command: server.command,
        args: server.args,
        env: mcpEnvironmentWithoutControlCredentials(server.env),
      };
    } else if (server.url) {
      mcpServers[server.name] = {
        type: server.transport === "sse" ? "sse" : "http",
        url: server.url,
        ...(Object.keys(mcpHeadersWithSecretReference(server, "$SOFA_API_KEY")).length > 0
          ? { headers: mcpHeadersWithSecretReference(server, "$SOFA_API_KEY") }
          : {}),
      };
    }
  }
  await writeFile(file, JSON.stringify({ mcpServers }, null, 2), { encoding: "utf8", mode: 0o600 });
  await chmod(file, 0o600);
  return file;
}

/** Gemini CLI: .gemini/settings.json in the workspace, merged with any existing file. */
export async function writeGeminiSettings(servers: McpServer[], workspace: string): Promise<void> {
  const attached = attachedMcp(servers);
  if (attached.length === 0) return;
  const dir = join(workspace, ".gemini");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
  const file = join(dir, "settings.json");
  let existing: Record<string, unknown> = {};
  try {
    const { readFile } = await import("node:fs/promises");
    existing = JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>;
  } catch {
    existing = {};
  }
  const mcpServers: Record<string, unknown> = {};
  for (const server of attached) {
    if (server.transport === "stdio" && server.command) {
      const sanitizedEnv = mcpEnvironmentWithoutControlCredentials(server.env);
      delete sanitizedEnv.OPENJEV_API_KEY;
      delete sanitizedEnv.CODIV_API_KEY;
      delete sanitizedEnv.TYPESAFE_API_KEY;
      mcpServers[server.name] = {
        command: server.command,
        args: server.args,
        env: sanitizedEnv,
        trust: false,
      };
    } else if (server.url) {
      // Never write plaintext API keys / Bearer tokens into workspace-local .gemini/settings.json
      const safeHeaders: Record<string, string> = {};
      if (!LOCAL_AGENT_CONTROL_MCP_IDS.has(server.id)) {
        for (const [hk, hv] of Object.entries(server.headers ?? {})) {
          if (server.id === "mcp_sofa" && /^authorization$/i.test(hk)) {
            safeHeaders[hk] = "Bearer $SOFA_API_KEY";
          } else if (!/key|secret|token|password|auth|bearer/i.test(hk)) {
            safeHeaders[hk] = hv;
          }
        }
      }
      mcpServers[server.name] = {
        httpUrl: server.url,
        ...(Object.keys(safeHeaders).length > 0 ? { headers: safeHeaders } : {}),
        trust: false,
      };
    }
  }
  await writeFile(file, JSON.stringify({ ...existing, mcpServers }, null, 2), { encoding: "utf8", mode: 0o600 });
  await chmod(file, 0o600);
}

/** Qwen Code CLI: .qwen/settings.json in the workspace, sharing the secret-safe MCP schema. */
export async function writeQwenSettings(servers: McpServer[], workspace: string): Promise<void> {
  const attached = attachedMcp(servers);
  if (attached.length === 0) return;
  const dir = join(workspace, ".qwen");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
  const file = join(dir, "settings.json");
  let existing: Record<string, unknown> = {};
  try {
    const { readFile } = await import("node:fs/promises");
    existing = JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>;
  } catch {
    existing = {};
  }
  const mcpServers: Record<string, unknown> = {};
  for (const server of attached) {
    if (server.transport === "stdio" && server.command) {
      const sanitizedEnv = mcpEnvironmentWithoutControlCredentials(server.env);
      delete sanitizedEnv.OPENJEV_API_KEY;
      delete sanitizedEnv.CODIV_API_KEY;
      delete sanitizedEnv.TYPESAFE_API_KEY;
      mcpServers[server.name] = {
        command: server.command,
        args: server.args,
        env: sanitizedEnv,
        trust: false,
      };
    } else if (server.url) {
      const safeHeaders: Record<string, string> = {};
      if (!LOCAL_AGENT_CONTROL_MCP_IDS.has(server.id)) {
        for (const [hk, hv] of Object.entries(server.headers ?? {})) {
          if (server.id === "mcp_sofa" && /^authorization$/i.test(hk)) {
            safeHeaders[hk] = "Bearer $SOFA_API_KEY";
          } else if (!/key|secret|token|password|auth|bearer/i.test(hk)) {
            safeHeaders[hk] = hv;
          }
        }
      }
      mcpServers[server.name] = {
        httpUrl: server.url,
        ...(Object.keys(safeHeaders).length > 0 ? { headers: safeHeaders } : {}),
        trust: false,
      };
    }
  }
  await writeFile(file, JSON.stringify({ ...existing, mcpServers }, null, 2), { encoding: "utf8", mode: 0o600 });
  await chmod(file, 0o600);
}

/**
 * Codex CLI: -c mcp_servers.<name>.* overrides. Supports both stdio and remote HTTP MCPs (such as Composio Hosted MCP).
 */
export function codexMcpArgs(servers: McpServer[]): string[] {
  const args: string[] = [];
  for (const server of attachedMcp(servers)) {
    const key = server.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "server";
    if (server.transport === "stdio" && server.command) {
      args.push("-c", `mcp_servers.${key}.command=${JSON.stringify(server.command)}`);
      args.push("-c", `mcp_servers.${key}.args=${JSON.stringify(server.args)}`);
      if (Object.keys(server.env).length > 0) {
        const envPairs = Object.entries(mcpEnvironmentWithoutControlCredentials(server.env))
          .map(([k, v]) => `${JSON.stringify(k)}=${JSON.stringify(v)}`)
          .join(",");
        args.push("-c", `mcp_servers.${key}.env={${envPairs}}`);
      }
    } else if (server.url) {
      args.push("-c", `mcp_servers.${key}.url=${JSON.stringify(server.url)}`);
      if (server.id === "mcp_sofa") {
        // Resolve SOFA Bearer credential from child env (SOFA_API_KEY) instead of exposing secret tokens in CLI argv
        args.push("-c", `mcp_servers.${key}.bearer_token_env_var="SOFA_API_KEY"`);
      } else {
        const safeHeaders = mcpHeadersWithSecretReference(server, "{env:SOFA_API_KEY}");
        if (Object.keys(safeHeaders).length > 0) {
          const hdrPairs = Object.entries(safeHeaders)
            .map(([k, v]) => `${JSON.stringify(k)}=${JSON.stringify(v)}`)
            .join(",");
          args.push("-c", `mcp_servers.${key}.http_headers={${hdrPairs}}`);
        }
      }
    }
  }
  return args;
}
