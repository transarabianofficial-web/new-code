#!/usr/bin/env node
/**
 * OpenCrew Craft & REA Studio + Ask-First Approval MCP Bridge (`mcp_craft_rea`).
 *
 * Exposes Clean-Room / Deep inspection (`craft_inspect_target`), Evidence Ledger paging
 * (`craft_list_projects`), Rebuild Parity Check (`craft_check_parity`), and
 * Granular Approval Staging (`crew_request_approval`) over OpenCrew's authenticated loopback API.
 */
import { createInterface } from "node:readline";
import { assertLoopbackControlPlaneUrl, resolveAgentControlToken, redactText } from "@opencrew/core";

const baseUrl = assertLoopbackControlPlaneUrl(
  process.env.OPENCREW_CRAFT_URL ?? process.env.OPENCREW_BROWSER_URL ?? "http://127.0.0.1:4777",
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

const TOOLS = [
  {
    name: "craft_inspect_target",
    description:
      "Run Craft Anything + REA deterministic pre-inspection on a website URL, ASAR/Electron bundle, archive, SQLite DB, or binary. Enforces Clean-Room vs Deep mode and writes structured EVIDENCE.md.",
    inputSchema: {
      type: "object",
      properties: {
        target: { type: "string", description: "URL or workspace/app path" },
        question: { type: "string", description: "What feature or product behavior to rebuild" },
        mode: { type: "string", enum: ["clean-room", "deep"], description: "Inspection boundary (default: clean-room)" },
        title: { type: "string", description: "Optional short project title" },
      },
      required: ["target", "question"],
    },
  },
  {
    name: "craft_check_parity",
    description:
      "Run a preliminary Craft checklist for workspace entries, inspection records, and an optional preview HTTP response. Does not compare the rebuild to the target or verify parity/readiness.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: { type: "string" },
        previewUrl: { type: "string", description: "Optional localhost preview URL to health-check" },
      },
      required: ["projectId"],
    },
  },
  {
    name: "craft_list_projects",
    description: "List retained Craft & REA projects with stage, parity score, unknowns, and evidence summary.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "craft_svg_icon",
    description:
      "Compile a 5-variant kinetic SVG icon (`outline`, `solid`, `duotone`, `glass`, `tonal`) with hierarchical `data-rig-layer` groups, 120 Hz damped spring physics keyframes, spring residue diagnostics, 21-material spatial stereo foley, and React/Web-Component/Sprite/Figma delivery outputs.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Optional keyword search returning concise 1-line preset matches.",
        },
        presetId: {
          type: "string",
          description: "Built-in preset ID (`pulse-bell`, `craft-spark`, `shield-latch`, `layer-stack`, `vital-heart`).",
        },
        variant: {
          type: "string",
          enum: ["outline", "solid", "duotone", "glass", "tonal"],
          description: "Visual variant to emit (default: `outline`).",
        },
        allVariants: {
          type: "boolean",
          description: "When true, compiles and returns all 5 visual styles (`outline`, `solid`, `duotone`, `glass`, `tonal`) at once.",
        },
        format: {
          type: "string",
          enum: ["json", "svg", "react", "web-component", "sprite", "figma", "all"],
          description: "Output target emitter (default: `json`).",
        },
        size: { type: "number", description: "Output SVG pixel size (12..512, default 24)." },
        title: { type: "string", description: "Accessible label when used standalone." },
        uid: { type: "string", description: "Unique DOM instance suffix preventing gradient/mask ID collisions." },
        spec: {
          type: "object",
          description: "Optional custom `SvgCraftIconSpec` ({ id, name, category, svg, motion }).",
        },
      },
    },
  },
  {
    name: "crew_request_approval",
    description:
      "Stage an Ask-First Approval Card in OpenCrew's Command Center & Chat before sending external messages, spending money, publishing/merging, or deleting records.",
    inputSchema: {
      type: "object",
      properties: {
        category: { type: "string", enum: ["send", "spend", "publish", "delete", "auth", "merge", "other"] },
        title: { type: "string" },
        summary: { type: "string" },
        payloadPreview: { type: "string" },
        targetAccount: { type: "string" },
        costEstimate: { type: "string" },
      },
      required: ["category", "title", "summary", "payloadPreview"],
    },
  },
];

async function callServer(route: string, body: unknown = {}): Promise<unknown> {
  const token = await resolveControlToken();
  const res = await fetch(`${baseUrl}${route}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
      ...(agentId ? { "x-opencrew-agent-id": agentId } : {}),
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Control API ${res.status}: ${redactText(text.slice(0, 300))}`);
  return text ? JSON.parse(text) : {};
}

async function handleToolCall(name: string, args: Record<string, unknown>): Promise<unknown> {
  switch (name) {
    case "craft_inspect_target":
      return callServer("/api/craft/start", {
        agentId: agentId || args.agentId,
        target: args.target,
        question: args.question,
        mode: args.mode ?? "clean-room",
        title: args.title,
      });
    case "craft_check_parity":
      return callServer("/api/craft/checkParity", {
        id: args.projectId,
        previewUrl: args.previewUrl,
      });
    case "craft_list_projects":
      return callServer("/api/craft/list", {});
    case "craft_svg_icon":
      return callServer("/api/craft/svg-icon", args);
    case "crew_request_approval":
      return callServer("/api/approvals/create", {
        agentId: agentId || undefined,
        category: args.category,
        title: args.title,
        summary: args.summary,
        payloadPreview: args.payloadPreview,
        targetAccount: args.targetAccount,
        costEstimate: args.costEstimate,
      });
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function send(msg: unknown): void {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  void (async () => {
    let req: JsonRpcRequest;
    try {
      req = JSON.parse(trimmed) as JsonRpcRequest;
    } catch {
      return;
    }
    const idVal = req.id ?? null;
    try {
      if (req.method === "initialize") {
        send({
          jsonrpc: "2.0",
          id: idVal,
          result: {
            protocolVersion: "2024-11-05",
            capabilities: { tools: {} },
            serverInfo: { name: "opencrew-craft-rea-mcp", version: "0.1.0" },
          },
        });
        return;
      }
      if (req.method === "notifications/initialized") return;
      if (req.method === "tools/list") {
        send({ jsonrpc: "2.0", id: idVal, result: { tools: TOOLS } });
        return;
      }
      if (req.method === "tools/call") {
        const params = req.params ?? {};
        const name = String(params.name ?? "");
        const args = (params.arguments as Record<string, unknown>) ?? {};
        const result = await handleToolCall(name, args);
        send({
          jsonrpc: "2.0",
          id: idVal,
          result: {
            content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
          },
        });
        return;
      }
      send({ jsonrpc: "2.0", id: idVal, error: { code: -32601, message: `Unsupported method ${req.method}` } });
    } catch (error) {
      send({
        jsonrpc: "2.0",
        id: idVal,
        result: {
          isError: true,
          content: [{ type: "text", text: redactText(error instanceof Error ? error.message : String(error)) }],
        },
      });
    }
  })();
});
