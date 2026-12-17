import type { ProviderId } from "@opencrew/contracts";
import { findBinary } from "./cli-utils";
import { assertSafeProviderExtraArgs } from "./provider-safety";
import { spawnLines } from "./spawn";
import type { ProviderAdapter, RunContext, RunResult } from "./types";

/** Grok CLI adapter (text mode). */
export class GrokAdapter implements ProviderAdapter {
  readonly id: ProviderId = "grok";

  async detect(signal?: AbortSignal) {
    const path = await findBinary("grok", signal);
    if (!path) return { installed: false, detail: "grok not found. Install: npm install -g @vibe-kit/grok-cli" };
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
    assertSafeProviderExtraArgs("Grok CLI", ctx.agent.extraArgs);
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