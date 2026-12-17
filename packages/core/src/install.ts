import { spawn } from "node:child_process";
import { chmod, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ProviderId } from "@opencrew/contracts";
import { getProvisionedOpenCodeBinary, provisionOpenCode } from "./providers/opencode-runtime";
import { mcpEnvironmentWithoutControlCredentials } from "./providers/mcp-config";

export interface CliInstallSpec {
  provider: ProviderId;
  /** npm package that ships the CLI. */
  npmPackage: string;
  /** Binary name on PATH. */
  binary: string;
  /** Fallback shell installer when npm global install is unavailable. */
  shellInstall?: string;
  docsUrl: string;
}

export const CLI_INSTALL_SPECS: CliInstallSpec[] = [
  { provider: "opencode", npmPackage: "opencode-ai", binary: "opencode", shellInstall: "curl -fsSL https://opencode.ai/install | bash", docsUrl: "https://opencode.ai/docs/" },
  { provider: "gemini", npmPackage: "@google/gemini-cli", binary: "gemini", docsUrl: "https://geminicli.com/docs/" },
  { provider: "claude", npmPackage: "@anthropic-ai/claude-code", binary: "claude", docsUrl: "https://docs.claude.com/en/docs/claude-code" },
  { provider: "codex", npmPackage: "@openai/codex", binary: "codex", docsUrl: "https://github.com/openai/codex" },
  { provider: "qwen", npmPackage: "@qwen-code/qwen-code", binary: "qwen", docsUrl: "https://github.com/QwenLM/qwen-code" },
  { provider: "grok", npmPackage: "@vibe-kit/grok-cli", binary: "grok", docsUrl: "https://github.com/vibe-kit/grok-cli" },
];

export interface InstallProgress {
  provider: ProviderId;
  phase: "queued" | "installing" | "verifying" | "done" | "error";
  message: string;
  percent: number;
  version?: string;
}

export function cliBinDir(): string {
  // User-writable bin dir so installs work without sudo.
  return join(homedir(), ".opencrew", "bin");
}

export function cliNodeModulesDir(): string {
  return join(homedir(), ".opencrew", "cli-node-modules");
}

export function findInstalledCli(binary: string): string | null {
  const pathEnv = process.env.PATH ?? "";
  const sep = process.platform === "win32" ? ";" : ":";
  const exts = process.platform === "win32" ? (process.env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";") : [""];
  for (const dir of pathEnv.split(sep).filter(Boolean)) {
    for (const ext of exts) {
      const candidate = join(dir, `${binary}${ext.toLowerCase()}`);
      if (existsSync(candidate)) return candidate;
      const upper = join(dir, `${binary}${ext}`);
      if (existsSync(upper)) return upper;
    }
  }
  if (binary === "opencode") {
    const provisioned = getProvisionedOpenCodeBinary();
    if (provisioned) return provisioned;
  }
  const dirs = [
    join(homedir(), ".opencrew", "bin"),
    join(homedir(), ".opencode", "bin"),
    join(homedir(), ".local", "bin"),
    join(homedir(), ".bun", "bin"),
    join(homedir(), ".npm-global", "bin"),
    "/usr/local/bin",
    "/opt/homebrew/bin",
  ];
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = join(dir, `${binary}${ext.toLowerCase()}`);
      if (existsSync(candidate)) return candidate;
      const upper = join(dir, `${binary}${ext}`);
      if (existsSync(upper)) return upper;
    }
  }
  return null;
}

export async function detectCli(binary: string, signal?: AbortSignal): Promise<{ installed: boolean; version?: string; path?: string }> {
  const path = findInstalledCli(binary);
  if (!path) return { installed: false };
  const result = await runCapture(path, ["--version"], { signal, timeoutMs: 15_000 }).catch(() => null);
  if (!result) return { installed: true, path };
  const text = `${result.stdout}\n${result.stderr}`.trim();
  const version = text.match(/(\d+\.\d+\.\d+(?:[-+][\w.-]+)?)/)?.[1] ?? text.split(/\r?\n/)[0]?.slice(0, 60);
  return { installed: true, version, path };
}

/**
 * Install a provider CLI into ~/.opencrew so no sudo is needed, then expose a shim in
 * ~/.opencrew/bin. Falls back to a global npm install when the prefix install is unavailable.
 */
export async function installCli(
  spec: CliInstallSpec,
  onProgress: (progress: InstallProgress) => void,
  signal?: AbortSignal,
): Promise<{ ok: boolean; version?: string; error?: string }> {
  const report = (phase: InstallProgress["phase"], message: string, percent: number, version?: string) =>
    onProgress({ provider: spec.provider, phase, message, percent, version });

  const already = await detectCli(spec.binary, signal);
  if (already.installed) {
    report("done", `${spec.binary} ${already.version ?? ""} already installed`, 100, already.version);
    return { ok: true, version: already.version };
  }

  // Prefer OpenCrew's digest-verified standalone OpenCode runtime. Fall back to
  // the package install path if the release cannot be provisioned on this platform.
  if (spec.provider === "opencode") {
    try {
      const result = await provisionOpenCode({
        signal,
        onProgress: (progress) => report(progress.phase, progress.message, progress.percent),
      });
      report("done", `OpenCode ${result.version} ready (${result.binPath})`, 100, result.version);
      return { ok: true, version: result.version };
    } catch {
      report("installing", "Falling back to npm install for opencode-ai…", 20);
    }
  }

  const binDir = cliBinDir();
  const modulesDir = cliNodeModulesDir();
  await mkdir(binDir, { recursive: true });
  await mkdir(modulesDir, { recursive: true });

  report("installing", `Installing ${spec.npmPackage} from npm...`, 15);

  // Install into a private prefix so the app never needs root and never conflicts with
  // a user's global npm tree.
  const npmArgs = [
    "install",
    "--prefix",
    modulesDir,
    "--no-audit",
    "--no-fund",
    "--omit=dev",
    "--no-package-lock",
    "--install-links=false",
    `${spec.npmPackage}@latest`,
  ];
  const npmResult = await runCapture("npm", npmArgs, {
    signal,
    timeoutMs: 600_000,
    onLine: (line) => report("installing", line.slice(0, 300), 45),
  }).catch((error) => ({ code: 1, stdout: "", stderr: error instanceof Error ? error.message : String(error) }));

  if (npmResult.code !== 0) {
    const detail = npmResult.stderr.slice(-1_500) || `npm exited with ${npmResult.code}`;
    report("error", `Install failed: ${detail}`, 100);
    return { ok: false, error: detail };
  }

  report("verifying", "Linking CLI into ~/.opencrew/bin...", 80);
  const linked = await linkPackageBin(modulesDir, spec.binary, binDir).catch(() => false);

  // The private prefix may not expose the platform binary, so also try a global install
  // as a fallback (works when the user has permission, e.g. nvm-managed Node).
  let detected = await detectCli(spec.binary, signal);
  if (!detected.installed) {
    report("installing", "Trying global npm install...", 85);
    await runCapture("npm", ["install", "-g", "--no-audit", "--no-fund", `${spec.npmPackage}@latest`], {
      signal,
      timeoutMs: 600_000,
      onLine: (line) => report("installing", line.slice(0, 300), 90),
    }).catch(() => null);
    detected = await detectCli(spec.binary, signal);
  }

  if (!detected.installed && spec.shellInstall) {
    report("installing", `Running ${spec.shellInstall}`, 92);
    await runCapture("bash", ["-lc", spec.shellInstall], { signal, timeoutMs: 600_000 }).catch(() => null);
    detected = await detectCli(spec.binary, signal);
  }

  if (!detected.installed) {
    const error = `${spec.binary} was installed but is not on PATH. Add ${binDir} to PATH, or run: npm install -g ${spec.npmPackage}`;
    report("error", error, 100);
    return { ok: false, error };
  }

  report("done", `${spec.binary} ${detected.version ?? ""} installed${linked ? "" : ""}`, 100, detected.version);
  return { ok: true, version: detected.version };
}

async function linkPackageBin(modulesDir: string, binary: string, binDir: string): Promise<boolean> {
  const pkgBin = join(modulesDir, "node_modules", ".bin", binary);
  const direct = join(modulesDir, "node_modules", binary, "bin", `${binary}.js`);
  const target = existsSync(pkgBin) ? pkgBin : existsSync(direct) ? direct : null;
  if (!target) return false;
  const shim = join(binDir, binary);
  const script = `#!/bin/sh\nexec node "${target}" "$@"\n`;
  await writeFile(shim, script, "utf8");
  await chmod(shim, 0o755);
  return true;
}

interface CaptureOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  onLine?: (line: string) => void;
}

function runCapture(
  command: string,
  args: string[],
  options: CaptureOptions = {},
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env: mcpEnvironmentWithoutControlCredentials({ ...process.env, NO_COLOR: "1", npm_config_update_notifier: "false" }),
      stdio: ["ignore", "pipe", "pipe"],
      shell: process.platform === "win32",
    });
    let stdout = "";
    let stderr = "";
    let outBuf = "";
    let errBuf = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`${command} timed out`));
    }, options.timeoutMs ?? 120_000);

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
      outBuf += chunk;
      const lines = outBuf.split(/\r?\n/);
      outBuf = lines.pop() ?? "";
      for (const line of lines) if (line.trim()) options.onLine?.(line.trim());
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
      errBuf += chunk;
      const lines = errBuf.split(/\r?\n/);
      errBuf = lines.pop() ?? "";
      for (const line of lines) if (line.trim()) options.onLine?.(line.trim());
    });
    const onAbort = () => child.kill("SIGTERM");
    options.signal?.addEventListener("abort", onAbort, { once: true });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onAbort);
      resolve({ code, stdout, stderr });
    });
  });
}

export async function installAllClis(
  onProgress: (progress: InstallProgress) => void,
  signal?: AbortSignal,
): Promise<Record<string, { ok: boolean; version?: string; error?: string }>> {
  const results: Record<string, { ok: boolean; version?: string; error?: string }> = {};
  for (const spec of CLI_INSTALL_SPECS) {
    if (signal?.aborted) break;
    results[spec.provider] = await installCli(spec, onProgress, signal).catch((error) => ({
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    }));
  }
  return results;
}
