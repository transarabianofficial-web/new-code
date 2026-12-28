import { existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import type { ModelOption, ProviderId } from "@opencrew/contracts";
import { OPENCODE_ACP_MODELS, OPENCODE_FREE_MODELS, isFreeOpencodeModelName, providerDescriptor } from "@opencrew/contracts";
import { dataPaths } from "../paths";
import { secureRoot } from "../secure-fs";
import { safeJsonParse } from "../util";
import { spawnLines } from "./spawn";
import {
  getOpenCodeAcpConnection,
  hashConfig,
} from "./opencode-acp";
import {
  getProvisionedOpenCodeBinary,
  OPENCODE_PINNED_VERSION,
  provisionOpenCode,
} from "./opencode-runtime";
import type { CliInvocation, ParsedEvent, ProviderAdapter, RunContext, RunResult } from "./types";

const acpSupportCache = new Map<string, boolean>();
const openCodeVersionCache = new Map<string, { fingerprint: string; version?: string }>();

/**
 * OpenCode adapter.
 *
 * Uses `opencode run --format json` which streams raw JSON events. Free models need no
 * account, so OpenCode is the zero-setup default provider. We also materialize an isolated
 * OPENCODE_CONFIG so OpenCrew's MCP servers and instructions don't clobber a user's own
 * ~/.config/opencode, while auth still resolves from the normal OpenCode data dir.
 */
export class OpenCodeAdapter implements ProviderAdapter {
  readonly id: ProviderId = "opencode";

  async detect(signal?: AbortSignal): Promise<{ installed: boolean; version?: string; path?: string; detail?: string }> {
    const path = await findBinary("opencode", signal);
    if (!path) {
      return {
        installed: false,
        detail: `No runnable opencode CLI found on PATH or in the runtime cache (${OPENCODE_PINNED_VERSION}). Click Install / Provision v2.4.4 in Settings → Agent CLIs.`,
      };
    }
    const version = await readVersion(path, signal);
    if (!version) {
      return { installed: false, path, detail: `OpenCode at ${path} did not return a valid version from --version.` };
    }
    const mode = acpSupportCache.get(path) === false ? "cli" : "acp";
    return { installed: true, version, path, detail: `OpenCode ${version} (${mode})` };
  }

  async invocation(ctx: RunContext): Promise<CliInvocation> {
    const binary = (await findBinary("opencode", ctx.signal)) ?? "opencode";
    const args = ["run", "--format", "json", "--model", ctx.agent.model];
    if (ctx.sessionId) args.push("--session", ctx.sessionId);
    if (ctx.agent.autoApprove) args.push("--auto");
    if (ctx.agent.reasoningEffort) args.push("--variant", ctx.agent.reasoningEffort);
    args.push(...ctx.agent.extraArgs);
    const promptViaStdin =
      process.platform === "win32" &&
      /\.(?:cmd|bat)$/i.test(binary) &&
      /[\r\n]/.test(ctx.prompt);
    if (!promptViaStdin) args.push(ctx.prompt);
    return {
      command: binary,
      args,
      ...(promptViaStdin ? { stdin: ctx.prompt } : {}),
      parseLine: (line, emit) => parseOpenCodeLine(line, emit),
      parseFinal: (stdout, emit) => parseOpenCodeFinal(stdout, emit),
    };
  }

  async run(ctx: RunContext): Promise<RunResult> {
    let binary = await findBinary("opencode", ctx.signal);
    if (!binary && process.env.OPENCREW_OPENCODE_AUTO_PROVISION === "1") {
      const provisioned = await provisionOpenCode({ signal: ctx.signal }).catch(() => null);
      binary = provisioned?.binPath ?? null;
    }

    // Keep generated provider configs isolated per agent workspace and outside the
    // user's own OpenCode config. Copilot's throwaway planner config stays in its temp cwd.
    const configId = hashConfig({ agentId: ctx.agent.id, workspace: resolve(ctx.cwd) });
    const configDir = ctx.toolPolicy === "deny"
      ? resolve(ctx.cwd)
      : join(dataPaths().root, "provider-config", "opencode", configId);
    const configObj = buildOpenCodeConfig(ctx, ctx.mcpServers);
    const configPath = join(configDir, "opencode.json");
    const configFs = ctx.toolPolicy === "deny"
      ? secureRoot(dirname(configDir))
      : secureRoot(dataPaths().root);
    const configLocalPath = ctx.toolPolicy === "deny"
      ? join(basename(configDir), "opencode.json")
      : join("provider-config", "opencode", configId, "opencode.json");
    await configFs.writeFile(configLocalPath, JSON.stringify(configObj, null, 2), { mode: 0o600 });

    const env = {
      ...ctx.env,
      OPENCODE_CONFIG: configPath,
      NO_COLOR: "1",
      TERM: "dumb",
      // Free models need no login. Keep OpenCode's own data dir so a user's existing
      // provider logins still work. Do not set CI: OpenCode treats it as a signal to
      // change retry behavior, which slows down real runs.
      OPENCODE_DISABLE_AUTOUPDATE: "1",
    };

    const forceCli =
      ctx.toolPolicy === "deny" ||
      process.env.OPENCREW_OPENCODE_TRANSPORT === "cli" ||
      ctx.agent.extraArgs.length > 0 ||
      Boolean(ctx.agent.reasoningEffort);

    // Primary OpenCrew persistent `opencode acp` JSON-RPC bridge for free OpenCode models
    // and configured external/local provider routes. Falls back to `opencode run --format json`
    // for mock/CLI-only binaries or when custom CLI flags require the CLI transport.
    if (binary && !forceCli && acpSupportCache.get(binary) !== false) {
      try {
        const route = parseOpenCodeModelRoute(ctx.agent.model ?? "");
        const routeApiKeyEnv = route ? providerDescriptor(route.provider).apiKeyEnv : undefined;
        const conn = getOpenCodeAcpConnection({
          binary,
          cwd: ctx.cwd,
          configPath,
          configHash: hashConfig({
            config: configObj,
            routeCredential: routeApiKeyEnv ? ctx.env[routeApiKeyEnv] : undefined,
          }),
          env,
        });
        const acpResult = await conn.prompt(ctx, ctx.mcpServers);
        acpSupportCache.set(binary, true);
        return acpResult;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/exited before initialize|opencode acp exited|timed out/i.test(msg)) {
          acpSupportCache.set(binary, false);
        } else if (ctx.signal.aborted) {
          throw err;
        } else {
          ctx.onLog(`ACP fallback to CLI (${msg})`);
        }
      }
    }

    const invocation = await this.invocation(ctx);

    let text = "";
    let sessionId: string | undefined;
    let usage: RunResult["usage"];
    let needsInput = false;
    let lastError = "";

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
            costUsd: event.usage.costUsd ?? 0,
            durationMs: event.usage.durationMs ?? 0,
            model: ctx.agent.model,
            provider: "opencode",
          };
          ctx.onUsage(usage);
          break;
        case "needs-input":
          needsInput = true;
          break;
        case "error":
          lastError = event.message;
          break;
      }
    };

    const result = await spawnLines({
      command: invocation.command,
      args: invocation.args,
      cwd: ctx.cwd,
      env,
      stdin: invocation.stdin,
      signal: ctx.signal,
      onLine: (line) => {
        ctx.onLog(line);
        invocation.parseLine?.(line, emit);
      },
      onStderr: (line) => {
        ctx.onLog(line);
        if (/error|failed|denied/i.test(line)) lastError ||= line.slice(0, 500);
      },
    });

    if (!text && result.stdout) {
      invocation.parseFinal?.(result.stdout, emit);
    }
    if (result.exitCode !== 0 && !lastError && result.stderr.trim()) {
      lastError = result.stderr.slice(-500);
    }
    if (!text && result.stderr && result.exitCode !== 0) {
      text = lastError || result.stderr.slice(-2_000);
    }

    return {
      text: text.trim(),
      sessionId,
      usage,
      needsInput,
      stoppedEarly: detectStoppedEarly(text),
      stopReason: lastError || undefined,
      exitCode: result.exitCode,
    };
  }
}

export async function findBinary(command: string, signal?: AbortSignal): Promise<string | null> {
  if (!command) return null;
  const pathEnv = process.env.PATH ?? "";
  const sep = process.platform === "win32" ? ";" : ":";
  const exts = process.platform === "win32" ? (process.env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";") : [""];
  const home = homedir();
  // Global/PATH binaries take priority when they are runnable; a broken shim must not
  // mask OpenCrew's SHA-256-verified pinned runtime or a valid user-local CLI.
  const provisioned = command === "opencode" ? getProvisionedOpenCodeBinary() : null;
  const extraDirs = [
    join(home, ".opencrew", "bin"),
    join(home, ".opencode", "bin"),
    join(home, ".local", "bin"),
    join(home, ".bun", "bin"),
    join(home, ".npm-global", "bin"),
  ];
  const usable = async (candidate: string) => command !== "opencode" || Boolean(await readVersion(candidate, signal));
  for (const dir of pathEnv.split(sep).filter(Boolean)) {
    for (const ext of exts) {
      const candidate = join(dir, `${command}${ext.toLowerCase()}`);
      if (existsSync(candidate) && await usable(candidate)) return candidate;
      const upper = join(dir, `${command}${ext}`);
      if (existsSync(upper) && await usable(upper)) return upper;
    }
  }
  if (provisioned && await usable(provisioned)) return provisioned;
  for (const dir of extraDirs) {
    for (const ext of exts) {
      const candidate = join(dir, `${command}${ext.toLowerCase()}`);
      if (existsSync(candidate) && await usable(candidate)) return candidate;
      const upper = join(dir, `${command}${ext}`);
      if (existsSync(upper) && await usable(upper)) return upper;
    }
  }
  return null;
}

function openCodeBinaryFingerprint(binary: string): string | undefined {
  try {
    const stat = statSync(binary);
    return `${stat.dev}:${stat.ino}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`;
  } catch {
    return undefined;
  }
}

async function readVersion(binary: string, signal?: AbortSignal): Promise<string | undefined> {
  const fingerprint = openCodeBinaryFingerprint(binary);
  if (fingerprint) {
    const cached = openCodeVersionCache.get(binary);
    if (cached?.fingerprint === fingerprint) return cached.version;
  }

  let version: string | undefined;
  try {
    const result = await spawnLines({
      command: binary,
      args: ["--version"],
      cwd: process.cwd(),
      env: { ...process.env, NO_COLOR: "1" },
      signal: signal ?? new AbortController().signal,
      onLine: () => undefined,
      onStderr: () => undefined,
    });
    if (result.exitCode === 0) {
      const output = result.stdout.trim();
      version = output.match(/(\d+\.\d+\.\d+(?:[-+][\w.-]+)?)/)?.[1];
    }
  } catch {
    version = undefined;
  }

  if (fingerprint && !signal?.aborted) openCodeVersionCache.set(binary, { fingerprint, version });
  return version;
}

export interface OpenCodeModelRoute {
  provider: ProviderId;
  model: string;
}

const OPEN_CODE_ROUTE_PROVIDERS = new Set<ProviderId>([
  "openrouter",
  "deepseek",
  "nvidia",
  "glm",
  "tokenrouter",
  "ollama",
  "lmstudio",
]);

/** Parse `provider/model` IDs that OpenCode should route through its configured providers. */
export function parseOpenCodeModelRoute(modelId: string): OpenCodeModelRoute | undefined {
  const separator = modelId.indexOf("/");
  if (separator <= 0) return undefined;
  const provider = modelId.slice(0, separator) as ProviderId;
  const model = modelId.slice(separator + 1).trim();
  return OPEN_CODE_ROUTE_PROVIDERS.has(provider) && model ? { provider, model } : undefined;
}

export function opencodeRouteCredential(
  modelId: string,
  candidateKey?: string,
): { envName: string; value: string } | undefined {
  const route = parseOpenCodeModelRoute(modelId);
  const envName = route ? providerDescriptor(route.provider).apiKeyEnv : undefined;
  const value = candidateKey?.trim();
  if (!envName || !value || value.startsWith("••••")) return undefined;
  return { envName, value };
}

export function buildOpenCodeConfig(
  ctx: RunContext,
  mcpServers: { id: string; name: string; transport: string; command?: string; args: string[]; url?: string; headers?: Record<string, string>; env: Record<string, string>; enabled: boolean }[] = [],
): Record<string, unknown> {
  const config: Record<string, unknown> = {
    $schema: "https://opencode.ai/config.json",
    model: ctx.agent.model,
    autoupdate: false,
    instructions: [ctx.instructionFile],
    ...(ctx.toolPolicy === "deny" ? { permission: { "*": "deny" } } : {}),
  };

  // OpenCode resolves provider API keys from the child-process environment. Keep only
  // `{env:...}` references in this generated config so credentials never land on disk.
  const providerConfig: Record<string, unknown> = {};
  const modelId = ctx.agent.model ?? "";
  const route = parseOpenCodeModelRoute(modelId);
  const envReference = (name: string) => `{env:${name}}`;

  if (route?.provider === "ollama") {
    providerConfig.ollama = {
      npm: "@ai-sdk/openai-compatible",
      name: "Ollama (Local OSS)",
      options: { baseURL: ctx.env.OLLAMA_URL ?? "http://127.0.0.1:11434/v1" },
      models: { [route.model]: { name: route.model } },
    };
  }
  if (route?.provider === "lmstudio") {
    providerConfig.lmstudio = {
      npm: "@ai-sdk/openai-compatible",
      name: "LM Studio (Local OSS)",
      options: { baseURL: ctx.env.LMSTUDIO_URL ?? "http://127.0.0.1:1234/v1" },
      models: { [route.model]: { name: route.model } },
    };
  }
  if (route?.provider === "openrouter") {
    const model = route.model;
    providerConfig.openrouter = {
      name: "OpenRouter",
      options: {
        baseURL: "https://openrouter.ai/api/v1",
        apiKey: envReference("OPENROUTER_API_KEY"),
      },
      models: { [model]: { name: model } },
    };
  }
  if (route?.provider === "deepseek") {
    providerConfig.deepseek = {
      name: "DeepSeek",
      options: { apiKey: envReference("DEEPSEEK_API_KEY") },
      models: { [route.model]: { name: route.model } },
    };
  }
  if (route?.provider === "nvidia") {
    providerConfig.nvidia = {
      npm: "@ai-sdk/openai-compatible",
      name: "NVIDIA NIM",
      options: {
        baseURL: "https://integrate.api.nvidia.com/v1",
        apiKey: envReference("NVIDIA_API_KEY"),
      },
      models: { [route.model]: { name: route.model } },
    };
  }
  if (route?.provider === "glm") {
    providerConfig.glm = {
      npm: "@ai-sdk/openai-compatible",
      name: "Zhipu GLM",
      options: {
        baseURL: ctx.env.GLM_BASE_URL ?? "https://open.bigmodel.cn/api/paas/v4",
        apiKey: envReference("GLM_API_KEY"),
      },
      models: { [route.model]: { name: route.model } },
    };
  }
  if (route?.provider === "tokenrouter") {
    providerConfig.tokenrouter = {
      npm: "@ai-sdk/openai-compatible",
      name: "TokenRouter",
      options: {
        baseURL: ctx.env.TOKENROUTER_BASE_URL ?? "https://api.tokenrouter.io/v1",
        apiKey: envReference("TOKENROUTER_API_KEY"),
      },
      models: { [route.model]: { name: route.model } },
    };
  }
  if (Object.keys(providerConfig).length > 0) config.provider = providerConfig;

  const attached = mcpServers.filter((server) => server.enabled && ctx.agent.mcpServers.includes(server.id));
  if (attached.length > 0) {
    const mcp: Record<string, unknown> = {};
    for (const server of attached) {
      if (server.transport === "stdio" && server.command) {
        mcp[server.name] = {
          type: "local",
          command: [server.command, ...server.args],
          environment: server.env,
          enabled: true,
        };
      } else if (server.url) {
        mcp[server.name] = {
          type: "remote",
          url: server.url,
          ...(server.headers && Object.keys(server.headers).length > 0 ? { headers: server.headers } : {}),
          enabled: true,
        };
      }
    }
    config.mcp = mcp;
  }
  return config;
}

export function parseOpenCodeLine(line: string, emit: (event: ParsedEvent) => void): void {
  const trimmed = line.trim();
  if (!trimmed) return;
  const value = safeJsonParse<Record<string, unknown>>(trimmed);
  if (!value) {
    // Plain text fallback (older OpenCode versions stream prose).
    if (!trimmed.startsWith("{")) emit({ type: "text", text: `${line}\n` });
    return;
  }
  const type = String(value.type ?? "");
  const props = (value.properties ?? value.part ?? value) as Record<string, unknown>;
  const part = (props.part ?? props) as Record<string, unknown>;

  switch (type) {
    case "text":
    case "message.part.updated": {
      const text = typeof part.text === "string" ? part.text : typeof props.text === "string" ? props.text : "";
      if (text) emit({ type: "text", text });
      const session = props.sessionID ?? props.sessionId ?? value.sessionID;
      if (typeof session === "string") emit({ type: "session", sessionId: session });
      break;
    }
    case "reasoning":
    case "thinking": {
      const text = typeof part.text === "string" ? part.text : typeof props.text === "string" ? props.text : "";
      if (text) emit({ type: "thinking", text });
      break;
    }
    case "tool_use":
    case "tool": {
      const tool = String(part.tool ?? props.tool ?? "tool");
      const state = (part.state ?? props.state ?? {}) as Record<string, unknown>;
      const input = (state.input ?? part.input ?? {}) as Record<string, unknown>;
      const status = String(state.status ?? "completed");
      const filePath = typeof input.filePath === "string" ? input.filePath : typeof input.path === "string" ? input.path : undefined;
      const command = typeof input.command === "string" ? input.command : undefined;
      emit({
        type: "step",
        step: {
          kind: toolKind(tool, command, filePath),
          title: toolTitle(tool, filePath, command),
          detail: truncateDetail(JSON.stringify(state.output ?? state.metadata ?? input)),
          tool,
          path: filePath,
          status: status === "error" ? "error" : status === "running" ? "running" : "done",
          diff: diffOf(state.metadata),
        },
      });
      break;
    }
    case "step_start":
      emit({ type: "step", step: { kind: "thinking", title: "Step started", status: "running" } });
      break;
    case "step_finish": {
      const usage = (part.tokens ?? props.tokens ?? {}) as Record<string, number>;
      const cost = typeof part.cost === "number" ? part.cost : 0;
      emit({
        type: "usage",
        usage: {
          inputTokens: Number(usage.input ?? 0),
          outputTokens: Number(usage.output ?? 0),
          cachedTokens: Number((usage.cache as Record<string, number> | undefined)?.read ?? 0),
          costUsd: cost,
        },
      });
      emit({ type: "step", step: { kind: "usage", title: "Step finished", detail: cost ? `$${cost.toFixed(4)}` : undefined, status: "done" } });
      break;
    }
    case "error": {
      const error = (value.error ?? props.error ?? {}) as Record<string, unknown>;
      const message = typeof error.message === "string" ? error.message : JSON.stringify(error).slice(0, 500);
      emit({ type: "error", message });
      break;
    }
    default:
      // Unknown event types are still surfaced as raw steps so nothing is hidden.
      if (process.env.OPENCREW_DEBUG_PROVIDER) {
        emit({ type: "step", step: { kind: "tool-result", title: type || "event", detail: JSON.stringify(value).slice(0, 1_500), status: "done" } });
      }
  }
}

export function parseOpenCodeFinal(stdout: string, emit: (event: ParsedEvent) => void): { text: string; sessionId?: string } {
  // `--format json` prints one JSON object per line. If line parsing already ran we only
  // get here when no text was produced (e.g. a single blob), so re-parse everything.
  let text = "";
  let sessionId: string | undefined;
  for (const line of stdout.split(/\r?\n/)) {
    const value = safeJsonParse<Record<string, unknown>>(line.trim());
    if (!value) continue;
    if (typeof value.sessionID === "string") sessionId = value.sessionID;
    if (value.type === "text") {
      const part = (value.part ?? value.properties ?? value) as Record<string, unknown>;
      if (typeof part.text === "string") text += part.text;
    }
  }
  if (text) emit({ type: "text", text });
  if (sessionId) emit({ type: "session", sessionId });
  return { text, sessionId };
}

export function detectStoppedEarly(text: string): boolean {
  const tail = text.trim().slice(-600).toLowerCase();
  if (!tail) return false;
  return (
    /\b(let me know|would you like me to|shall i|do you want me to|i can continue|next steps|want me to)\b/.test(tail) ||
    /\?\s*$/.test(tail)
  );
}

function toolKind(tool: string, command?: string, filePath?: string): "command" | "file-read" | "file-write" | "search" | "browser" | "tool-call" {
  const name = tool.toLowerCase();
  if (command || /bash|shell|exec|terminal/.test(name)) return "command";
  if (/read|view|cat|open/.test(name) && filePath) return "file-read";
  if (/write|edit|patch|create|replace/.test(name)) return "file-write";
  if (/search|grep|glob|find/.test(name)) return "search";
  if (/browser|web|fetch|navigate/.test(name)) return "browser";
  return "tool-call";
}

function toolTitle(tool: string, filePath?: string, command?: string): string {
  const name = tool.toLowerCase();
  if (command) return `Run: ${command.slice(0, 120)}`;
  if (filePath && /read|view|cat/.test(name)) return `Read ${filePath}`;
  if (filePath && /write|create/.test(name)) return `Write ${filePath}`;
  if (filePath) return `Edit ${filePath}`;
  return tool;
}

function truncateDetail(text: string): string {
  return text.length > 4_000 ? `${text.slice(0, 4_000)}…` : text;
}

function diffOf(metadata: unknown): { added: number; removed: number } | undefined {
  if (!metadata || typeof metadata !== "object") return undefined;
  const record = metadata as Record<string, unknown>;
  const added = Number(record.added ?? record.additions ?? 0);
  const removed = Number(record.removed ?? record.deletions ?? 0);
  if (!added && !removed) return undefined;
  return { added, removed };
}

const openCodeModelsCache = new Map<string, { at: number; models: ModelOption[] }>();

export async function listOpenCodeModels(signal?: AbortSignal): Promise<ModelOption[]> {
  const binary = await findBinary("opencode", signal);
  const catalog = [...OPENCODE_FREE_MODELS, ...OPENCODE_ACP_MODELS];
  if (!binary) return catalog;
  const cached = openCodeModelsCache.get(binary);
  if (cached && Date.now() - cached.at < 60_000) return cached.models;
  const result = await spawnLines({
    command: binary,
    args: ["models"],
    cwd: process.cwd(),
    env: { ...process.env, NO_COLOR: "1" },
    signal: signal ?? new AbortController().signal,
    onLine: () => undefined,
    onStderr: () => undefined,
  });
  const seen = new Set(catalog.map((m) => m.id.toLowerCase()));
  const discovered: ModelOption[] = [];
  for (const line of result.stdout.split(/\r?\n/)) {
    const id = line.trim();
    if (!id || !id.includes("/") || seen.has(id.toLowerCase())) continue;
    seen.add(id.toLowerCase());
    const name = id.split("/").pop() ?? id;
    const isFree = isFreeOpencodeModelName(id) || isFreeOpencodeModelName(name);
    const openSource = /deepseek|glm|mimo|nemotron|qwen|llama|gemma|mistral|ollama|flint|hy4|gpt-oss/i.test(id);
    discovered.push({
      provider: "opencode",
      id,
      name: name.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      free: isFree,
      openSource,
    });
  }
  const merged = [
    ...catalog.filter((m) => m.id.startsWith("opencode/")),
    ...discovered.filter((m) => m.free),
    ...catalog.filter((m) => !m.id.startsWith("opencode/")),
  ];
  openCodeModelsCache.set(binary, { at: Date.now(), models: merged });
  return merged;
}

export function openCodeAuthPath(): string {
  return join(homedir(), ".local", "share", "opencode", "auth.json");
}

export async function openCodeLoggedIn(): Promise<boolean> {
  try {
    const authPath = openCodeAuthPath();
    const authFs = secureRoot(dirname(authPath));
    const text = await authFs.readText(basename(authPath));
    const parsed = safeJsonParse<Record<string, unknown>>(text);
    return Boolean(parsed && Object.keys(parsed).length > 0);
  } catch {
    return false;
  }
}
