#!/usr/bin/env node
/**
 * OpenCrew OpenJev / Codiv System One Optimizer MCP Bridge.
 *
 * Exposes batched System One decisioning, pre-turn routing, prompt-injection & relevance
 * screening, embedding-free candidate ranking, claim verification, and coding-loop risk gating
 * over OpenCrew's authenticated `/api/openjev/*` loopback control plane.
 */
import { createInterface } from "node:readline";
import { assertLoopbackControlPlaneUrl, resolveAgentControlToken, redactText } from "@opencrew/core";

const baseUrl = assertLoopbackControlPlaneUrl(
  process.env.OPENCREW_OPENJEV_URL ?? process.env.OPENCREW_SOFA_URL ?? process.env.OPENCREW_BROWSER_URL ?? "http://127.0.0.1:4777",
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
    name: "openjev_status",
    description:
      "Inspect OpenJev / Codiv endpoint mode (Codiv 5M/day · 50M/mo vs unlimited self-hosted), API key status (masked), quota counters, cache hits, and estimated frontier tokens saved.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "openjev_decide",
    description:
      "Run batched System One evaluation questions (`noul`, `choice`, `score`) against OpenJev / Codiv in one single ~50ms round-trip.",
    inputSchema: {
      type: "object",
      properties: {
        state: { description: "JSON object/text context to evaluate (fields auto-capped safely)." },
        questions: {
          type: "object",
          description: "Map of questionId -> { type: 'noul'|'choice'|'score', instructions?, criteria? }",
        },
        model: { type: "string", description: "Optional model override (default openjev-latest)." },
        images: { type: "array", items: { type: "string" } },
      },
      required: ["state", "questions"],
    },
  },
  {
    name: "openjev_route_task",
    description:
      "Classify task complexity, concise budget mode, risk probability, and which heavy MCP schemas can be skipped to save frontier tokens.",
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "User or sub-task prompt to classify" },
      },
      required: ["prompt"],
    },
  },
  {
    name: "openjev_screen_content",
    description:
      "Screen untrusted fetched web text, logs, or documents for prompt injection, substance, and relevance -> pass | skip | review | block.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string", description: "Untrusted text to screen before reading deeply" },
        query: { type: "string", description: "Optional task query for relevance scoring" },
      },
      required: ["text"],
    },
  },
  {
    name: "openjev_find_candidates",
    description:
      "Embedding-free zero-shot candidate ranking and existence verification across up to 250 text snippets or file previews.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        candidates: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              text: { type: "string" },
            },
            required: ["id", "text"],
          },
        },
        topK: { type: "number" },
      },
      required: ["query", "candidates"],
    },
  },
  {
    name: "openjev_verify_claims",
    description:
      "Batch-verify a list of factual claims against cited evidence as verified, contradicted, or unsupported.",
    inputSchema: {
      type: "object",
      properties: {
        claims: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              claim: { type: "string" },
              evidence: { type: "string" },
            },
            required: ["claim", "evidence"],
          },
        },
      },
      required: ["claims"],
    },
  },
  {
    name: "openjev_gate_loop",
    description:
      "LangChain-Jev coding/agent loop gate: evaluates progress, risk, and whether to continue, retry, compact context, ask user, or stop.",
    inputSchema: {
      type: "object",
      properties: {
        goal: { type: "string" },
        lastOutput: { type: "string" },
        attemptCount: { type: "number" },
        proposedAction: { type: "string" },
      },
      required: ["goal", "lastOutput", "attemptCount"],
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
  const response = await fetch(`${baseUrl}/api/openjev${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(typeof data.error === "string" ? data.error : `OpenJev API ${response.status}`);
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
    case "openjev_status":
      return text(await api("/status"));
    case "openjev_decide":
      return text(
        await api("/decide", {
          state: args.state ?? {},
          questions: args.questions ?? {},
          model: args.model,
          images: args.images,
          agentId: effectiveAgentId || undefined,
        }),
      );
    case "openjev_route_task":
      return text(
        await api("/route", {
          prompt: String(args.prompt ?? ""),
          agentId: effectiveAgentId || undefined,
        }),
      );
    case "openjev_screen_content":
      return text(
        await api("/screen", {
          text: String(args.text ?? ""),
          query: typeof args.query === "string" ? args.query : undefined,
        }),
      );
    case "openjev_find_candidates":
      return text(
        await api("/find", {
          query: String(args.query ?? ""),
          candidates: Array.isArray(args.candidates) ? args.candidates : [],
          topK: typeof args.topK === "number" ? args.topK : undefined,
        }),
      );
    case "openjev_verify_claims":
      return text(
        await api("/verify", {
          claims: Array.isArray(args.claims) ? args.claims : [],
        }),
      );
    case "openjev_gate_loop":
      return text(
        await api("/gate", {
          goal: String(args.goal ?? ""),
          lastOutput: String(args.lastOutput ?? ""),
          attemptCount: typeof args.attemptCount === "number" ? args.attemptCount : 1,
          proposedAction: typeof args.proposedAction === "string" ? args.proposedAction : undefined,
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
              serverInfo: { name: "opencrew-openjev", version: "1.0.0" },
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
