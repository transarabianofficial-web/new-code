import type { ModelOption, ProviderId } from "@opencrew/contracts";
import { GEMINI_MODELS } from "@opencrew/contracts";
import { safeJsonParse } from "../util";
import { findBinary } from "./cli-utils";
import { writeGeminiSettings } from "./mcp-config";
import { assertSafeProviderExtraArgs } from "./provider-safety";
import { spawnLines } from "./spawn";
import type { ParsedEvent, ProviderAdapter, RunContext, RunResult } from "./types";

/**
 * Gemini CLI adapter.
 *
 * Uses `gemini -p <prompt> --output-format stream-json`. Auth comes from the user's own
 * GEMINI_API_KEY / GOOGLE_API_KEY or the OAuth login the CLI already performed.
 * The prompt is passed via stdin to avoid argv length limits on Windows.
 */
export class GeminiAdapter implements ProviderAdapter {
  readonly id: ProviderId = "gemini";

  async detect(signal?: AbortSignal) {
    const path = await findBinary("gemini", signal);
    if (!path) {
      return { installed: false, detail: "gemini not found. Install: npm install -g @google/gemini-cli" };
    }
    const result = await spawnLines({
      command: path,
      args: ["--version"],
      cwd: process.cwd(),
      env: { ...process.env, NO_COLOR: "1" },
      signal: signal ?? new AbortController().signal,
      onLine: () => undefined,
      onStderr: () => undefined,
    });
    const version = result.stdout.trim().match(/(\d+\.\d+\.\d+)/)?.[1] ?? result.stdout.trim().slice(0, 30);
    return { installed: true, version, path };
  }

  async run(ctx: RunContext): Promise<RunResult> {
    assertSafeProviderExtraArgs("Gemini CLI", ctx.agent.extraArgs);
    // Keep Gemini's native safety prompts enabled. In headless mode the provider may
    // decline or fail actions that require an interactive confirmation.
    const args = ["--output-format", "stream-json", "--approval-mode", "default"];
    if (ctx.agent.model && ctx.agent.model !== "auto") args.push("--model", ctx.agent.model);
    if (ctx.sessionId) args.push("--resume", ctx.sessionId);
    args.push(...ctx.agent.extraArgs);
    if (ctx.mcpServers.length > 0) {
      await writeGeminiSettings(ctx.mcpServers, ctx.cwd);
      const names = ctx.mcpServers.filter((server) => server.enabled).map((server) => server.name);
      if (names.length > 0) args.push("--allowed-mcp-server-names", ...names);
    }

    const env = {
      ...ctx.env,
      NO_COLOR: "1",
      GEMINI_CLI_NO_RELAUNCH: "1",
    };

    let text = "";
    let sessionId: string | undefined;
    let usage: RunResult["usage"];
    let needsInput = false;
    let lastError = "";
    let providerError: string | undefined;

    const emit = (event: ParsedEvent) => {
      switch (event.type) {
        case "text":
          text += event.text;
          ctx.onText(text);
          break;
        case "thinking":
          ctx.onStep({
            id: `think_${Math.random().toString(36).slice(2, 10)}`,
            kind: "thinking",
            title: "Thinking",
            detail: event.text.slice(0, 4_000),
            status: "done",
            startedAt: new Date().toISOString(),
            turn: 1,
          });
          break;
        case "step":
          ctx.onStep({
            ...event.step,
            id: `step_${Math.random().toString(36).slice(2, 10)}`,
            startedAt: new Date().toISOString(),
            turn: 1,
          });
          break;
        case "session":
          sessionId = event.sessionId;
          ctx.onSessionId(event.sessionId);
          break;
        case "usage":
          usage = {
            inputTokens: event.usage.inputTokens ?? 0,
            outputTokens: event.usage.outputTokens ?? 0,
            cachedTokens: event.usage.cachedTokens ?? 0,
            costUsd: 0,
            durationMs: event.usage.durationMs ?? 0,
            model: ctx.agent.model,
            provider: "gemini",
          };
          ctx.onUsage(usage);
          break;
        case "needs-input":
          needsInput = true;
          break;
        case "error":
          providerError = event.message || "Provider reported an error";
          lastError = providerError;
          break;
      }
    };

    const result = await spawnLines({
      command: "gemini",
      args,
      cwd: ctx.cwd,
      env,
      stdin: ctx.prompt,
      signal: ctx.signal,
      onLine: (line) => {
        ctx.onLog(line);
        parseGeminiLine(line, emit);
      },
      onStderr: (line) => {
        ctx.onLog(line);
        if (/error|failed|denied|quota/i.test(line)) lastError ||= line.slice(0, 500);
      },
    });

    if (!text && result.exitCode !== 0) {
      text = lastError || result.stderr.slice(-2_000) || result.stdout.slice(-2_000);
    }

    return {
      text: text.trim(),
      sessionId,
      usage,
      needsInput,
      stoppedEarly: /\(y\/n\)|\[y\/N\]|approve|confirm/i.test(text.slice(-300)),
      stopReason: lastError || undefined,
      providerError,
      exitCode: result.exitCode,
    };
  }
}

/**
 * Gemini CLI stream-json event shapes (headless mode):
 *   {"type":"init","session_id":"...","model":"..."}
 *   {"type":"message","role":"assistant","content":"...","delta":true}
 *   {"type":"tool_use","tool_name":"...","tool_id":"...","parameters":{...}}
 *   {"type":"tool_result","tool_id":"...","status":"success","output":"..."}
 *   {"type":"result","status":"success","stats":{...}}
 *   {"type":"error","message":"..."}
 */
export function parseGeminiLine(line: string, emit: (event: ParsedEvent) => void): void {
  const trimmed = line.trim();
  if (!trimmed) return;
  const value = safeJsonParse<Record<string, unknown>>(trimmed);
  if (!value) {
    if (!trimmed.startsWith("{")) emit({ type: "text", text: `${line}\n` });
    return;
  }
  const type = String(value.type ?? "");
  switch (type) {
    case "init": {
      const session = value.session_id ?? value.sessionId;
      if (typeof session === "string") emit({ type: "session", sessionId: session });
      break;
    }
    case "message": {
      const role = String(value.role ?? "assistant");
      const content = typeof value.content === "string" ? value.content : "";
      if (content && role === "assistant") emit({ type: "text", text: content });
      else if (content && role === "user") {
        // echoed prompt; ignore
      }
      break;
    }
    case "tool_use": {
      const tool = String(value.tool_name ?? value.name ?? "tool");
      const params = (value.parameters ?? {}) as Record<string, unknown>;
      const filePath = typeof params.file_path === "string" ? params.file_path : typeof params.path === "string" ? params.path : undefined;
      const command = typeof params.command === "string" ? params.command : undefined;
      emit({
        type: "step",
        step: {
          kind: command ? "command" : filePath ? "file-write" : "tool-call",
          title: command ? `Run: ${command.slice(0, 120)}` : filePath ? `${tool} ${filePath}` : tool,
          detail: JSON.stringify(params).slice(0, 2_000),
          tool,
          path: filePath,
          status: "running",
        },
      });
      break;
    }
    case "tool_result": {
      const status = String(value.status ?? "success");
      emit({
        type: "step",
        step: {
          kind: "tool-result",
          title: status === "success" ? "Tool result" : "Tool failed",
          detail: String(value.output ?? "").slice(0, 4_000),
          status: status === "success" ? "done" : "error",
        },
      });
      break;
    }
    case "result": {
      const stats = (value.stats ?? {}) as Record<string, unknown>;
      const tokens = (stats.tokens ?? stats) as Record<string, unknown>;
      emit({
        type: "usage",
        usage: {
          inputTokens: Number(tokens.input ?? tokens.input_tokens ?? 0),
          outputTokens: Number(tokens.output ?? tokens.output_tokens ?? 0),
          cachedTokens: Number(tokens.cached ?? 0),
          durationMs: Number(stats.duration_ms ?? stats.durationMs ?? 0),
        },
      });
      if (value.status && value.status !== "success") {
        emit({ type: "error", message: String(value.error ?? value.status) });
      }
      break;
    }
    case "error":
      emit({ type: "error", message: String(value.message ?? value.error ?? "Gemini error") });
      break;
    default:
      break;
  }
}

const geminiModelsCache = new Map<string, { at: number; models: ModelOption[] }>();

export async function listGeminiModels(signal?: AbortSignal): Promise<ModelOption[]> {
  const base: ModelOption[] = [...GEMINI_MODELS];
  const binary = await findBinary("gemini", signal);
  if (!binary) return base;
  const cached = geminiModelsCache.get(binary);
  if (cached && Date.now() - cached.at < 60_000) return cached.models;
  const result = await spawnLines({
    command: binary,
    args: ["--list-models"],
    cwd: process.cwd(),
    env: { ...process.env, NO_COLOR: "1" },
    signal: signal ?? new AbortController().signal,
    onLine: () => undefined,
    onStderr: () => undefined,
  }).catch(() => null);
  if (!result) return base;
  const seen = new Set(base.map((m) => m.id.toLowerCase()));
  for (const raw of result.stdout.split(/\r?\n/)) {
    const line = raw.trim();
    const match = line.match(/^([a-z0-9][a-z0-9.-]+)\s+\(/i);
    if (!match?.[1]) continue;
    const id = match[1];
    if (seen.has(id.toLowerCase())) continue;
    seen.add(id.toLowerCase());
    base.unshift({
      provider: "gemini",
      id,
      name: id.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      free: /flash|auto|gemma/i.test(id),
      openSource: /gemma/i.test(id),
    });
  }
  geminiModelsCache.set(binary, { at: Date.now(), models: base });
  return base;
}