export * from "./cdp";
export * from "./service";

import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { browserMcpServer } from "../catalog";
import type { McpServer } from "@opencrew/contracts";

/**
 * Resolve how an agent CLI should spawn the OpenCrew browser MCP bridge.
 *
 * In the repo we run TypeScript directly with tsx. A packaged install can point
 * OPENCREW_BROWSER_MCP_COMMAND at a bundled binary/JS file instead.
 */
export function browserMcpConfig(env: {
  serverUrl: string;
  token: string;
  agentId?: string;
  command?: string;
  args?: string[];
}): McpServer {
  const bridge = resolveBrowserBridge();
  return browserMcpServer({
    command: env.command ?? bridge.command,
    args: env.args ?? bridge.args,
    env: {
      OPENCREW_BROWSER_URL: env.serverUrl,
      OPENCREW_BROWSER_TOKEN: env.token,
      ...(env.agentId ? { OPENCREW_AGENT_ID: env.agentId } : {}),
      ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: "1" } : {}),
    },
  });
}

export function resolveBrowserBridge(): { command: string; args: string[] } {
  const explicit = process.env.OPENCREW_BROWSER_MCP;
  if (explicit) return { command: process.execPath, args: [explicit] };
  const here = dirname(fileURLToPath(import.meta.url));
  // packages/core/src/browser -> apps/server/src/browser-mcp.ts in the monorepo.
  const repoBridge = resolve(here, "../../../../apps/server/src/browser-mcp.ts");
  if (existsSync(repoBridge)) {
    return { command: process.execPath, args: ["--import", "tsx", repoBridge] };
  }
  const sibling = join(here, "browser-mcp.js");
  return { command: process.execPath, args: [sibling] };
}

export function browserMcpId(): string {
  return "mcp_browser";
}

export function browserSkillId(): string {
  return "skill_browser";
}