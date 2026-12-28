import { createHash } from "node:crypto";
import type { ChildProcess } from "node:child_process";
import { basename, dirname, join, resolve } from "node:path";
import type { McpServer, ModelOption, ProviderId } from "@opencrew/contracts";
import { isFreeOpencodeModelName } from "@opencrew/contracts";
import { id, now } from "../util";
import { relativePathWithin, secureRoot } from "../secure-fs";
import { crossSpawn, killProcessTree } from "./spawn";
import type { RunContext, RunResult } from "./types";

interface JsonRpcMessage {
  jsonrpc: "2.0";
  id?: number | string;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

interface AcpMcpServerPayload {
  type?: "http" | "sse";
  name: string;
  url?: string;
  headers?: { name: string; value: string }[];
  command?: string;
  args?: string[];
  env?: { name: string; value: string }[];
}

/**
 * Formats OpenCrew McpServer records into the Agent Client Protocol (ACP)
 * mcpServers payload supported by `opencode acp`.
 */
export function toAcpMcpServers(servers: McpServer[]): AcpMcpServerPayload[] {
  const out: AcpMcpServerPayload[] = [];
  for (const s of servers) {
    if (!s.enabled) continue;
    if (s.transport === "stdio" && s.command) {
      out.push({
        name: s.name,
        command: s.command,
        args: s.args ?? [],
        env: Object.entries(s.env ?? {}).map(([name, value]) => ({ name, value })),
      });
    } else if (s.url) {
      out.push({
        type: s.transport === "sse" ? "sse" : "http",
        name: s.name,
        url: s.url,
        headers: Object.entries(s.headers ?? {}).map(([name, value]) => ({ name, value })),
      });
    }
  }
  return out;
}

interface ActiveTurn {
  ctx: RunContext;
  text: string;
}

export interface AcpPermissionOption {
  optionId: string;
  kind: string;
}

/** Resolve ACP permission choices against OpenCrew's per-agent auto-approval policy. */
export function resolveAcpPermissionOutcome(
  options: readonly AcpPermissionOption[],
  autoApprovePermissions: boolean,
): { outcome: "selected"; optionId: string } | { outcome: "cancelled" } {
  const preferredKinds = autoApprovePermissions
    ? ["allow_once", "allow_always"]
    : ["reject_once", "reject_always", "deny_once", "deny_always"];
  const selected = preferredKinds
    .map((kind) => options.find((option) => option.kind === kind))
    .find((option) => option !== undefined);
  return selected ? { outcome: "selected", optionId: selected.optionId } : { outcome: "cancelled" };
}

/**
 * Persistent OpenCode ACP JSON-RPC connection (OpenCrew's
 * acp-connection + acp-configuration + acp-client pipeline).
 * Keeps a warm `opencode acp` worker per workspace/config so subsequent
 * provider calls start immediately without re-booting the ~120MB binary.
 */
class OpenCodeAcpConnection {
  private child: ChildProcess | null = null;
  private initPromise: Promise<{ version?: string; supportsLoadSession: boolean }> | null = null;
  private nextId = 1;
  private buffer = "";
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  private activeTurns = new Map<string, ActiveTurn>();
  private pendingTurn: ActiveTurn | null = null;
  private knownSessions = new Set<string>();
  private cachedModels: ModelOption[] = [];
  lastUsedAt = Date.now();

  constructor(
    readonly binary: string,
    readonly cwd: string,
    readonly configPath: string,
    readonly env: Record<string, string | undefined>,
  ) {}

  get alive(): boolean {
    return Boolean(this.child && !this.child.killed && this.child.exitCode === null);
  }

  async ensureReady(): Promise<{ version?: string; supportsLoadSession: boolean }> {
    if (this.alive && this.initPromise) return this.initPromise;
    this.initPromise = this.spawnAndInitialize();
    return this.initPromise;
  }

  private async spawnAndInitialize(): Promise<{ version?: string; supportsLoadSession: boolean }> {
    const child = crossSpawn(this.binary, ["acp"], {
      cwd: this.cwd,
      env: {
        ...process.env,
        ...this.env,
        OPENCODE_CONFIG: this.configPath,
        OPENCODE_DISABLE_AUTOUPDATE: "1",
        NO_COLOR: "1",
      },
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.child = child;
    this.buffer = "";

    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      this.buffer += chunk;
      const lines = this.buffer.split(/\r?\n/);
      this.buffer = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          this.handleMessage(JSON.parse(trimmed) as JsonRpcMessage);
        } catch {
          this.pendingTurn?.ctx.onLog(trimmed);
        }
      }
    });

    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      const text = chunk.trim();
      if (text) this.pendingTurn?.ctx.onLog(text);
    });

    child.on("close", (code) => {
      this.child = null;
      this.initPromise = null;
      this.knownSessions.clear();
      for (const [, waiter] of this.pending) {
        waiter.reject(new Error(`opencode acp exited (code ${code ?? "null"})`));
      }
      this.pending.clear();
    });

    const init = (await this.request("initialize", {
      protocolVersion: 1,
      clientCapabilities: {
        fs: { readTextFile: true, writeTextFile: true },
        terminal: true,
      },
      clientInfo: { name: "opencrew", version: "0.1.0" },
    })) as {
      agentInfo?: { version?: string };
      agentCapabilities?: { loadSession?: boolean };
    };

    return {
      version: init?.agentInfo?.version,
      supportsLoadSession: Boolean(init?.agentCapabilities?.loadSession),
    };
  }

  private write(msg: JsonRpcMessage): void {
    this.child?.stdin?.write(`${JSON.stringify(msg)}\n`);
  }

  private request(method: string, params: unknown, timeoutMs = 300_000): Promise<unknown> {
    if (!this.child) return Promise.reject(new Error("opencode acp is not running"));
    const requestId = this.nextId++;
    this.write({ jsonrpc: "2.0", id: requestId, method, params });
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.has(requestId)) {
          this.pending.delete(requestId);
          reject(new Error(`ACP request ${method} timed out`));
        }
      }, timeoutMs);
      timer.unref();
      this.pending.set(requestId, {
        resolve: (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
    });
  }

  private notify(method: string, params: unknown): void {
    this.write({ jsonrpc: "2.0", method, params });
  }

  private handleMessage(message: JsonRpcMessage): void {
    if (message.id !== undefined && (message.result !== undefined || message.error)) {
      const entry = this.pending.get(Number(message.id));
      if (entry) {
        this.pending.delete(Number(message.id));
        if (message.error) entry.reject(new Error(message.error.message));
        else entry.resolve(message.result);
      }
      return;
    }

    if (message.method === "session/update") {
      const params = (message.params ?? {}) as { sessionId?: string; update?: Record<string, unknown> };
      const sid = params.sessionId ?? "";
      const turn = (sid && this.activeTurns.get(sid)) || this.pendingTurn;
      if (!turn) return;
      const update = params.update ?? {};
      const kind = String(update.sessionUpdate ?? "");

      if (kind === "agent_message_chunk") {
        const chunk = extractText(update.content);
        if (chunk) {
          turn.text += chunk;
          turn.ctx.onText(turn.text);
        }
      } else if (kind === "agent_thought_chunk") {
        const chunk = extractText(update.content);
        if (chunk) {
          turn.ctx.onStep({
            id: id("step"),
            kind: "thinking",
            title: "Thinking",
            detail: chunk.slice(0, 4_000),
            status: "done",
            startedAt: now(),
            turn: 1,
          });
        }
      } else if (kind === "tool_call" || kind === "tool_call_update") {
        const title = String(update.title ?? update.toolCallId ?? "Tool call");
        const status = String(update.status ?? "in_progress");
        turn.ctx.onStep({
          id: id("step"),
          kind: toolKindFromAcp(update),
          title,
          detail: JSON.stringify(update.rawInput ?? update.content ?? {}).slice(0, 3_000),
          tool: String(update.kind ?? "tool"),
          path: extractPath(update),
          status: status === "failed" ? "error" : status === "completed" ? "done" : "running",
          startedAt: now(),
          turn: 1,
        });
      } else if (kind === "plan") {
        turn.ctx.onStep({
          id: id("step"),
          kind: "thinking",
          title: "Plan updated",
          detail: JSON.stringify(update.entries ?? []).slice(0, 3_000),
          status: "done",
          startedAt: now(),
          turn: 1,
        });
      }
      return;
    }

    if (message.method === "session/request_permission" && message.id !== undefined) {
      const params = message.params as { sessionId?: string; options?: AcpPermissionOption[] };
      const turn = (params?.sessionId && this.activeTurns.get(params.sessionId)) || this.pendingTurn;
      const outcome = resolveAcpPermissionOutcome(params?.options ?? [], turn?.ctx.agent.autoApprove ?? false);
      this.write({ jsonrpc: "2.0", id: message.id, result: { outcome } });
      return;
    }

    if (message.method === "fs/read_text_file" && message.id !== undefined) {
      const params = (message.params ?? {}) as { sessionId?: string; path?: string; line?: number; limit?: number };
      const turn = (params.sessionId && this.activeTurns.get(params.sessionId)) || this.pendingTurn;
      const cwd = turn?.ctx.cwd ?? this.cwd;
      void handleReadFile(cwd, params).then((result) => this.write({ jsonrpc: "2.0", id: message.id, result }));
      return;
    }

    if (message.method === "fs/write_text_file" && message.id !== undefined) {
      const params = (message.params ?? {}) as { sessionId?: string; path?: string; content?: string };
      const turn = (params.sessionId && this.activeTurns.get(params.sessionId)) || this.pendingTurn;
      void handleWriteFile(turn?.ctx, this.cwd, params).then((result) =>
        this.write({ jsonrpc: "2.0", id: message.id, result }),
      );
    }
  }

  async discoverFreeModels(mcpServers: McpServer[]): Promise<ModelOption[]> {
    if (this.cachedModels.length > 0) return this.cachedModels;
    await this.ensureReady();
    const res = (await this.request(
      "session/new",
      { cwd: this.cwd, mcpServers: toAcpMcpServers(mcpServers) },
      15_000,
    )) as {
      sessionId?: string;
      configOptions?: { id?: string; options?: { value?: string; name?: string }[] }[];
    };
    if (res.sessionId) this.knownSessions.add(res.sessionId);
    const modelOpt = res.configOptions?.find((c) => c.id === "model");
    const parsed: ModelOption[] = [];
    for (const opt of modelOpt?.options ?? []) {
      const modelId = String(opt.value ?? "").trim();
      if (!modelId || !isFreeOpencodeModelName(modelId)) continue;
      const openSource = /deepseek|glm|mimo|nemotron|qwen|llama|gemma|mistral|ollama|flint|hy4|longcat/i.test(modelId);
      parsed.push({
        provider: "opencode",
        id: modelId,
        name: String(opt.name ?? modelId).replace(/^OpenCode\//i, "").trim(),
        free: true,
        openSource,
      });
    }
    this.cachedModels = parsed;
    return parsed;
  }

  async prompt(ctx: RunContext, mcpServers: McpServer[]): Promise<RunResult> {
    this.lastUsedAt = Date.now();
    const caps = await this.ensureReady();
    let sessionId = ctx.sessionId;
    const acpMcps = toAcpMcpServers(mcpServers);

    if (sessionId && !this.knownSessions.has(sessionId) && caps.supportsLoadSession) {
      try {
        await this.request("session/load", { sessionId, cwd: ctx.cwd, mcpServers: acpMcps }, 15_000);
        this.knownSessions.add(sessionId);
      } catch {
        sessionId = undefined;
      }
    }

    if (!sessionId || !this.knownSessions.has(sessionId)) {
      const created = (await this.request("session/new", { cwd: ctx.cwd, mcpServers: acpMcps }, 20_000)) as {
        sessionId?: string;
      };
      sessionId = created.sessionId;
      if (sessionId) {
        this.knownSessions.add(sessionId);
        ctx.onSessionId(sessionId);
      }
    }

    if (!sessionId) throw new Error("opencode acp did not return a sessionId");

    if (ctx.agent.model) {
      await this.request(
        "session/set_config_option",
        { sessionId, configId: "model", value: ctx.agent.model },
        10_000,
      ).catch(() => undefined);
    }

    const turn: ActiveTurn = { ctx, text: "" };
    this.activeTurns.set(sessionId, turn);
    this.pendingTurn = turn;

    const abort = () => {
      if (sessionId) this.notify("session/cancel", { sessionId });
    };
    if (ctx.signal.aborted) abort();
    else ctx.signal.addEventListener("abort", abort, { once: true });

    let stopReason: string | undefined;
    try {
      const promptResult = (await this.request("session/prompt", {
        sessionId,
        prompt: [{ type: "text", text: ctx.prompt }],
      })) as { stopReason?: string; usage?: { inputTokens?: number; outputTokens?: number; cachedReadTokens?: number } };
      stopReason = promptResult?.stopReason;
      if (promptResult?.usage) {
        ctx.onUsage({
          inputTokens: Number(promptResult.usage.inputTokens ?? 0),
          outputTokens: Number(promptResult.usage.outputTokens ?? 0),
          cachedTokens: Number(promptResult.usage.cachedReadTokens ?? 0),
          costUsd: 0,
          durationMs: 0,
          model: ctx.agent.model,
          provider: "opencode",
        });
      }
    } finally {
      ctx.signal.removeEventListener("abort", abort);
      this.activeTurns.delete(sessionId);
      if (this.pendingTurn === turn) this.pendingTurn = null;
      this.lastUsedAt = Date.now();
    }

    const stoppedEarly =
      stopReason === "max_turn_requests" ||
      stopReason === "refusal" ||
      /\b(let me know|would you like me to|shall i|do you want me to|i can continue|next steps)\b/i.test(
        turn.text.slice(-500),
      );
    return {
      text: turn.text.trim(),
      sessionId,
      stoppedEarly,
      stopReason,
      exitCode: 0,
    };
  }

  close(): void {
    if (this.child) killProcessTree(this.child, "SIGTERM");
    this.child = null;
    this.initPromise = null;
  }
}

const pool = new Map<string, OpenCodeAcpConnection>();

export function getOpenCodeAcpConnection(opts: {
  binary: string;
  cwd: string;
  configPath: string;
  configHash: string;
  env: Record<string, string | undefined>;
}): OpenCodeAcpConnection {
  const key = JSON.stringify([opts.binary, opts.cwd, opts.configPath, opts.configHash]);
  const existing = pool.get(key);
  if (existing && existing.alive) return existing;
  if (existing) pool.delete(key);
  // A workspace has one active model/config at a time. Retire its previous worker
  // when the model or provider credentials change so stale keys aren't kept alive.
  for (const [pooledKey, connection] of pool) {
    if (pooledKey === key || connection.cwd !== opts.cwd) continue;
    connection.close();
    pool.delete(pooledKey);
  }
  const conn = new OpenCodeAcpConnection(opts.binary, opts.cwd, opts.configPath, opts.env);
  pool.set(key, conn);
  return conn;
}

export function hashConfig(obj: unknown): string {
  return createHash("sha256").update(JSON.stringify(obj)).digest("hex").slice(0, 16);
}

export async function discoverModelsViaOpenCodeAcp(
  binary: string,
  cwd: string,
  configPath: string,
): Promise<ModelOption[]> {
  const conn = getOpenCodeAcpConnection({
    binary,
    cwd,
    configPath,
    configHash: "discovery",
    env: process.env,
  });
  return conn.discoverFreeModels([]);
}

export function closeAllOpenCodeAcpConnections(): void {
  for (const conn of pool.values()) conn.close();
  pool.clear();
}

async function handleReadFile(
  cwd: string,
  params: { path?: string; line?: number; limit?: number },
): Promise<unknown> {
  const requestedPath = typeof params.path === "string" ? params.path : "";
  const localPath = relativePathWithin(cwd, requestedPath);
  if (!localPath || localPath === ".") return { content: "" };
  const absoluteCwd = resolve(cwd);
  const root = secureRoot(dirname(absoluteCwd));
  const text = await root.readText(join(basename(absoluteCwd), localPath)).catch(() => "");
  if (params.line !== undefined || params.limit !== undefined) {
    const lines = text.split("\n");
    return { content: lines.slice(params.line ?? 0, (params.line ?? 0) + (params.limit ?? lines.length)).join("\n") };
  }
  return { content: text };
}

async function handleWriteFile(
  ctx: RunContext | undefined,
  cwd: string,
  params: { path?: string; content?: string },
): Promise<unknown> {
  const requestedPath = typeof params.path === "string" ? params.path : "";
  const localPath = relativePathWithin(cwd, requestedPath);
  if (!localPath || localPath === ".") return {};
  const absoluteCwd = resolve(cwd);
  const root = secureRoot(dirname(absoluteCwd));
  try {
    await root.writeFile(join(basename(absoluteCwd), localPath), params.content ?? "", { mode: 0o644 });
  } catch {
    return {};
  }
  const target = resolve(absoluteCwd, localPath);
  ctx?.onStep({
    id: id("step"),
    kind: "file-write",
    title: `Write ${params.path ?? target}`,
    path: target,
    tool: "fs/write_text_file",
    status: "done",
    startedAt: now(),
    turn: 1,
  });
  return {};
}

function extractText(content: unknown): string {
  if (!content || typeof content !== "object") return "";
  const record = content as Record<string, unknown>;
  if (typeof record.text === "string") return record.text;
  if (Array.isArray(record.content)) return record.content.map(extractText).join("");
  return "";
}

function extractPath(update: Record<string, unknown>): string | undefined {
  const locations = update.locations as { path?: string }[] | undefined;
  if (Array.isArray(locations) && locations[0]?.path) return locations[0].path;
  const raw = update.rawInput as Record<string, unknown> | undefined;
  if (raw && typeof raw.path === "string") return raw.path;
  if (raw && typeof raw.file_path === "string") return raw.file_path;
  return undefined;
}

function toolKindFromAcp(update: Record<string, unknown>): "command" | "file-read" | "file-write" | "search" | "browser" | "tool-call" {
  const kind = String(update.kind ?? "");
  if (kind === "execute") return "command";
  if (kind === "read") return "file-read";
  if (kind === "edit" || kind === "delete" || kind === "move") return "file-write";
  if (kind === "search") return "search";
  if (kind === "fetch") return "browser";
  return "tool-call";
}
