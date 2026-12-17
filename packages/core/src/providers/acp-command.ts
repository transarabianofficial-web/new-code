import { accessSync, constants, realpathSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

const ACP_PROFILES: Record<string, (args: readonly string[]) => boolean> = {
  qwen: (args) => args.length === 1 && args[0] === "--acp",
  goose: (args) => args.length === 1 && args[0] === "acp",
  "rea-agents": (args) => args.length === 1 && args[0] === "mcp",
};

const SAFE_ENV_KEYS = new Set(["LANG", "LC_ALL", "LC_CTYPE", "TERM"]);
const STATIC_BIN_DIRS = [
  "/usr/local/bin", "/usr/bin", "/bin", "/usr/local/sbin", "/usr/sbin", "/sbin",
  "/opt/homebrew/bin", "/opt/local/bin", "/nix/var/nix/profiles/default/bin",
] as const;

export interface ValidatedAcpCommand {
  command: string;
  args: string[];
}

/** Only expose the ACP launch profiles supported by the product; never accept paths or shell commands. */
export function validateAcpCommand(command: unknown, args: unknown): ValidatedAcpCommand {
  if (typeof command !== "string" || !command || command.length > 64 || /[\\/\0\s]/.test(command)) {
    throw new Error("ACP command must be a supported executable name, not a path or shell command.");
  }
  if (!Array.isArray(args) || args.length > 4 || args.some((arg) => typeof arg !== "string" || arg.length > 160 || /[\0\r\n]/.test(arg))) {
    throw new Error("ACP arguments are invalid or exceed the supported profile.");
  }
  const profile = ACP_PROFILES[command];
  if (!profile || !profile(args as string[])) {
    throw new Error("Unsupported ACP launch profile. Supported commands are qwen --acp, goose acp, or rea-agents mcp. Package-manager launchers such as npx are not allowed.");
  }
  return { command, args: [...args] as string[] };
}

function isWithin(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

function safeSearchDirectories(cwd: string): string[] {
  const home = homedir();
  const candidates = [
    dirname(resolve(process.execPath)),
    join(home, ".opencrew", "bin"),
    join(home, ".local", "bin"),
    join(home, ".bun", "bin"),
    join(home, ".npm-global", "bin"),
    join(home, ".nix-profile", "bin"),
    ...STATIC_BIN_DIRS,
  ];
  const dirs: string[] = [];
  const seen = new Set<string>();
  for (const value of candidates) {
    if (!value || !isAbsolute(value)) continue;
    try {
      const path = realpathSync(resolve(value));
      if (seen.has(path) || isWithin(cwd, path)) continue;
      if (path.split(sep).some((part) => part.toLowerCase() === "node_modules")) continue;
      const stat = statSync(path);
      if (!stat.isDirectory() || (stat.mode & 0o022) !== 0) continue;
      seen.add(path);
      dirs.push(path);
    } catch {
      // Missing and unsafe PATH entries are intentionally ignored.
    }
  }
  return dirs;
}

/** Resolve a bare, allowlisted command through non-world-writable trusted search directories. */
export function resolveAcpExecutable(command: string, cwd: string): { executable: string; path: string } {
  const safeCwd = resolve(cwd);
  const searchDirs = safeSearchDirectories(safeCwd);
  for (const directory of searchDirs) {
    const candidate = join(directory, command);
    try {
      const executable = realpathSync(candidate);
      const stat = statSync(executable);
      if (!stat.isFile() || (stat.mode & 0o022) !== 0) continue;
      if (isWithin(safeCwd, executable)) continue;
      accessSync(executable, constants.X_OK);
      return { executable, path: searchDirs.join(delimiter) };
    } catch {
      // Keep looking through the trusted PATH entries.
    }
  }
  throw new Error(`Supported ACP executable "${command}" was not found in a trusted, non-world-writable binary directory.`);
}

function safeEnvironmentValue(value: string | undefined, pattern: RegExp): string | undefined {
  if (typeof value !== "string" || value.length > 256 || !pattern.test(value)) return undefined;
  return value;
}

/** ACP commands never inherit the provider/runtime environment; only non-secret runtime basics survive. */
export function buildAcpEnvironment(input: {
  contextEnv?: NodeJS.ProcessEnv;
  configEnv?: Record<string, string>;
  cwd: string;
  safePath: string;
}): NodeJS.ProcessEnv {
  const source = { ...(input.contextEnv ?? {}), ...(input.configEnv ?? {}) };
  const env: NodeJS.ProcessEnv = {
    PATH: input.safePath,
    HOME: homedir(),
    TMPDIR: tmpdir(),
    TMP: tmpdir(),
    TEMP: tmpdir(),
    OPENCREW_WORKSPACE: input.cwd,
    NO_COLOR: "1",
  };
  for (const key of SAFE_ENV_KEYS) {
    const value = safeEnvironmentValue(source[key], /^[A-Za-z0-9._@+-]+$/);
    if (value !== undefined) env[key] = value;
  }
  const agentId = safeEnvironmentValue(input.contextEnv?.OPENCREW_AGENT_ID, /^[A-Za-z0-9._:-]+$/);
  if (agentId !== undefined) env.OPENCREW_AGENT_ID = agentId;
  return env;
}

export function resolveAcpInvocation(
  rawCommand: unknown,
  rawArgs: unknown,
  cwd: string,
): { executable: string; args: string[]; envPath: string } {
  const validated = validateAcpCommand(rawCommand, rawArgs);
  const resolved = resolveAcpExecutable(validated.command, cwd);
  return { executable: resolved.executable, args: validated.args, envPath: resolved.path };
}
