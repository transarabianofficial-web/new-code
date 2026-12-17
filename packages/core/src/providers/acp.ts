import { normalizeAcpPlan } from "../task-plan";
import { resolveAcpPermission } from "./acp-permissions";
import type { ProviderId } from "@opencrew/contracts";
import { spawn, type ChildProcess } from "node:child_process";
import { realpathSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { resolveRealPathInsideRoot } from "../path-safety";
import { id, now } from "../util";
import { buildAcpEnvironment, resolveAcpInvocation, validateAcpCommand } from "./acp-command";
import type { ProviderAdapter, RunContext, RunResult } from "./types";

/**
 * Agent Client Protocol (ACP) adapter.
 *
 * ACP is JSON-RPC 2.0 over stdio. OpenCrew acts as the client:
 *   initialize -> session/new -> session/prompt
 * and streams `session/update` notifications (agent_message_chunk, agent_thought_chunk,
 * tool_call, tool_call_update, plan) plus a final prompt response with stopReason.
 *
 * This is the transport used by Goose, Qwen Code and REA's agent mode.
 */
export interface AcpAgentConfig {
  command: string;
  args: string[];
  env?: Record<string, string>;
  cwd?: string;
}

interface JsonRpcMessage {
  jsonrpc: "2.0";
  id?: number | string;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export class AcpAdapter implements ProviderAdapter {
  readonly id: ProviderId = "acp";
  private readonly config: AcpAgentConfig;

  constructor(config: AcpAgentConfig) {
    const validated = validateAcpCommand(config.command, config.args);
    this.config = { ...config, command: validated.command, args: validated.args };
  }

  private spawnAcp(cwd: string, contextEnv: NodeJS.ProcessEnv = process.env): ChildProcess {
    const requestedCwd = resolve(cwd);
    const realCwd = realpathSync(requestedCwd);
    if (realCwd !== requestedCwd || !statSync(realCwd).isDirectory()) {
      throw new Error("ACP working directory must be an existing, non-symlink directory.");
    }
    const invocation = resolveAcpInvocation(this.config.command, this.config.args, realCwd);
    const env = buildAcpEnvironment({
      contextEnv,
      configEnv: this.config.env,
      cwd: realCwd,
      safePath: invocation.envPath,
    });
    return spawn(invocation.executable, invocation.args, {
      cwd: realCwd,
      env,
      stdio: ["pipe", "pipe", "pipe"],
    });
  }

  async detect(): Promise<{ installed: boolean; version?: string; detail?: string }> {
    return new Promise((resolve) => {
      let settled = false;
      const done = (value: { installed: boolean; version?: string; detail?: string }) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      let child: ChildProcess;
      try {
        child = this.spawnAcp(this.config.cwd ?? process.cwd());
      } catch (error) {
        done({ installed: false, detail: error instanceof Error ? error.message : String(error) });
        return;
      }
      const timer = setTimeout(() => {
        child.kill();
        done({ installed: false, detail: "ACP agent did not answer initialize in 8s" });
      }, 8_000);
      let buffer = "";
      child.stdout!.on("data", (chunk: Buffer) => {
        buffer += chunk.toString("utf8");
        if (buffer.includes('"result"')) {
          clearTimeout(timer);
          child.kill();
          done({ installed: true, version: "acp" });
        }
      });
      child.on("error", (error) => {
        clearTimeout(timer);
        done({ installed: false, detail: error.message });
      });
      child.on("close", () => {
        clearTimeout(timer);
        done({ installed: false, detail: "ACP agent exited before initialize" });
      });
      this.write(child, {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: 1,
          clientCapabilities: { fs: { readTextFile: true, writeTextFile: true }, terminal: true },
          clientInfo: { name: "opencrew", version: "0.1.0" },
        },
      });
    });
  }

  async run(ctx: RunContext): Promise<RunResult> {
    const child = this.spawnAcp(ctx.cwd, ctx.env);

    let text = "";
    let sessionId = ctx.sessionId;
    let nextId = 1;
    const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
    let buffer = "";
    const permissionAbort = new AbortController();
    // A dead child cannot answer pending requests; reject promptly rather than
    // hanging until timeout or starting a second turn after possible side effects.
    const rejectPending = (reason: string) => {
      permissionAbort.abort();
      for (const entry of pending.values()) entry.reject(new Error(reason));
      pending.clear();
    };
    child.on("error", (error) => rejectPending(`ACP process error: ${error.message}. Inspect partial work before retrying.`));
    child.on("close", (code) => rejectPending(`ACP process exited (${code ?? "unknown"}). Inspect partial work before retrying.`));
    child.stdin!.on("error", (error) => rejectPending(`ACP input failed: ${error.message}. Inspect partial work before retrying.`));
    let stoppedEarly = false;
    let stopReason: string | undefined;

    const send = (message: JsonRpcMessage) => this.write(child, message);
    const request = (method: string, params: unknown): Promise<unknown> => {
      const requestId = nextId++;
      send({ jsonrpc: "2.0", id: requestId, method, params });
      return new Promise((resolve, reject) => {
        pending.set(requestId, { resolve, reject });
        setTimeout(() => {
          if (pending.has(requestId)) {
            pending.delete(requestId);
            reject(new Error(`ACP request ${method} timed out`));
          }
        }, 300_000).unref();
      });
    };
    const notify = (method: string, params: unknown) => send({ jsonrpc: "2.0", method, params });

    const handle = (message: JsonRpcMessage) => {
      if (message.id !== undefined && (message.result !== undefined || message.error)) {
        const entry = pending.get(Number(message.id));
        if (entry) {
          pending.delete(Number(message.id));
          if (message.error) entry.reject(new Error(message.error.message));
          else entry.resolve(message.result);
        }
        return;
      }
      if (message.method === "session/update") {
        const params = message.params as { sessionId?: string; update?: Record<string, unknown> };
        const update = params?.update ?? {};
        const kind = String(update.sessionUpdate ?? "");
        if (kind === "agent_message_chunk") {
          const chunk = extractText(update.content);
          if (chunk) {
            text += chunk;
            ctx.onText(text);
          }
        } else if (kind === "agent_thought_chunk") {
          const chunk = extractText(update.content);
          if (chunk) {
            ctx.onStep({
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
          ctx.onStep({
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
          const entries = normalizeAcpPlan(update.entries);
          if (entries) ctx.onPlan?.(entries);
        }
        return;
      }
      // Client-side methods the agent may call.
      if (message.method === "session/request_permission") {
        const params = (message.params ?? {}) as { options?: { optionId: string; kind: string }[]; toolCall?: unknown };
        if (message.id !== undefined) {
          void resolveAcpPermission(ctx.agent.autoApprove === true, params, ctx.onPermission, permissionAbort.signal)
            .then((outcome) => send({ jsonrpc: "2.0", id: message.id, result: { outcome } }));
        }
        return;
      }
      if (message.method === "fs/read_text_file" && message.id !== undefined) {
        void this.handleRead(ctx, message).then((result) => send({ jsonrpc: "2.0", id: message.id, result }));
        return;
      }
      if (message.method === "fs/write_text_file" && message.id !== undefined) {
        void this.handleWrite(ctx, message).then((result) => send({ jsonrpc: "2.0", id: message.id, result }));
      }
    };

    child.stdout!.setEncoding("utf8");
    child.stdout!.on("data", (chunk: string) => {
      buffer += chunk;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          handle(JSON.parse(trimmed) as JsonRpcMessage);
        } catch {
          ctx.onLog(trimmed);
        }
      }
    });
    child.stderr!.setEncoding("utf8");
    child.stderr!.on("data", (chunk: string) => ctx.onLog(chunk.trim()));

    const abort = () => {
      if (sessionId) notify("session/cancel", { sessionId });
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 2_000).unref();
    };
    if (ctx.signal.aborted) abort();
    else ctx.signal.addEventListener("abort", abort, { once: true });

    try {
      await request("initialize", {
        protocolVersion: 1,
        clientCapabilities: { fs: { readTextFile: true, writeTextFile: true }, terminal: true },
        clientInfo: { name: "opencrew", version: "0.1.0" },
      });

      if (!sessionId) {
        const result = (await request("session/new", { cwd: ctx.cwd, mcpServers: [] })) as { sessionId?: string };
        if (result?.sessionId) {
          sessionId = result.sessionId;
          ctx.onSessionId(sessionId);
        }
      }

      const promptResult = (await request("session/prompt", {
        sessionId,
        prompt: [{ type: "text", text: ctx.prompt }],
      })) as { stopReason?: string };

      stopReason = promptResult?.stopReason;
      stoppedEarly = stopReason === "max_turn_requests" || stopReason === "refusal";
      if (stopReason === "refusal") {
        ctx.onStep({ id: id("step"), kind: "error", title: "Model refused the request", status: "error", startedAt: now(), turn: 1 });
      }
    } finally {
      ctx.signal.removeEventListener("abort", abort);
      permissionAbort.abort();
      child.kill("SIGTERM");
    }

    const usage = { inputTokens: 0, outputTokens: 0, cachedTokens: 0, costUsd: 0, durationMs: 0, model: ctx.agent.model, provider: "acp" as ProviderId };
    ctx.onUsage(usage);
    return { text: text.trim(), sessionId, usage, stoppedEarly, stopReason, exitCode: 0 };
  }

  private write(child: ChildProcess, message: JsonRpcMessage): void {
    child.stdin?.write(`${JSON.stringify(message)}\n`);
  }

  private async handleRead(ctx: RunContext, message: JsonRpcMessage): Promise<unknown> {
    const params = message.params as { path?: string; line?: number; limit?: number };
    let target: string;
    try {
      target = await resolveRealPathInsideRoot(ctx.cwd, params?.path ?? "");
    } catch {
      return { content: "" };
    }
    const { readFile } = await import("node:fs/promises");
    const text = await readFile(target, "utf8").catch(() => "");
    if (params?.line !== undefined || params?.limit !== undefined) {
      const lines = text.split("\n");
      return { content: lines.slice(params.line ?? 0, (params.line ?? 0) + (params.limit ?? lines.length)).join("\n") };
    }
    return { content: text };
  }

  private async handleWrite(ctx: RunContext, message: JsonRpcMessage): Promise<unknown> {
    const params = message.params as { path?: string; content?: string };
    let target: string;
    try {
      target = await resolveRealPathInsideRoot(ctx.cwd, params?.path ?? "", { allowMissingLeaf: true });
    } catch {
      return {};
    }
    const { writeFile, mkdir } = await import("node:fs/promises");
    const { dirname } = await import("node:path");
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, params?.content ?? "", "utf8");
    ctx.onStep({
      id: id("step"),
      kind: "file-write",
      title: `Write ${params?.path ?? target}`,
      path: target,
      tool: "fs/write_text_file",
      status: "done",
      startedAt: now(),
      turn: 1,
    });
    return {};
  }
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
