import type { ProviderId } from "@opencrew/contracts";
import { parseGeminiLine } from "./gemini";
import { writeQwenSettings } from "./mcp-config";
import { findBinary } from "./cli-utils";
import { assertSafeProviderExtraArgs } from "./provider-safety";
import { spawnLines } from "./spawn";
import type { ParsedEvent, ProviderAdapter, RunContext, RunResult } from "./types";

/**
 * Qwen Code CLI adapter (`@qwen-code/qwen-code`, Apache-2.0 open-source CLI).
 * Supports free Qwen OAuth or OpenAI-compatible open-source endpoints while
 * leaving native tool approval enabled.
 */
export class QwenAdapter implements ProviderAdapter {
  readonly id: ProviderId = "qwen";

  async detect(signal?: AbortSignal) {
    const path = await findBinary("qwen", signal);
    if (!path) {
      return { installed: false, detail: "qwen not found. Install: npm install -g @qwen-code/qwen-code" };
    }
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
    assertSafeProviderExtraArgs("Qwen Code", ctx.agent.extraArgs);
    if (ctx.mcpServers.length > 0) {
      await writeQwenSettings(ctx.mcpServers, ctx.cwd).catch(() => undefined);
    }
    const args = ["--output-format", "stream-json", "--approval-mode", "default"];
    if (ctx.agent.model && ctx.agent.model !== "default") args.push("--model", ctx.agent.model);
    if (ctx.sessionId) args.push("--resume", ctx.sessionId);
    args.push(...ctx.agent.extraArgs);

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
            provider: "qwen",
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
      command: "qwen",
      args,
      cwd: ctx.cwd,
      env: { ...ctx.env, NO_COLOR: "1" },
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
