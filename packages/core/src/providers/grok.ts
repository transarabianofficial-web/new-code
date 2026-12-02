import type { ProviderId } from "@opencrew/contracts";
import { findBinary } from "./opencode";
import { spawnLines } from "./spawn";
import type { ProviderAdapter, RunContext, RunResult } from "./types";

/** Grok CLI adapter (text mode). */
export class GrokAdapter implements ProviderAdapter {
  readonly id: ProviderId = "grok";

  async detect(signal?: AbortSignal) {
    const path = await findBinary("grok", signal);
    if (!path) return { installed: false, detail: "grok not found on PATH" };
    return { installed: true, path };
  }

  async run(ctx: RunContext): Promise<RunResult> {
    const args = ["-p", ctx.prompt];
    if (ctx.agent.model) args.push("-m", ctx.agent.model);
    args.push(...ctx.agent.extraArgs);
    let text = "";
    const result = await spawnLines({
      command: "grok",
      args,
      cwd: ctx.cwd,
      env: { ...ctx.env, NO_COLOR: "1" },
      signal: ctx.signal,
      onLine: (line) => { text += `${line}\n`; ctx.onText(text); },
      onStderr: (line) => ctx.onLog(line),
    });
    return { text: text.trim(), exitCode: result.exitCode, stoppedEarly: /\?\s*$/.test(text.trim().slice(-300)) };
  }
}