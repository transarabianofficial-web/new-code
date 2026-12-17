import type { ProviderId } from "@opencrew/contracts";
import { safeJsonParse } from "../util";
import { findBinary } from "./cli-utils";
import { writeClaudeMcpConfig } from "./mcp-config";
import { assertSafeProviderExtraArgs } from "./provider-safety";
import { spawnLines } from "./spawn";
import type { ParsedEvent, ProviderAdapter, RunContext, RunResult } from "./types";

/** Claude Code adapter: `claude -p --output-format stream-json --verbose`. */
export class ClaudeAdapter implements ProviderAdapter {
  readonly id: ProviderId = "claude";

  async detect(signal?: AbortSignal) {
    const path = await findBinary("claude", signal);
    if (!path) return { installed: false, detail: "claude not found. Install: npm install -g @anthropic-ai/claude-code" };
    const result = await spawnLines({
      command: path,
      args: ["--version"],
      cwd: process.cwd(),
      env: { ...process.env, NO_COLOR: "1" },
      signal: signal ?? new AbortController().signal,
      onLine: () => undefined,
      onStderr: () => undefined,
    }).catch(() => null);
    const versionText = result ? `${result.stdout}\n${result.stderr}`.trim() : "";
    const version = versionText.match(/(\d+\.\d+\.\d+(?:[-+][\w.-]+)?)/)?.[1] ?? (versionText.split(/\r?\n/)[0]?.slice(0, 40) || undefined);
    return { installed: true, version, path };
  }

  async run(ctx: RunContext): Promise<RunResult> {
    assertSafeProviderExtraArgs("Claude Code", ctx.agent.extraArgs);
    const runAttempt = async (resumeId?: string): Promise<RunResult> => {
      const args = ["-p", "--output-format", "stream-json", "--verbose", "--permission-mode", "default"];
      let model = ctx.agent.model;
      const extraEnv: Record<string, string> = {};
      if (model.startsWith("ollama/")) {
        model = model.slice("ollama/".length);
        extraEnv.ANTHROPIC_BASE_URL = (ctx.env.OLLAMA_URL ?? "http://127.0.0.1:11434").replace(/\/v1\/?$/, "");
        extraEnv.ANTHROPIC_AUTH_TOKEN = "ollama";
      } else if (model.startsWith("openrouter/")) {
        model = model.slice("openrouter/".length);
        extraEnv.ANTHROPIC_BASE_URL = "https://openrouter.ai/api";
        if (ctx.env.OPENROUTER_API_KEY) extraEnv.ANTHROPIC_AUTH_TOKEN = ctx.env.OPENROUTER_API_KEY;
      }
      if (model) args.push("--model", model);
      if (resumeId) args.push("--resume", resumeId);
      if (ctx.mcpServers.length > 0) {
        const mcpConfig = await writeClaudeMcpConfig(ctx.mcpServers, ctx.agent.id, ctx.env.OPENCREW_DATA_DIR);
        if (mcpConfig) args.push("--mcp-config", mcpConfig, "--strict-mcp-config");
      }
      args.push(...ctx.agent.extraArgs);

      let text = "";
      let sessionId: string | undefined;
      let usage: RunResult["usage"];
      let lastError = "";
      let providerError: string | undefined;

      const emit = (event: ParsedEvent) => {
        switch (event.type) {
          case "text":
            text += event.text;
            ctx.onText(text);
            break;
          case "thinking":
            ctx.onStep({ id: `t_${Math.random().toString(36).slice(2, 9)}`, kind: "thinking", title: "Thinking", detail: event.text.slice(0, 4_000), status: "done", startedAt: new Date().toISOString(), turn: 1 });
            break;
          case "step":
            ctx.onStep({ ...event.step, id: `s_${Math.random().toString(36).slice(2, 9)}`, startedAt: new Date().toISOString(), turn: 1 });
            break;
          case "session":
            sessionId = event.sessionId;
            ctx.onSessionId(event.sessionId);
            break;
          case "usage":
            usage = { inputTokens: event.usage.inputTokens ?? 0, outputTokens: event.usage.outputTokens ?? 0, cachedTokens: event.usage.cachedTokens ?? 0, costUsd: event.usage.costUsd ?? 0, durationMs: event.usage.durationMs ?? 0, model: ctx.agent.model, provider: "claude" };
            ctx.onUsage(usage);
            break;
          case "error":
            providerError = event.message || "Provider reported an error";
            lastError = providerError;
            break;
          default:
            break;
        }
      };

      const result = await spawnLines({
        command: "claude",
        args,
        cwd: ctx.cwd,
        env: { ...ctx.env, ...extraEnv, NO_COLOR: "1" },
        stdin: ctx.prompt,
        signal: ctx.signal,
        onLine: (line) => { ctx.onLog(line); parseClaudeLine(line, emit); },
        onStderr: (line) => { ctx.onLog(line); if (/error|failed|no conversation found/i.test(line)) lastError ||= line.slice(0, 500); },
      });

      if (!text && result.exitCode !== 0) text = lastError || result.stderr.slice(-2_000);
      return { text: text.trim(), sessionId, usage, stoppedEarly: /\?\s*$/.test(text.trim().slice(-300)), stopReason: lastError || undefined, providerError, exitCode: result.exitCode };
    };

    const first = await runAttempt(ctx.sessionId);
    // A message about a missing session is not proof that the CLI performed no
    // work. Never replay a prompt automatically after it has been sent.
    if (
      ctx.sessionId &&
      (first.exitCode !== 0 || Boolean(first.providerError)) &&
      /no conversation found|session.*not found/i.test(`${first.stopReason ?? ""}\n${first.text}`)
    ) {
      ctx.onSessionId("");
      return {
        ...first,
        sessionId: "",
        stopReason: `${first.stopReason ? `${first.stopReason} ` : ""}The session could not be resumed; the request was not replayed. Inspect partial work and external effects before explicitly retrying.`,
        providerError: `${first.providerError || first.stopReason || "Session not found."} The request was not replayed. Inspect partial work and external effects before explicitly retrying.`,
      };
    }
    return first;
  }
}

export function parseClaudeLine(line: string, emit: (event: ParsedEvent) => void): void {
  const value = safeJsonParse<Record<string, unknown>>(line.trim());
  if (!value) {
    if (line.trim() && !line.trim().startsWith("{")) emit({ type: "text", text: `${line}\n` });
    return;
  }
  const type = String(value.type ?? "");
  if (type === "system" && value.subtype === "init" && typeof value.session_id === "string") {
    emit({ type: "session", sessionId: value.session_id });
    return;
  }
  if (type === "assistant") {
    const message = (value.message ?? {}) as Record<string, unknown>;
    const content = Array.isArray(message.content) ? message.content : [];
    for (const block of content as Record<string, unknown>[]) {
      if (block.type === "text" && typeof block.text === "string") emit({ type: "text", text: block.text });
      else if (block.type === "thinking" && typeof block.thinking === "string") emit({ type: "thinking", text: block.thinking });
      else if (block.type === "tool_use") {
        const input = (block.input ?? {}) as Record<string, unknown>;
        const filePath = typeof input.file_path === "string" ? input.file_path : undefined;
        const command = typeof input.command === "string" ? input.command : undefined;
        emit({ type: "step", step: { kind: command ? "command" : filePath ? "file-write" : "tool-call", title: String(block.name ?? "tool"), detail: JSON.stringify(input).slice(0, 2_000), tool: String(block.name ?? "tool"), path: filePath, status: "running" } });
      }
    }
    return;
  }
  if (type === "user") {
    const message = (value.message ?? {}) as Record<string, unknown>;
    const content = Array.isArray(message.content) ? message.content : [];
    for (const block of content as Record<string, unknown>[]) {
      if (block.type === "tool_result") {
        emit({ type: "step", step: { kind: "tool-result", title: "Tool result", detail: String(block.content ?? "").slice(0, 4_000), status: block.is_error ? "error" : "done" } });
      }
    }
    return;
  }
  if (type === "result") {
    const usage = (value.usage ?? {}) as Record<string, unknown>;
    emit({ type: "usage", usage: { inputTokens: Number(usage.input_tokens ?? 0), outputTokens: Number(usage.output_tokens ?? 0), cachedTokens: Number(usage.cache_read_input_tokens ?? 0), costUsd: Number(value.total_cost_usd ?? 0), durationMs: Number(value.duration_ms ?? 0) } });
    if (value.is_error) emit({ type: "error", message: String(value.result ?? "Claude error") });
  }
}