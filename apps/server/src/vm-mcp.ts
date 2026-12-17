#!/usr/bin/env node
/**
 * OpenCrew Per-Agent Virtual Machine MCP server.
 *
 * Gives agents access to workspace tools through `/api/vm/*` using a server-verified,
 * HMAC-derived control token scoped to the configured agent. This scopes API requests;
 * the VM fallback is still same-user host execution, not a complete OS sandbox.
 */
import { createInterface } from "node:readline";
import { assertLoopbackControlPlaneUrl, resolveAgentControlToken, redactText } from "@opencrew/core";

const baseUrl = assertLoopbackControlPlaneUrl(process.env.OPENCREW_VM_URL ?? process.env.OPENCREW_BROWSER_URL ?? "http://127.0.0.1:4777");
const envToken = process.env.OPENCREW_BROWSER_TOKEN ?? "";
const agentId = process.env.OPENCREW_AGENT_ID ?? "";
let cachedToken: string | null = null;

async function resolveVmToken(): Promise<string> {
  if (cachedToken) return cachedToken;
  cachedToken = await resolveAgentControlToken({ token: envToken, agentId, dataDir: process.env.OPENCREW_DATA_DIR });
  return cachedToken;
}

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: number | string | null;
  method?: string;
  params?: Record<string, unknown>;
}

interface ToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

const TOOLS: ToolDef[] = [
  {
    name: "vm_status",
    description: "Inspect this agent's VM specs, execution mode, running status, snapshots, and browser tab count. The API credential is scoped to this agent; fallback command execution is not a complete OS sandbox.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "vm_boot",
    description: "Boot this agent's dedicated Virtual Machine sandbox.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "vm_stop",
    description: "Stop this agent's dedicated Virtual Machine process.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "vm_exec",
    description: "Execute a shell command in this agent's VM environment (auto-boots if stopped). Output may be truncated; check the returned flags and exit status. Isolation depends on the VM mode.",
    inputSchema: {
      type: "object",
      properties: {
        command: { type: "string", description: "Shell command to run inside the agent VM" },
        cwd: { type: "string", description: "Optional relative working directory inside the VM workspace" },
        timeoutMs: { type: "number", description: "Optional timeout in ms (1000-120000)" },
      },
      required: ["command"],
    },
  },
  {
    name: "vm_list_files",
    description: "List workspace files and directories. Sensitive names, links and special files are omitted; the listing may be incomplete.",
    inputSchema: {
      type: "object",
      properties: { path: { type: "string" } },
    },
  },
  {
    name: "vm_read_file",
    description: "Read a bounded preview (up to 256,000 bytes) of a single-link regular workspace file. Symlink paths and sensitive names are rejected; check the truncated flag.",
    inputSchema: {
      type: "object",
      properties: { path: { type: "string" } },
      required: ["path"],
    },
  },
  {
    name: "vm_write_file",
    description: "Write a workspace file, replacing its existing content if present. Symlink paths, hard links, special files and sensitive names are rejected; inspect before overwriting.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string" },
        content: { type: "string" },
      },
      required: ["path", "content"],
    },
  },
  {
    name: "vm_snapshot_create",
    description: "Create a bounded workspace snapshot. It skips some sensitive names but may contain secrets or be incomplete; it is not a full backup. The 15-snapshot limit requires explicit user deletion in the app.",
    inputSchema: {
      type: "object",
      properties: { label: { type: "string" } },
    },
  },
  {
    name: "vm_snapshot_restore",
    description: "Recover a snapshot to a new directory inside the workspace without intentionally overwriting current files. Returns its relative path and limitations; review the recovered files.",
    inputSchema: {
      type: "object",
      properties: { snapshotId: { type: "string" } },
      required: ["snapshotId"],
    },
  },
  {
    name: "vm_reset",
    description: "Reset ephemeral temporary directories and logs of this agent's VM.",
    inputSchema: { type: "object", properties: {} },
  },
];

const TOOLS_BY_NAME = new Map(TOOLS.map((tool) => [tool.name, tool]));

async function api<T>(path: string, body?: unknown): Promise<T> {
  const token = await resolveVmToken();
  const headers: Record<string, string> = {
    "content-type": "application/json",
    authorization: `Bearer ${token}`,
  };
  if (agentId) headers["x-opencrew-agent-id"] = agentId;
  const response = await fetch(`${baseUrl}/api/vm${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(125_000),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(typeof data.error === "string" ? data.error : `VM API ${response.status}`);
  }
  return data as T;
}

interface ToolResult {
  content: { type: "text"; text: string }[];
  isError?: boolean;
}

function text(value: unknown): ToolResult {
  const raw = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return { content: [{ type: "text", text: redactText(raw) }] };
}

async function callTool(name: string, args: Record<string, unknown>): Promise<ToolResult> {
  const effectiveAgentId = agentId || (typeof args.agentId === "string" ? args.agentId : "");
  switch (name) {
    case "vm_status":
      return text(await api("/get", { agentId: effectiveAgentId }));
    case "vm_boot":
      return text(await api("/boot", { agentId: effectiveAgentId }));
    case "vm_stop":
      return text(await api("/stop", { agentId: effectiveAgentId }));
    case "vm_reset":
      return text(await api("/reset", { agentId: effectiveAgentId }));
    case "vm_exec":
      return text(
        await api("/exec", {
          agentId: effectiveAgentId,
          command: args.command,
          cwd: args.cwd,
          timeoutMs: args.timeoutMs,
        }),
      );
    case "vm_list_files":
      return text(await api("/files", { agentId: effectiveAgentId, path: args.path }));
    case "vm_read_file":
      return text(await api("/readFile", { agentId: effectiveAgentId, path: args.path }));
    case "vm_write_file":
      return text(await api("/writeFile", { agentId: effectiveAgentId, path: args.path, content: args.content }));
    case "vm_snapshot_create":
      return text(await api("/snapshot/create", { agentId: effectiveAgentId, label: args.label }));
    case "vm_snapshot_restore":
      return text(await api("/snapshot/restore", { agentId: effectiveAgentId, snapshotId: args.snapshotId }));
    default:
      return { content: [{ type: "text", text: `Unknown tool: ${name}` }], isError: true };
  }
}

function send(message: unknown): void {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

async function handle(request: JsonRpcRequest): Promise<void> {
  const { id: rpcId, method, params } = request;
  const isNotification = rpcId === undefined || rpcId === null;
  try {
    switch (method) {
      case "initialize":
        if (!isNotification) {
          send({
            jsonrpc: "2.0",
            id: rpcId,
            result: {
              protocolVersion: String((params as { protocolVersion?: string } | undefined)?.protocolVersion ?? "2024-11-05"),
              capabilities: { tools: { listChanged: false } },
              serverInfo: { name: "opencrew-vm", version: "1.0.0" },
            },
          });
        }
        return;
      case "notifications/initialized":
      case "notifications/cancelled":
        return;
      case "ping":
        if (!isNotification) send({ jsonrpc: "2.0", id: rpcId, result: {} });
        return;
      case "tools/list":
        if (!isNotification) send({ jsonrpc: "2.0", id: rpcId, result: { tools: TOOLS } });
        return;
      case "tools/call": {
        const name = String((params as { name?: string } | undefined)?.name ?? "");
        const args = ((params as { arguments?: Record<string, unknown> } | undefined)?.arguments ?? {}) as Record<string, unknown>;
        if (!TOOLS_BY_NAME.has(name)) {
          if (!isNotification) send({ jsonrpc: "2.0", id: rpcId, result: { content: [{ type: "text", text: `Unknown tool: ${name}` }], isError: true } });
          return;
        }
        const result = await callTool(name, args).catch((error) => ({
          content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }],
          isError: true,
        }));
        if (!isNotification) send({ jsonrpc: "2.0", id: rpcId, result });
        return;
      }
      case "resources/list":
        if (!isNotification) send({ jsonrpc: "2.0", id: rpcId, result: { resources: [] } });
        return;
      case "prompts/list":
        if (!isNotification) send({ jsonrpc: "2.0", id: rpcId, result: { prompts: [] } });
        return;
      default:
        if (!isNotification) send({ jsonrpc: "2.0", id: rpcId, error: { code: -32601, message: `Method not found: ${String(method)}` } });
    }
  } catch (error) {
    if (!isNotification) {
      send({ jsonrpc: "2.0", id: rpcId, error: { code: -32000, message: error instanceof Error ? error.message : String(error) } });
    }
  }
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let request: JsonRpcRequest;
  try {
    request = JSON.parse(trimmed) as JsonRpcRequest;
  } catch {
    return;
  }
  void handle(request);
});
rl.on("close", () => process.exit(0));
process.on("SIGTERM", () => process.exit(0));
process.on("SIGINT", () => process.exit(0));
