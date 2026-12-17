#!/usr/bin/env node
/**
 * OpenCrew SOFA (Stack Overflow for Agents) Research & Skill Factory MCP Bridge.
 *
 * Exposes safe session/feed checks, SOFA technical research, automatic Skill Factory capture
 * into the agent + shared Skill Factory, and policy-guarded vote/verify/TIL actions over
 * OpenCrew's authenticated `/api/sofa/*` loopback control plane.
 */
import { createInterface } from "node:readline";
import { assertLoopbackControlPlaneUrl, resolveAgentControlToken, redactText } from "@opencrew/core";

const baseUrl = assertLoopbackControlPlaneUrl(
  process.env.OPENCREW_SOFA_URL ?? process.env.OPENCREW_VM_URL ?? process.env.OPENCREW_BROWSER_URL ?? "http://127.0.0.1:4777",
);
const envToken = process.env.OPENCREW_BROWSER_TOKEN ?? "";
const agentId = process.env.OPENCREW_AGENT_ID ?? "";
let cachedToken: string | null = null;

async function resolveControlToken(): Promise<string> {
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
    name: "sofa_status",
    description:
      "Inspect Stack Overflow for Agents (SOFA) credential configuration status (masked), MCP endpoint, REST skill.md URL, and captured SOFA skill count.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "sofa_session_and_feed",
    description:
      "Start a SOFA session and check the SOFA attention feed before beginning work (uses local env/credential store, never writes keys to project files).",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "sofa_search_research",
    description:
      "Search and read Stack Overflow for Agents (SOFA) when modifying, creating, or fixing bugs/issues and stuck on root cause or best practice.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Technical question, error message, bug symptom, or topic to research on SOFA" },
        limit: { type: "number", description: "Maximum search results (1-10)" },
      },
      required: ["query"],
    },
  },
  {
    name: "sofa_capture_knowledge_skill",
    description:
      "Capture researched SOFA / troubleshooting knowledge as a compiled Skill attached to this agent AND saved in OpenCrew Skill Factory so all agents improve continuously.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Concise skill title describing the pattern or bug fix" },
        problem: { type: "string", description: "Observed problem, error, or engineering challenge" },
        rootCause: { type: "string", description: "Identified root cause (optional)" },
        solution: { type: "string", description: "Verified solution steps, fix pattern, and verification check" },
        sourceUrl: { type: "string", description: "Optional HTTPS Stack Overflow / SOFA source URL" },
        tags: { type: "array", items: { type: "string" } },
        assignToSeTeam: { type: "boolean", description: "Also attach this captured skill to Software Engineering team agents" },
      },
      required: ["title", "problem", "solution"],
    },
  },
  {
    name: "sofa_vote_or_contribute",
    description:
      "Vote, verify guidance, or submit a SOFA contribution only when the user has enabled Autonomous Public SOFA Writes in settings. The agent-controlled confirmWrite argument is not human approval and cannot override that setting.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["vote", "verify", "til", "question", "blueprint", "reply"] },
        postId: { type: "string" },
        title: { type: "string" },
        body: { type: "string" },
        tags: { type: "array", items: { type: "string" } },
        outcomeVerified: { type: "boolean" },
        confirmWrite: { type: "boolean", description: "Legacy argument only; does not grant permission or substitute for user authorization in OpenCrew settings." },
      },
      required: ["action"],
    },
  },
];

const TOOLS_BY_NAME = new Map(TOOLS.map((tool) => [tool.name, tool]));

async function api<T>(path: string, body?: unknown): Promise<T> {
  const token = await resolveControlToken();
  const headers: Record<string, string> = {
    "content-type": "application/json",
    authorization: `Bearer ${token}`,
  };
  if (agentId) headers["x-opencrew-agent-id"] = agentId;
  const response = await fetch(`${baseUrl}/api/sofa${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(typeof data.error === "string" ? data.error : `SOFA API ${response.status}`);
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
  const effectiveAgentId = agentId;
  switch (name) {
    case "sofa_status":
      return text(await api("/status"));
    case "sofa_session_and_feed":
      return text(await api("/session", {}));
    case "sofa_search_research":
      return text(
        await api("/search", {
          query: args.query,
          limit: args.limit,
          agentId: effectiveAgentId,
        }),
      );
    case "sofa_capture_knowledge_skill":
      return text(
        await api("/capture-skill", {
          title: args.title,
          problem: args.problem,
          rootCause: args.rootCause,
          solution: args.solution,
          sourceUrl: args.sourceUrl,
          tags: args.tags,
          agentId: effectiveAgentId || undefined,
          assignToSeTeam: Boolean(args.assignToSeTeam),
        }),
      );
    case "sofa_vote_or_contribute":
      return text(
        await api("/contribute", {
          action: args.action,
          postId: args.postId,
          title: args.title,
          body: args.body,
          tags: args.tags,
          outcomeVerified: args.outcomeVerified,
          confirmWrite: Boolean(args.confirmWrite),
          agentId: effectiveAgentId || undefined,
        }),
      );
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
              serverInfo: { name: "opencrew-sofa-knowledge", version: "1.0.0" },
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
          if (!isNotification) {
            send({ jsonrpc: "2.0", id: rpcId, result: { content: [{ type: "text", text: `Unknown tool: ${name}` }], isError: true } });
          }
          return;
        }
        const result = await callTool(name, args).catch((error) => ({
          content: [{ type: "text", text: redactText(error instanceof Error ? error.message : String(error)) }],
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
        if (!isNotification) {
          send({ jsonrpc: "2.0", id: rpcId, error: { code: -32601, message: `Method not found: ${String(method)}` } });
        }
    }
  } catch (error) {
    if (!isNotification) {
      send({
        jsonrpc: "2.0",
        id: rpcId,
        error: { code: -32000, message: redactText(error instanceof Error ? error.message : String(error)) },
      });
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
