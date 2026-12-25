import { createRequire } from "node:module";
import type { ChildProcess, spawn as NodeSpawn } from "node:child_process";
import type { ParsedEvent } from "./types";

// cross-spawn resolves Windows .cmd shims while escaping each argument instead of
// handing user prompts and extra CLI arguments directly to a shell.
export const crossSpawn = createRequire(import.meta.url)("cross-spawn") as typeof NodeSpawn;

/** Stop a process and, on Windows, any children started by a .cmd/.bat shim. */
export function killProcessTree(child: ChildProcess, signal: NodeJS.Signals): void {
  if (child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === "win32" && child.pid) {
    try {
      const systemRoot = process.env.SystemRoot ?? process.env.WINDIR;
      const taskkill = systemRoot ? `${systemRoot}\\System32\\taskkill.exe` : "taskkill";
      const killer = crossSpawn(taskkill, ["/PID", String(child.pid), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true,
      });
      const fallback = () => { if (!child.killed) child.kill(signal); };
      killer.once("error", fallback);
      killer.once("close", (code) => { if (code !== 0) fallback(); });
      killer.unref();
      return;
    } catch {
      // Fall through to terminating the direct child if taskkill is unavailable.
    }
  }
  child.kill(signal);
}

export interface SpawnOptions {
  command: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  stdin?: string;
  signal: AbortSignal;
  onLine: (line: string) => void;
  onStderr: (line: string) => void;
}

export interface SpawnResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

/** Line-buffered child process runner with abort support. */
export function spawnLines(options: SpawnOptions): Promise<SpawnResult> {
  return new Promise((resolve) => {
    let child;
    try {
      child = crossSpawn(options.command, options.args, {
        cwd: options.cwd,
        env: options.env,
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });
    } catch (error) {
      options.onStderr(error instanceof Error ? error.message : String(error));
      resolve({ exitCode: 127, stdout: "", stderr: String(error), timedOut: false });
      return;
    }

    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let outBuffer = "";
    let errBuffer = "";

    const flush = (buffer: string, onLine: (line: string) => void): string => {
      const lines = buffer.split(/\r?\n/);
      const rest = lines.pop() ?? "";
      for (const line of lines) if (line.trim()) onLine(line);
      return rest;
    };

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
      outBuffer = flush(outBuffer + chunk, options.onLine);
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
      errBuffer = flush(errBuffer + chunk, options.onStderr);
    });

    let forceKillTimer: NodeJS.Timeout | undefined;
    const onAbort = () => {
      timedOut = true;
      killProcessTree(child, "SIGTERM");
      forceKillTimer = setTimeout(() => killProcessTree(child, "SIGKILL"), 2_000);
      forceKillTimer.unref();
    };
    child.on("error", (error) => {
      options.onStderr(error.message);
    });
    child.on("close", (code) => {
      if (forceKillTimer) clearTimeout(forceKillTimer);
      options.signal.removeEventListener("abort", onAbort);
      if (outBuffer.trim()) options.onLine(outBuffer.trim());
      if (errBuffer.trim()) options.onStderr(errBuffer.trim());
      resolve({ exitCode: code, stdout, stderr, timedOut });
    });

    if (options.signal.aborted) onAbort();
    else options.signal.addEventListener("abort", onAbort, { once: true });

    if (options.stdin !== undefined) {
      child.stdin.write(options.stdin);
    }
    child.stdin.end();
  });
}

export function parseJsonLines(line: string, emit: (event: ParsedEvent) => void): boolean {
  const trimmed = line.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return false;
  try {
    const value = JSON.parse(trimmed);
    emit({ type: "step", step: { kind: "tool-result", title: "event", detail: JSON.stringify(value).slice(0, 2_000), status: "done" } });
    return true;
  } catch {
    return false;
  }
}