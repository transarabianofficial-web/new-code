import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import {
  assertLoopbackControlPlaneUrl,
  resolveAgentControlToken,
  redactText,
} from "@opencrew/core";

const baseUrl = assertLoopbackControlPlaneUrl(
  process.env.OPENCREW_DESKTOP_URL ?? process.env.OPENCREW_BROWSER_URL ?? "http://127.0.0.1:4777",
);
const envToken = process.env.OPENCREW_BROWSER_TOKEN ?? "";
const agentId = process.env.OPENCREW_AGENT_ID ?? "";
let cachedToken: string | null = null;

async function resolveDesktopToken(): Promise<string> {
  if (cachedToken) return cachedToken;
  cachedToken = await resolveAgentControlToken({ token: envToken, agentId, dataDir: process.env.OPENCREW_DATA_DIR });
  return cachedToken;
}

async function api<T>(path: string, body?: unknown): Promise<T> {
  const token = await resolveDesktopToken();
  const headers: Record<string, string> = { authorization: `Bearer ${token}` };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (agentId) headers["x-opencrew-agent-id"] = agentId;
  const response = await fetch(`${baseUrl}/api/desktop${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(35_000),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(typeof data.error === "string" ? redactText(data.error) : `Desktop API ${response.status}`);
  }
  return data as T;
}

const TOOLS = [
  {
    name: "desktop_environment_info",
    description:
      "Detect installed desktop apps (Adobe Photoshop, Premiere Pro, Illustrator, Microsoft Word, Excel, PowerPoint, Chrome, FFmpeg) and GUI control bridges (Agent-S / UI-TARS / OS native).",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "desktop_open_file_in_app",
    description: "Open a local file (e.g., .docx, .xlsx, .psd, .prproj) in its default or specified local desktop application.",
    inputSchema: {
      type: "object",
      properties: {
        target: { type: "string" },
        appName: { type: "string" },
      },
      required: ["target"],
    },
  },
  {
    name: "desktop_run_creative_script",
    description:
      "Stage and run automation scripts for Adobe Photoshop (.jsx), Premiere Pro (.jsx), Illustrator (.jsx), Microsoft Word, or Excel via native COM/AppleScript bridges.",
    inputSchema: {
      type: "object",
      properties: {
        app: { type: "string", enum: ["photoshop", "premiere", "illustrator", "word", "excel"] },
        script: { type: "string" },
        dryRun: { type: "boolean" },
      },
      required: ["app", "script"],
    },
  },
  {
    name: "desktop_gui_action",
    description:
      "Perform OS desktop GUI computer-use actions (list_windows, focus_window, screenshot, click, type, hotkey, scroll) via native OS automation or Agent-S / UI-TARS-desktop (Apache 2.0).",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["list_windows", "focus_window", "screenshot", "click", "type", "hotkey", "scroll"] },
        x: { type: "number" },
        y: { type: "number" },
        text: { type: "string" },
        keys: { type: "array", items: { type: "string" } },
        windowTitle: { type: "string" },
        deltaY: { type: "number" },
        outputPath: { type: "string" },
      },
      required: ["action"],
    },
  },
];

const server = new Server(
  { name: "opencrew-desktop-control", version: "0.1.0" },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args } = req.params;
  const a = (args ?? {}) as Record<string, any>;
  let result: unknown;
  switch (name) {
    case "desktop_environment_info":
      result = await api("/environment");
      break;
    case "desktop_open_file_in_app":
      result = await api("/open-file", {
        target: typeof a.target === "string" ? a.target : "",
        appName: typeof a.appName === "string" ? a.appName : undefined,
      });
      break;
    case "desktop_run_creative_script":
      result = await api("/run-script", {
        app: a.app,
        script: typeof a.script === "string" ? a.script : "",
        dryRun: Boolean(a.dryRun),
      });
      break;
    case "desktop_gui_action": {
      const { action, x, y, text: actionText, keys, windowTitle, deltaY, outputPath } = a;
      result = await api("/gui-action", { action, x, y, text: actionText, keys, windowTitle, deltaY, outputPath });
      break;
    }
    default:
      throw new Error(`Unknown desktop tool: ${name}`);
  }
  return {
    content: [{ type: "text", text: redactText(JSON.stringify(result, null, 2)) }],
  };
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
