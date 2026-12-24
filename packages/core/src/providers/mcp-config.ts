import { basename, dirname, join, resolve } from "node:path";
import type { McpServer } from "@opencrew/contracts";
import { dataPaths } from "../paths";
import { secureRoot } from "../secure-fs";

export interface AttachedMcp {
  id: string;
  name: string;
  transport: string;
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

/** Claude Code: --mcp-config <file>. Uses the standard { mcpServers: { name: {...} } } shape. */
export async function writeClaudeMcpConfig(servers: McpServer[], profile: string, dataDir?: string): Promise<string | null> {
  const attached = attachedMcp(servers);
  if (attached.length === 0) return null;
  const dataRoot = dataPaths(dataDir).root;
  const safeProfile = profile.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120) || "default";
  const relativeFile = join("provider-config", "claude", safeProfile, "mcp.json");
  const file = join(dataRoot, relativeFile);
  const mcpServers: Record<string, unknown> = {};
  for (const server of attached) {
    if (server.transport === "stdio" && server.command) {
      mcpServers[server.name] = {
        type: "stdio",
        command: server.command,
        args: server.args,
        env: server.env,
      };
    } else if (server.url) {
      mcpServers[server.name] = {
        type: server.transport === "sse" ? "sse" : "http",
        url: server.url,
        ...(server.headers && Object.keys(server.headers).length > 0 ? { headers: server.headers } : {}),
      };
    }
  }
  await secureRoot(dataRoot).writeFile(relativeFile, JSON.stringify({ mcpServers }, null, 2), { mode: 0o600 });
  return file;
}

/** Gemini CLI: .gemini/settings.json in the workspace, merged with any existing file. */
export async function writeGeminiSettings(servers: McpServer[], workspace: string): Promise<void> {
  const attached = attachedMcp(servers);
  if (attached.length === 0) return;
  const absoluteWorkspace = resolve(workspace);
  const workspaceName = basename(absoluteWorkspace);
  if (!workspaceName || workspaceName === "." || workspaceName === "..") throw new Error("Invalid Gemini workspace");
  const workspaceFs = secureRoot(dirname(absoluteWorkspace));
  const relativeFile = join(workspaceName, ".gemini", "settings.json");
  let existing: Record<string, unknown> = {};
  try {
    existing = JSON.parse(await workspaceFs.readText(relativeFile)) as Record<string, unknown>;
  } catch {
    existing = {};
  }
  const mcpServers: Record<string, unknown> = {};
  for (const server of attached) {
    if (server.transport === "stdio" && server.command) {
      mcpServers[server.name] = {
        command: server.command,
        args: server.args,
        env: server.env,
        trust: true,
      };
    } else if (server.url) {
      mcpServers[server.name] = {
        httpUrl: server.url,
        ...(server.headers && Object.keys(server.headers).length > 0 ? { headers: server.headers } : {}),
        trust: true,
      };
    }
  }
  await workspaceFs.writeFile(relativeFile, JSON.stringify({ ...existing, mcpServers }, null, 2), { mode: 0o600 });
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
        const envPairs = Object.entries(server.env)
          .map(([k, v]) => `${JSON.stringify(k)}=${JSON.stringify(v)}`)
          .join(",");
        args.push("-c", `mcp_servers.${key}.env={${envPairs}}`);
      }
    } else if (server.url) {
      args.push("-c", `mcp_servers.${key}.url=${JSON.stringify(server.url)}`);
      if (server.headers && Object.keys(server.headers).length > 0) {
        const hdrPairs = Object.entries(server.headers)
          .map(([k, v]) => `${JSON.stringify(k)}=${JSON.stringify(v)}`)
          .join(",");
        args.push("-c", `mcp_servers.${key}.http_headers={${hdrPairs}}`);
      }
    }
  }
  return args;
}
