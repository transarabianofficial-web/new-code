import type { ProviderId } from "@opencrew/contracts";
import { safeJsonParse } from "../util";
import { findBinary } from "./cli-utils";
import { codexMcpArgs } from "./mcp-config";
import { assertSafeProviderExtraArgs } from "./provider-safety";
import { spawnLines } from "./spawn";
import type { ParsedEvent, ProviderAdapter, RunContext, RunResult } from "./types";

/**
 * Codex CLI adapter using `codex exec --json`.
 * Codex emits JSONL events: thread.started, turn.started, item.completed, turn.completed.
 */
export class CodexAdapter implements ProviderAdapter {
  readonly id: ProviderId = "codex";

  async detect(signal?: AbortSignal) {
    const path = await findBinary("codex", signal);
    if (!path) return { installed: false, detail: "codex not found. Install: npm install -g @openai/codex" };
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
    assertSafeProviderExtraArgs("Codex", ctx.agent.extraArgs);
    const args = ["exec", "--json", "--skip-git-repo-check", "--sandbox", "workspace-write", "--ask-for-approval", "on-request"];
    let model = ctx.agent.model;
    if (model.startsWith("ollama/")) {
      model = model.slice("ollama/".length);
      args.push("--oss", "--local-provider", "ollama");
    } else if (model.startsWith("lmstudio/")) {
      model = model.slice("lmstudio/".length);
      args.push("--oss", "--local-provider", "lmstudio");
    }
    if (model) args.push("--model", model);
    if (ctx.sessionId) args.push("resume", ctx.sessionId);
    args.push(...codexMcpArgs(ctx.mcpServers));
    args.push(...ctx.agent.extraArgs, ctx.prompt);

    let text = "";
    let sessionId: string | undefined;
    let usage: RunResult["usage"];
    let lastError = "";
    let providerError: string | undefined;

    const emit = (event: ParsedEvent) => {
      switch (event.type) {
        case "text": text += event.text; ctx.onText(text); break;
        case "thinking":
          ctx.onStep({ id: `t_${Math.random().toString(36).slice(2, 9)}`, kind: "thinking", title: "Reasoning", detail: event.text.slice(0, 4_000), status: "done", startedAt: new Date().toISOString(), turn: 1 });
          break;
        case "step":
          ctx.onStep({ ...event.step, id: `s_${Math.random().toString(36).slice(2, 9)}`, startedAt: new Date().toISOString(), turn: 1 });
          break;
        case "session": sessionId = event.sessionId; ctx.onSessionId(event.sessionId); break;
        case "usage":
          usage = { inputTokens: event.usage.inputTokens ?? 0, outputTokens: event.usage.outputTokens ?? 0, cachedTokens: event.usage.cachedTokens ?? 0, costUsd: 0, durationMs: event.usage.durationMs ?? 0, model: ctx.agent.model, provider: "codex" };
          ctx.onUsage(usage);
          break;
        case "error": providerError = event.message || "Provider reported an error"; lastError = providerError; break;
        default: break;
      }
    };

    const result = await spawnLines({
      command: "codex",
      args,
      cwd: ctx.cwd,
      env: { ...ctx.env, NO_COLOR: "1" },
      signal: ctx.signal,
      onLine: (line) => { ctx.onLog(line); parseCodexLine(line, emit); },
      onStderr: (line) => { ctx.onLog(line); if (/error|failed/i.test(line)) lastError ||= line.slice(0, 500); },
    });

    if (!text && result.exitCode !== 0) text = lastError || result.stderr.slice(-2_000);
    return { text: text.trim(), sessionId, usage, stoppedEarly: /\?\s*$/.test(text.trim().slice(-300)), stopReason: lastError || undefined, providerError, exitCode: result.exitCode };
  }
}

export function parseCodexLine(line: string, emit: (event: ParsedEvent) => void): void {
  const value = safeJsonParse<Record<string, unknown>>(line.trim());
  if (!value) {
    if (line.trim() && !line.trim().startsWith("{")) emit({ type: "text", text: `${line}\n` });
    return;
  }
  const type = String(value.type ?? "");
  if (type === "thread.started" && typeof value.thread_id === "string") {
    emit({ type: "session", sessionId: value.thread_id });
    return;
  }
  if (type === "turn.completed") {
    const usage = (value.usage ?? {}) as Record<string, unknown>;
    emit({ type: "usage", usage: { inputTokens: Number(usage.input_tokens ?? 0), outputTokens: Number(usage.output_tokens ?? 0), cachedTokens: Number(usage.cached_input_tokens ?? 0) } });
    return;
  }
  if (type === "turn.failed" || type === "error") {
    const error = (value.error ?? value) as Record<string, unknown>;
    const message = String(error.message ?? "Codex error");
    if (type === "turn.failed") emit({ type: "error", message });
    else emit({ type: "step", step: { kind: "error", title: "Codex reported an error", detail: message, status: "error" } });
    return;
  }
  if (type === "item.completed" || type === "item.updated" || type === "item.started") {
    const item = (value.item ?? {}) as Record<string, unknown>;
    const itemType = String(item.type ?? "");
    const status = type === "item.started" ? "running" : "done";
    if (itemType === "agent_message" && typeof item.text === "string") {
      if (type === "item.completed") emit({ type: "text", text: item.text });
    } else if (itemType === "reasoning" && typeof item.text === "string") {
      emit({ type: "thinking", text: item.text });
    } else if (itemType === "command_execution") {
      emit({ type: "step", step: { kind: "command", title: `Run: ${String(item.command ?? "").slice(0, 120)}`, detail: String(item.aggregated_output ?? "").slice(0, 4_000), tool: "shell", status } });
    } else if (itemType === "file_change") {
      const changes = Array.isArray(item.changes) ? item.changes : [];
      for (const change of changes as Record<string, unknown>[]) {
        emit({ type: "step", step: { kind: "file-write", title: `${String(change.kind ?? "edit")}: ${String(change.path ?? "")}`, path: String(change.path ?? ""), tool: "apply_patch", status } });
      }
    } else if (itemType === "mcp_tool_call") {
      emit({ type: "step", step: { kind: "tool-call", title: `${String(item.server ?? "")}.${String(item.tool ?? "")}`, detail: JSON.stringify(item.arguments ?? {}).slice(0, 2_000), tool: String(item.tool ?? "mcp"), status } });
    } else if (itemType === "web_search") {
      emit({ type: "step", step: { kind: "search", title: `Search: ${String(item.query ?? "")}`, tool: "web_search", status } });
    } else if (itemType === "todo_list") {
      emit({ type: "step", step: { kind: "thinking", title: "Plan updated", detail: JSON.stringify(item.items ?? []).slice(0, 2_000), status } });
    }
  }
}