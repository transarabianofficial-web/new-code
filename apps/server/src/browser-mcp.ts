#!/usr/bin/env node
/**
 * OpenCrew Browser MCP server.
 *
 * A small stdio MCP server that gives agents a real browser. It does not launch its own
 * Chromium: it calls the OpenCrew server's local browser API, so the same tabs are visible
 * in the app's Browser view and driven by the agent.
 *
 * Env:
 *   OPENCREW_BROWSER_URL    base URL of the OpenCrew server (default http://127.0.0.1:4777)
 *   OPENCREW_BROWSER_TOKEN  shared local token for the browser API
 *   OPENCREW_AGENT_ID       agent that owns tabs created by this MCP client
 */
import { createInterface } from "node:readline";
import {
  fetchOpenMeteoForecast,
  fetchRestCountriesProfile,
  fetchWorldBankIndicator,
} from "@opencrew/core";

const baseUrl = (process.env.OPENCREW_BROWSER_URL ?? "http://127.0.0.1:4777").replace(/\/$/, "");
const token = process.env.OPENCREW_BROWSER_TOKEN ?? "";
const agentId = process.env.OPENCREW_AGENT_ID ?? "";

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
    name: "browser_open",
    description: "Open a URL in a new browser tab. Returns the tab id used by the other tools. Pass a search query instead of a URL to search the web.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "URL or search query" },
        width: { type: "number", description: "Viewport width (default 1280)" },
        height: { type: "number", description: "Viewport height (default 800)" },
      },
    },
  },
  {
    name: "browser_navigate",
    description: "Navigate an existing tab to a URL or search query.",
    inputSchema: {
      type: "object",
      properties: { tabId: { type: "string" }, url: { type: "string" } },
      required: ["tabId", "url"],
    },
  },
  {
    name: "browser_list_tabs",
    description: "List all open browser tabs with their ids, titles and URLs.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "browser_close_tab",
    description: "Close a browser tab.",
    inputSchema: { type: "object", properties: { tabId: { type: "string" } }, required: ["tabId"] },
  },
  {
    name: "browser_read",
    description: "Read the current page: URL, title, visible text and HTML. Use this after opening or navigating to understand the page.",
    inputSchema: {
      type: "object",
      properties: {
        tabId: { type: "string" },
        includeHtml: { type: "boolean", description: "Include raw HTML (default false)" },
      },
      required: ["tabId"],
    },
  },
  {
    name: "browser_screenshot",
    description: "Capture a JPEG screenshot of the tab. Returns a data URL the model can inspect.",
    inputSchema: {
      type: "object",
      properties: { tabId: { type: "string" }, fullPage: { type: "boolean" } },
      required: ["tabId"],
    },
  },
  {
    name: "browser_click",
    description: "Click the first element matching a CSS selector.",
    inputSchema: {
      type: "object",
      properties: { tabId: { type: "string" }, selector: { type: "string" } },
      required: ["tabId", "selector"],
    },
  },
  {
    name: "browser_type",
    description: "Type text into an input or textarea matching a CSS selector. Set submit=true to press Enter afterwards.",
    inputSchema: {
      type: "object",
      properties: {
        tabId: { type: "string" },
        selector: { type: "string" },
        text: { type: "string" },
        submit: { type: "boolean" },
        clear: { type: "boolean", description: "Clear the field first (default true)" },
      },
      required: ["tabId", "selector", "text"],
    },
  },
  {
    name: "browser_wait_for",
    description: "Wait until an element matching a CSS selector appears.",
    inputSchema: {
      type: "object",
      properties: { tabId: { type: "string" }, selector: { type: "string" }, timeoutMs: { type: "number" } },
      required: ["tabId", "selector"],
    },
  },
  {
    name: "browser_evaluate",
    description: "Evaluate a JavaScript expression in the page and return its JSON-serializable value.",
    inputSchema: {
      type: "object",
      properties: { tabId: { type: "string" }, expression: { type: "string" } },
      required: ["tabId", "expression"],
    },
  },
  {
    name: "browser_console",
    description: "Read recent console messages and uncaught exceptions from the tab.",
    inputSchema: {
      type: "object",
      properties: { tabId: { type: "string" }, limit: { type: "number" } },
      required: ["tabId"],
    },
  },
  {
    name: "browser_network",
    description: "Read recent network requests made by the tab (URL, method, status). Useful for reverse engineering APIs.",
    inputSchema: {
      type: "object",
      properties: { tabId: { type: "string" }, limit: { type: "number" } },
      required: ["tabId"],
    },
  },
  {
    name: "browser_status",
    description: "Report whether the virtual browser is running and which browser executable it uses.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "openmeteo_forecast",
    description: "Get a read-only weather forecast from Open-Meteo for supplied coordinates. The free/open-access service is non-commercial only, with limits below 10,000 API calls/day, 5,000/hour, and 600/minute per IP and application; requests with many variables can count as multiple calls; this client does not cache or deduplicate requests and does not enforce quotas locally or across instances, so track aggregate weighted usage where deployments share limits. Open-Meteo's privacy notice says troubleshooting logs may include coordinates and are deleted after 90 days. Confirm before sending a precise/private location. The public service has no uptime or uninterrupted-availability guarantee; no retries are attempted. Results include API docs, terms, pricing, CC BY 4.0 attribution, and source links. Does not geocode or accept arbitrary URLs.",
    inputSchema: {
      type: "object",
      properties: {
        latitude: { type: "number", minimum: -90, maximum: 90, description: "Latitude in decimal degrees. Coordinates are sent to Open-Meteo and may appear in troubleshooting logs retained for up to 90 days; ask before sending a precise/private location and never infer it from profile context." },
        longitude: { type: "number", minimum: -180, maximum: 180, description: "Longitude in decimal degrees; sent with latitude to the external provider." },
        forecastDays: { type: "integer", minimum: 1, maximum: 7, default: 3, description: "Number of forecast days (1–7; default 3)." },
      },
      required: ["latitude", "longitude"],
      additionalProperties: false,
    },
  },
  {
    name: "public_api_country_profile",
    description: "Look up a small, read-only REST Countries profile using only an ISO-2 or ISO-3 country code. Fixed HTTPS host; sends only the code; directory-listed keyless API, but quotas, privacy, license and current terms are not independently verified. No retries, polling, arbitrary URLs, or consequential decisions.",
    inputSchema: {
      type: "object",
      properties: {
        countryCode: { type: "string", pattern: "^[A-Za-z]{2,3}$", description: "ISO-2 or ISO-3 country code, such as LK or LKA. The code is sent to restcountries.com." },
      },
      required: ["countryCode"],
      additionalProperties: false,
    },
  },
  {
    name: "public_api_world_bank_indicator",
    description: "Fetch up to 20 read-only World Bank Open Data observations for one ISO-3 country and indicator ID. Fixed HTTPS host and server-side request; directory-listed as keyless. Values can be missing/revised; verify definitions, units, periods and terms. No retries, polling, arbitrary URLs, or financial advice.",
    inputSchema: {
      type: "object",
      properties: {
        countryCode: { type: "string", pattern: "^[A-Za-z]{3}$", description: "Three-letter ISO country code such as LKA." },
        indicatorId: { type: "string", pattern: "^[A-Za-z0-9_]+(\\.[A-Za-z0-9_]+)+$", description: "Dot-separated World Bank indicator ID, e.g. SP.POP.TOTL." },
        observationCount: { type: "integer", minimum: 1, maximum: 20, default: 10, description: "Maximum dated observations to request." },
      },
      required: ["countryCode", "indicatorId"],
      additionalProperties: false,
    },
  },
];

const TOOLS_BY_NAME = new Map(TOOLS.map((tool) => [tool.name, tool]));

async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${baseUrl}/api/browser${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new Error(typeof data.error === "string" ? data.error : `Browser API ${response.status}`);
  }
  return data as T;
}

interface ToolResult {
  content: { type: "text"; text: string }[];
  isError?: boolean;
}

function text(value: unknown): ToolResult {
  return { content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }] };
}

async function callTool(name: string, args: Record<string, unknown>): Promise<ToolResult> {
  switch (name) {
    case "openmeteo_forecast":
      return text(await fetchOpenMeteoForecast(args));
    case "public_api_country_profile":
      return text(await fetchRestCountriesProfile(args));
    case "public_api_world_bank_indicator":
      return text(await fetchWorldBankIndicator(args));
    case "browser_status":
      return text(await api("/status"));
    case "browser_open": {
      const tab = await api<{ tab: unknown }>("/open", {
        url: args.url,
        agentId: agentId || undefined,
        viewport: args.width || args.height ? { width: Number(args.width ?? 1280), height: Number(args.height ?? 800) } : undefined,
      });
      return text(tab.tab);
    }
    case "browser_navigate":
      return text((await api<{ tab: unknown }>("/navigate", { tabId: args.tabId, url: args.url })).tab);
    case "browser_list_tabs":
      return text((await api<{ tabs: unknown }>("/tabs")).tabs);
    case "browser_close_tab":
      await api("/close", { tabId: args.tabId });
      return text("closed");
    case "browser_read": {
      const content = await api<{ url: string; title: string; text: string; html: string }>("/content", { tabId: args.tabId });
      const payload = args.includeHtml ? content : { url: content.url, title: content.title, text: content.text };
      return text(payload);
    }
    case "browser_screenshot": {
      const frame = await api<{ dataUrl: string; width: number; height: number }>("/screenshot", {
        tabId: args.tabId,
        fullPage: args.fullPage,
      });
      return {
        content: [
          { type: "text", text: `Screenshot of tab ${String(args.tabId)} (${frame.width}x${frame.height})` },
          { type: "image", data: frame.dataUrl.split(",")[1] ?? "", mimeType: "image/jpeg" },
        ],
      } as unknown as ToolResult;
    }
    case "browser_click":
      await api("/click", { tabId: args.tabId, selector: args.selector });
      return text(`clicked ${String(args.selector)}`);
    case "browser_type":
      await api("/type", {
        tabId: args.tabId,
        selector: args.selector,
        text: args.text,
        submit: args.submit,
        clear: args.clear ?? true,
      });
      return text(`typed into ${String(args.selector)}`);
    case "browser_wait_for":
      await api("/waitFor", { tabId: args.tabId, selector: args.selector, timeoutMs: args.timeoutMs });
      return text(`found ${String(args.selector)}`);
    case "browser_evaluate": {
      const result = await api<{ ok: boolean; value?: unknown; error?: string }>("/evaluate", {
        tabId: args.tabId,
        expression: args.expression,
      });
      return result.ok ? text(result.value ?? null) : { content: [{ type: "text", text: result.error ?? "Evaluation failed" }], isError: true };
    }
    case "browser_console":
      return text((await api<{ entries: unknown }>("/console", { tabId: args.tabId, limit: args.limit })).entries);
    case "browser_network":
      return text((await api<{ entries: unknown }>("/network", { tabId: args.tabId, limit: args.limit })).entries);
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
              serverInfo: { name: "opencrew-browser", version: "1.0.0" },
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