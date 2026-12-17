export * from "./service";

import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { McpServer } from "@opencrew/contracts";
import { vmMcpServer } from "../catalog";

export function vmMcpConfig(env: {
  serverUrl: string;
  token: string;
  agentId?: string;
  command?: string;
  args?: string[];
}): McpServer {
  const bridge = resolveVmBridge();
  return vmMcpServer({
    command: env.command ?? bridge.command,
    args: env.args ?? bridge.args,
    env: {
      OPENCREW_VM_URL: env.serverUrl,
      OPENCREW_BROWSER_TOKEN: "",
      ...(env.agentId ? { OPENCREW_AGENT_ID: env.agentId } : {}),
    },
  });
}

export function resolveVmBridge(): { command: string; args: string[] } {
  const explicit = process.env.OPENCREW_VM_MCP;
  if (explicit) return { command: process.execPath, args: [explicit] };
  const here = dirname(fileURLToPath(import.meta.url));
  const repoBridge = resolve(here, "../../../../apps/server/src/vm-mcp.ts");
  if (existsSync(repoBridge)) {
    return { command: process.execPath, args: ["--import", "tsx", repoBridge] };
  }
  const sibling = join(here, "vm-mcp.js");
  return { command: process.execPath, args: [sibling] };
}

export function vmMcpId(): string {
  return "mcp_vm";
}

export function vmSkillId(): string {
  return "skill_virtual_machine";
}
