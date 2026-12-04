import { mkdir, readdir, readFile, stat, writeFile, copyFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import type {
  Agent,
  AgentStep,
  AgentTask,
  Attachment,
  Conversation,
  Message,
  ProviderId,
  TurnUsage,
  WorkspaceFile,
} from "@opencrew/contracts";
import { DEFAULT_SETTINGS, providerDescriptor } from "@opencrew/contracts";
import { defaultSpecializedTasksForRole } from "./catalog";
import { EventBus } from "./events";
import { AccountPool } from "./accounts";
import { dataPaths } from "./paths";
import { adapterFor, AcpAdapter } from "./providers";
import type { ParsedEvent, RunResult } from "./providers/types";
import { redactText } from "./redact";
import { Store } from "./store";
import { agentAvatar, id, now, pickColor, slugify, truncate } from "./util";

const MAX_CONCURRENT_PER_AGENT = 1;
const CONTINUATION_PROMPT =
  "Continue exactly where you stopped. Do not repeat completed work. If the task is fully done, say so explicitly.";

interface ActiveRun {
  runId: string;
  agentId: string;
  conversationId: string;
  messageId: string;
  controller: AbortController;
  taskId?: string;
  startedAt: number;
}

/**
 * AgentRuntime owns the lifecycle of agent turns:
 *   - materializes each agent's workspace + instruction file
 *   - queues messages while an agent is busy
 *   - persists provider session ids so an agent survives restarts/provider switches
 *   - streams normalized steps to the store and event bus
 *   - auto-continues long requests, stopping after N no-progress turns or M continuations
 */
export class AgentRuntime {
  readonly bus: EventBus;
  #active = new Map<string, ActiveRun>();
  #sessions = new Map<string, string>();
  #queue: string[] = []; // task ids waiting to run
  #draining = false;
  #accounts: AccountPool;

  constructor(private readonly store: Store) {
    this.bus = store.bus;
    this.#accounts = new AccountPool(store);
  }

  async init(): Promise<void> {
    await this.store.ready;
    for (const agent of this.store.agents) {
      await this.ensureWorkspace(agent).catch(() => undefined);
    }
    // A previous process may have died mid-turn. Re-queue its work instead of leaving
    // agents stuck in "working" forever (OpenCrew's "hosted server restarts by itself"
    // fix is the same idea).
    for (const task of this.store.tasks) {
      if (task.status === "running" || task.status === "queued") {
        task.status = "queued";
        task.startedAt = undefined;
        this.store.upsertTask(task);
        if (!this.#queue.includes(task.id)) this.#queue.push(task.id);
      }
    }
    for (const agent of this.store.agents) {
      if (agent.status === "working" || agent.status === "queued") {
        agent.status = this.#queue.some((taskId) => this.store.task(taskId)?.agentId === agent.id) ? "queued" : "idle";
        agent.statusMessage = agent.status === "queued" ? "Resumed after restart" : undefined;
        this.store.upsertAgent(agent);
      }
    }
    if (this.#queue.length > 0) {
      this.store.logActivity({ kind: "server.resumed", summary: `Resumed ${this.#queue.length} queued task(s) after restart` });
      void this.drain();
    }
  }

  // ---- workspace ---------------------------------------------------------

  workspaceFor(agent: Agent): string {
    const root = this.store.settings.workspacesRoot || dataPaths().workspacesRoot;
    return resolve(agent.workspacePath || join(root, `${slugify(agent.name)}-${agent.id.slice(-6)}`));
  }

  async ensureWorkspace(agent: Agent): Promise<string> {
    const workspace = this.workspaceFor(agent);
    await mkdir(workspace, { recursive: true });
    const targetFiles: { file: string; target?: "agents" | "claude" | "gemini" }[] =
      agent.providerMode === "pinned"
        ? [{ file: agent.instructionFile }]
        : [
            { file: "AGENTS.md", target: "agents" },
            { file: "CLAUDE.md", target: "claude" },
            { file: "GEMINI.md", target: "gemini" },
            ...(agent.instructionFile && !["AGENTS.md", "CLAUDE.md", "GEMINI.md"].includes(agent.instructionFile)
              ? [{ file: agent.instructionFile }]
              : []),
          ];
    for (const entry of targetFiles) {
      const instructionPath = join(workspace, entry.file);
      const body = this.buildInstructionFile(agent, entry.target);
      if (!existsSync(instructionPath) || (await readFile(instructionPath, "utf8").catch(() => "")) !== body) {
        await writeFile(instructionPath, body, "utf8");
      }
    }
    // Mirror attached skill files (.md, .txt, .pdf, etc.) into workspace/skill-files/<slug>/ (and /<roleSlug>/ when set)
    for (const skillId of agent.skills) {
      const skill = this.store.skill(skillId);
      if (!skill?.files || skill.files.length === 0) continue;
      const folderNames = Array.from(
        new Set([slugify(skill.name) || skill.id, ...(skill.roleSlug ? [skill.roleSlug] : [])]),
      );
      for (const folderName of folderNames) {
        const skillDir = join(workspace, "skill-files", folderName);
        await mkdir(skillDir, { recursive: true });
        for (const sf of skill.files) {
          if (!sf.path || !existsSync(sf.path)) continue;
          const dest = join(skillDir, sf.name);
          await copyFile(sf.path, dest).catch(() => undefined);
        }
      }
    }
    if (this.store.agent(agent.id) && !this.store.members.some((m) => m.id === `member_${agent.id}`)) {
      this.store.upsertMember({
        id: `member_${agent.id}`,
        name: agent.name,
        avatar: agent.avatar,
        role: "member",
        kind: "agent",
        online: true,
      });
    }
    if (!agent.workspacePath || agent.workspacePath !== workspace) {
      agent.workspacePath = workspace;
      this.store.upsertAgent(agent);
    }
    return workspace;
  }

  buildInstructionFile(agent: Agent, targetFilter?: "agents" | "claude" | "gemini"): string {
    const skills = agent.skills
      .map((skillId) => this.store.skill(skillId))
      .filter((skill): skill is NonNullable<typeof skill> => Boolean(skill))
      .filter((skill) => !targetFilter || !skill.targets?.length || skill.targets.includes(targetFilter));
    const specializedTasks =
      agent.specializedTasks && agent.specializedTasks.length > 0
        ? agent.specializedTasks
        : defaultSpecializedTasksForRole(agent.role, agent.skills);
    const lines = [
      `# ${agent.name}`,
      "",
      agent.role ? `Role: ${agent.role}` : "",
      `Runtime: ${agent.providerMode === "pinned" ? `Pinned to ${agent.provider}` : "Universal multi-provider (works across any model provider)"}`,
      "",
      "## Instructions",
      (agent.instructions ?? "").trim() || "You are a helpful AI teammate. Do the work and report what you changed.",
      "",
      ...(specializedTasks.length > 0
        ? [
            "## Specialized Tasks",
            ...specializedTasks.map((task) => `- ${task}`),
            "",
          ]
        : []),
      "## Working agreement",
      "- Work inside this workspace. Keep files organized.",
      "- Show the commands you run and the files you change.",
      "- Make small, reversible decisions yourself and tell the user what you chose.",
      "- Ask the user only when the answer changes the result.",
      "- When the task is complete, summarize the result and say DONE.",
      "",
    ];
    if (skills.length > 0) {
      lines.push("## Skills", "");
      const siteMap = new Map<
        string,
        { title: string; url: string; llmsTxtUrl?: string; rawMarkdownUrl?: string; kind: string; description?: string }
      >();
      for (const skill of skills) {
        lines.push(`### ${skill.name}`, "", skill.instructions.trim());
        if (skill.files && skill.files.length > 0) {
          const folderName = skill.roleSlug || slugify(skill.name) || skill.id;
          lines.push(
            "",
            `Reference files in \`./skill-files/${folderName}/\`: ${skill.files.map((f) => `${f.name} (${f.format.toUpperCase()})`).join(", ")}`,
          );
        }
        for (const site of skill.knowledgeSites ?? []) {
          if (!siteMap.has(site.url)) {
            siteMap.set(site.url, site);
          }
        }
        lines.push("");
      }
      if (siteMap.size > 0) {
        lines.push(
          "## Approved Knowledge Base Sites & Live Retrieval",
          "When you need up-to-date API syntax, standards, tutorials, or role references, fetch these approved sites live via the Virtual Browser (`browser_open` / `browser_read`) or `team.fetchRoleKnowledge`:",
          "",
        );
        for (const site of siteMap.values()) {
          const extras = [
            site.llmsTxtUrl ? `llms.txt: ${site.llmsTxtUrl}` : "",
            site.rawMarkdownUrl ? `raw-md: ${site.rawMarkdownUrl}` : "",
          ]
            .filter(Boolean)
            .join(" | ");
          lines.push(
            `- **${site.title}** (${site.kind}): ${site.url}${extras ? ` (${extras})` : ""}${site.description ? ` — ${site.description}` : ""}`,
          );
        }
        lines.push("");
      }
    }
    const memories = this.store.agentMemories(agent.id).slice(0, 12);
    if (memories.length > 0) {
      lines.push("## Persistent memory from past conversations", "");
      for (const mem of memories) {
        lines.push(`- **${mem.topic}**: ${mem.summary}`);
      }
      lines.push("");
    }
    const teams = this.store.teams.filter((t) => t.members.some((m) => m.agentId === agent.id));
    if (teams.length > 0) {
      lines.push("## Agent Teams & AI Engineering Principles", "");
      for (const team of teams) {
        const self = team.members.find((m) => m.agentId === agent.id)!;
        const peers = team.members
          .filter((m) => m.agentId !== agent.id)
          .map((m) => {
            const mate = this.store.agent(m.agentId);
            const wsPath = mate ? this.workspaceFor(mate) : "";
            return `- **@${mate?.name ?? m.agentId}** (${mate?.role ?? m.teamRole} · ${m.teamRole}): ${m.responsibility}${wsPath ? ` [workspace: ${wsPath}]` : ""}`;
          });
        lines.push(
          `### Team: ${team.name} [${self.teamRole.toUpperCase()}]`,
          `Responsibility: ${self.responsibility}`,
          `Loop Mode: ${team.principles.loopMode} (max ${team.principles.maxRounds} rounds, pass gate >= ${team.principles.qualityThreshold}/100)`,
          `Context Strategy: ${team.principles.contextStrategy}`,
          ...(self.connectors.length > 0 ? [`Integrated Connectors: ${self.connectors.join(", ")}`] : []),
          "Harness Guardrails:",
          ...team.principles.harnessRules.map((rule) => `- ${rule}`),
          ...(peers.length > 0
            ? [
                "Interconnected Peers & Problem-Solving Huddle Protocol:",
                "When a problem, failing check, cross-domain question, or dependency arises, address relevant peers by `@Name` in the Team Channel or Huddle, share concrete findings from your domain, challenge assumptions respectfully, and converge on a verified consensus fix.",
                ...peers,
              ]
            : []),
          "",
        );
      }
    }
    return lines.filter((line) => line !== undefined).join("\n");
  }

  async listWorkspace(agentId: string, subPath = ""): Promise<WorkspaceFile[]> {
    const agent = this.store.agent(agentId);
    if (!agent) return [];
    const root = this.workspaceFor(agent);
    const target = resolve(root, subPath || ".");
    if (!target.startsWith(root)) return [];
    const entries = await readdir(target, { withFileTypes: true }).catch(() => []);
    const files: WorkspaceFile[] = [];
    for (const entry of entries) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      const full = join(target, entry.name);
      const info = await stat(full).catch(() => null);
      if (!info) continue;
      files.push({
        name: entry.name,
        path: relative(root, full),
        dir: entry.isDirectory(),
        size: info.size,
        modifiedAt: info.mtime.toISOString(),
      });
    }
    return files.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
  }

  async readWorkspaceFile(agentId: string, path: string): Promise<{ content: string; truncated: boolean } | null> {
    const agent = this.store.agent(agentId);
    if (!agent) return null;
    const root = this.workspaceFor(agent);
    const target = resolve(root, path);
    if (target !== root && !target.startsWith(root + sep)) return null;
    try {
      const info = await stat(target);
      if (info.isDirectory()) return null;
      if (info.size > 512_000) {
        const text = await readFile(target, "utf8");
        return { content: text.slice(0, 512_000), truncated: true };
      }
      return { content: await readFile(target, "utf8"), truncated: false };
    } catch {
      return null;
    }
  }

  // ---- public operations -------------------------------------------------

  async createAgent(input: Partial<Agent> & { name: string }): Promise<Agent> {
    const agentId = input.id ?? id("agent");
    const provider = input.provider ?? this.store.settings.defaultProvider;
    const model = input.model ?? this.store.settings.defaultModel;
    const role = input.role ?? "AI teammate";
    const skills = input.skills ?? ["skill_code_review", "skill_browser", "skill_higgsfield_social"];
    const specializedTasks =
      input.specializedTasks && input.specializedTasks.length > 0
        ? input.specializedTasks
        : defaultSpecializedTasksForRole(role, skills);
    const agent: Agent = {
      id: agentId,
      name: input.name,
      role,
      avatar: input.avatar ?? agentAvatar(input.name),
      color: input.color ?? pickColor(input.name),
      provider,
      model,
      providerMode: input.providerMode ?? "any",
      reasoningEffort: input.reasoningEffort,
      specializedTasks,
      instructions: input.instructions ?? "",
      workspacePath: input.workspacePath ?? "",
      instructionFile: input.instructionFile ?? instructionFileFor(provider),
      extraArgs: input.extraArgs ?? [],
      acpCommand: input.acpCommand,
      acpArgs: input.acpArgs,
      env: input.env ?? {},
      fallback: input.fallback ?? null,
      skills,
      mcpServers:
        input.mcpServers ??
        [
          "mcp_browser",
          ...["mcp_composio", "mcp_higgsfield", "mcp_photoshop"].filter((mcpId) => this.store.mcpServer(mcpId)?.enabled),
        ],
      autoApprove: input.autoApprove ?? true,
      teamOnly: input.teamOnly ?? false,
      status: "idle",
      pinned: input.pinned ?? false,
      createdAt: now(),
      updatedAt: now(),
    };
    await this.ensureWorkspace(agent);
    this.store.upsertAgent(agent);
    this.store.upsertMember({
      id: `member_${agent.id}`,
      name: agent.name,
      avatar: agent.avatar,
      role: "member",
      kind: "agent",
      online: true,
    });
    if (!agent.teamOnly) {
      this.ensureDm(agent.id);
    }
    this.store.logActivity({ kind: "agent.created", agentId: agent.id, summary: `${agent.name} joined the crew` });
    return agent;
  }

  ensureDm(agentId: string): Conversation {
    const existing = this.store.conversations.find((c) => c.kind === "dm" && c.agentIds.length === 1 && c.agentIds[0] === agentId);
    if (existing) return existing;
    const agent = this.store.agent(agentId);
    const conversation: Conversation = {
      id: id("conv"),
      kind: "dm",
      title: agent?.name ?? "Agent",
      agentIds: [agentId],
      memberIds: ["me"],
      pinned: false,
      archived: false,
      unread: 0,
      createdAt: now(),
      sortIndex: this.store.conversations.length,
    };
    return this.store.upsertConversation(conversation);
  }

  async createThread(agentId: string, text: string): Promise<{ conversation: Conversation; message: Message }> {
    const agent = this.store.agent(agentId);
    if (!agent) throw new Error("Agent not found");
    const conversation: Conversation = {
      id: id("conv"),
      kind: "dm",
      title: truncate(text, 48) || agent.name,
      agentIds: [agentId],
      memberIds: ["me"],
      pinned: false,
      archived: false,
      unread: 0,
      createdAt: now(),
      sortIndex: this.store.conversations.length,
    };
    this.store.upsertConversation(conversation);
    const message = await this.sendMessage({ conversationId: conversation.id, text });
    return { conversation, message };
  }

  async sendMessage(input: {
    conversationId: string;
    text: string;
    replyTo?: string;
    attachments?: Attachment[];
    asUserId?: string;
  }): Promise<Message> {
    const conversation = this.store.conversation(input.conversationId);
    if (!conversation) throw new Error("Conversation not found");
    const author = this.store.member(input.asUserId ?? "me");
    const message: Message = {
      id: id("msg"),
      conversationId: conversation.id,
      role: "user",
      authorId: author?.id ?? "me",
      authorName: author?.name ?? "You",
      text: input.text,
      steps: [],
      attachments: input.attachments ?? [],
      replyTo: input.replyTo,
      queued: false,
      createdAt: now(),
      reactions: {},
    };
    this.store.upsertMessage(message);
    this.store.resetUnread(conversation.id);

    const team = this.store.teams.find((t) => t.conversationId === conversation.id);
    let targetAgentIds = conversation.agentIds;
    if (team) {
      const textLower = input.text.toLowerCase();
      if (!/@(all|everyone|team)\b/.test(textLower)) {
        const mentioned = conversation.agentIds.filter((aid) => {
          const ag = this.store.agent(aid);
          if (!ag) return false;
          return textLower.includes(`@${ag.name.toLowerCase()}`);
        });
        if (mentioned.length > 0) {
          targetAgentIds = mentioned;
        } else {
          const lead = team.members.find((m) => m.teamRole === "orchestrator") ?? team.members[0];
          if (lead && conversation.agentIds.includes(lead.agentId)) {
            targetAgentIds = [lead.agentId];
          }
        }
      }
    }

    for (const agentId of targetAgentIds) {
      const agent = this.store.agent(agentId);
      if (!agent) continue;
      const busy = this.#active.has(agentId);
      if (busy) {
        message.queued = true;
        this.store.upsertMessage(message);
      }
      await this.enqueueTask({
        agentId,
        conversationId: conversation.id,
        title: truncate(input.text, 80) || "New message",
        prompt: input.text,
        messageId: message.id,
      });
    }
    return message;
  }

  async enqueueTaskAndWait(input: {
    agentId: string;
    conversationId: string;
    title: string;
    prompt: string;
    priority?: number;
    messageId?: string;
    timeoutMs?: number;
  }): Promise<{ task: AgentTask; replyText: string; replyMessage?: Message; error?: string }> {
    let settled = false;
    let unsubscribe = () => {};
    const taskPromise = new Promise<AgentTask>((resolve) => {
      let targetTaskId = "";
      const finish = (task: AgentTask) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        unsubscribe();
        resolve(task);
      };
      const timer = setTimeout(() => {
        const cur = targetTaskId ? this.store.task(targetTaskId) : undefined;
        if (cur) {
          cur.status = "failed";
          cur.error = "Team step timed out";
          cur.finishedAt = now();
          this.store.upsertTask(cur);
          finish(cur);
        } else if (!settled) {
          settled = true;
          unsubscribe();
          resolve({
            id: id("task"),
            agentId: input.agentId,
            conversationId: input.conversationId,
            title: input.title,
            prompt: input.prompt,
            status: "failed",
            priority: input.priority ?? 0,
            createdAt: now(),
            finishedAt: now(),
            error: "Team step timed out",
            continuations: 0,
            noProgressTurns: 0,
          });
        }
      }, input.timeoutMs ?? 240_000);

      unsubscribe = this.store.bus.subscribe((event) => {
        if (event.type !== "task.upsert") return;
        if (!targetTaskId || event.task.id !== targetTaskId) return;
        if (event.task.status === "done" || event.task.status === "failed" || event.task.status === "cancelled") {
          finish(event.task);
        }
      });

      void this.enqueueTask(input).then((queued) => {
        targetTaskId = queued.id;
        const latest = this.store.task(queued.id);
        if (latest && (latest.status === "done" || latest.status === "failed" || latest.status === "cancelled")) {
          finish(latest);
        }
      });
    });

    const finalTask = await taskPromise;
    const replyMessage = finalTask.resultMessageId ? this.store.message(finalTask.resultMessageId) : undefined;
    return {
      task: finalTask,
      replyText: replyMessage?.text ?? "",
      replyMessage,
      error: finalTask.error,
    };
  }

  async enqueueTask(input: {
    agentId: string;
    conversationId: string;
    title: string;
    prompt: string;
    priority?: number;
    messageId?: string;
  }): Promise<AgentTask> {
    const task: AgentTask = {
      id: id("task"),
      agentId: input.agentId,
      conversationId: input.conversationId,
      title: input.title,
      prompt: input.prompt,
      status: "queued",
      priority: input.priority ?? 0,
      createdAt: now(),
      messageId: input.messageId,
      continuations: 0,
      noProgressTurns: 0,
    };
    this.store.upsertTask(task);
    this.#queue.push(task.id);
    const agent = this.store.agent(input.agentId);
    if (agent && agent.status === "idle") {
      agent.status = "queued";
      this.store.upsertAgent(agent);
    }
    this.store.logActivity({ kind: "task.queued", agentId: input.agentId, taskId: task.id, conversationId: input.conversationId, summary: `${agent?.name ?? "Agent"} queued: ${task.title}` });
    void this.drain();
    return task;
  }

  async cancelTask(taskId: string): Promise<void> {
    const task = this.store.task(taskId);
    if (!task) return;
    this.#queue = this.#queue.filter((idValue) => idValue !== taskId);
    if (task.status === "queued") {
      task.status = "cancelled";
      task.finishedAt = now();
      this.store.upsertTask(task);
    }
    const active = this.#active.get(task.agentId);
    if (active?.taskId === taskId) this.stopAgent(task.agentId);
  }

  stopAgent(agentId: string): void {
    const active = this.#active.get(agentId);
    if (!active) return;
    active.controller.abort();
    this.#active.delete(agentId);
    const agent = this.store.agent(agentId);
    if (agent) {
      agent.status = "stopped";
      agent.statusMessage = "Stopped by user";
      this.store.upsertAgent(agent);
    }
    this.bus.emit({ type: "run.finished", agentId, runId: active.runId, conversationId: active.conversationId, status: "stopped" });
  }

  async keepWorking(messageId: string): Promise<AgentTask | null> {
    const message = this.store.message(messageId);
    if (!message) return null;
    const agentId = message.authorId;
    const agent = this.store.agent(agentId);
    if (!agent) return null;
    return this.enqueueTask({
      agentId,
      conversationId: message.conversationId,
      title: "Keep working",
      prompt: CONTINUATION_PROMPT,
      messageId,
    });
  }

  // ---- queue drain -------------------------------------------------------

  async drain(): Promise<void> {
    if (this.#draining) return;
    this.#draining = true;
    try {
      for (;;) {
        const nextId = this.#queue.find((taskId) => {
          const task = this.store.task(taskId);
          return task && task.status === "queued" && !this.#active.has(task.agentId);
        });
        if (!nextId) break;
        this.#queue = this.#queue.filter((value) => value !== nextId);
        const task = this.store.task(nextId);
        if (!task) continue;
        await this.runTask(task).catch(() => undefined);
      }
    } finally {
      this.#draining = false;
    }
  }

  async runTask(task: AgentTask): Promise<void> {
    const agent = this.store.agent(task.agentId);
    if (!agent) return;
    if (this.#active.has(agent.id)) return;
    if ([...this.#active.values()].filter((run) => run.agentId === agent.id).length >= MAX_CONCURRENT_PER_AGENT) return;

    task.status = "running";
    task.startedAt = now();
    this.store.upsertTask(task);

    agent.status = "working";
    agent.statusMessage = task.title;
    agent.lastActiveAt = now();
    this.store.upsertAgent(agent);

    const workspace = await this.ensureWorkspace(agent);
    const runId = id("run");
    const controller = new AbortController();
    const conversation = this.store.conversation(task.conversationId) ?? this.ensureDm(agent.id);
    const reply = this.createAgentMessage(agent, conversation.id, runId);
    const active: ActiveRun = { runId, agentId: agent.id, conversationId: conversation.id, messageId: reply.id, controller, taskId: task.id, startedAt: Date.now() };
    this.#active.set(agent.id, active);
    this.bus.emit({ type: "run.started", agentId: agent.id, runId, conversationId: conversation.id });

    const sessionId = this.#sessions.get(this.sessionKey(agent.id, task.conversationId));
    const result = await this.executeTurn(agent, task, reply, workspace, sessionId, controller.signal).catch((error) => {
      const message = error instanceof Error ? error.message : String(error);
      this.appendStep(reply, { kind: "error", title: "Run failed", detail: message, status: "error", turn: 1 });
      return { text: `Error: ${message}`, exitCode: 1, stoppedEarly: false } as RunResult;
    });

    // stopAgent() removes the active run and aborts its controller. If the entry is gone
    // (or aborted) before we finalize, the turn was stopped by the user, not completed.
    const activeBeforeFinalize = this.#active.get(agent.id);
    const wasStopped = !activeBeforeFinalize || activeBeforeFinalize.controller.signal.aborted;
    this.#active.delete(agent.id);

    reply.text = redactText(result.text || "(no output)");
    reply.usage = result.usage
      ? { ...result.usage, durationMs: result.usage.durationMs || Date.now() - active.startedAt }
      : undefined;
    reply.stoppedEarly = Boolean(result.stoppedEarly);
    reply.stopReason = result.stopReason;
    if (result.sessionId) {
      this.#sessions.set(this.sessionKey(agent.id, task.conversationId), result.sessionId);
    } else if (result.sessionId === "") {
      this.#sessions.delete(this.sessionKey(agent.id, task.conversationId));
    }
    this.store.upsertMessage(reply);

    // exit 127 = provider CLI missing. A non-zero exit with no usable output also fails.
    const failed = result.exitCode === 127 || (result.exitCode !== 0 && !result.text.trim());
    task.status = wasStopped ? "cancelled" : failed ? "failed" : "done";
    task.finishedAt = now();
    task.resultMessageId = reply.id;
    if (failed) task.error = result.stopReason ?? `Exit code ${result.exitCode}`;
    this.store.upsertTask(task);

    if (!wasStopped && !failed && result.text.trim()) {
      const existingMem = this.store.memories.find(
        (m) => m.agentId === agent.id && m.sourceConversationId === conversation.id,
      );
      const topic = (conversation.title || task.title || "General").replace(/^[^·]*·\s*/, "").slice(0, 80);
      const summary = `${task.prompt.slice(0, 140).trim()} -> ${result.text.trim().slice(0, 260)}`;
      this.store.upsertMemory({
        id: existingMem?.id ?? id("mem"),
        agentId: agent.id,
        topic: topic || "Conversation",
        summary,
        sourceConversationId: conversation.id,
        pinned: existingMem?.pinned,
        createdAt: existingMem?.createdAt ?? now(),
        updatedAt: now(),
      });
    }

    const shouldContinue =
      this.store.settings.autoContinue &&
      !wasStopped &&
      !failed &&
      result.stoppedEarly &&
      task.continuations < this.store.settings.maxContinuations &&
      task.noProgressTurns < this.store.settings.noProgressTurnLimit;

    if (shouldContinue) {
      task.continuations += 1;
      const madeProgress = result.text.length > 40;
      task.noProgressTurns = madeProgress ? 0 : task.noProgressTurns + 1;
      this.store.upsertTask(task);
      this.store.logActivity({
        kind: "task.continued",
        agentId: agent.id,
        taskId: task.id,
        summary: `${agent.name} keeps working (${task.continuations}/${this.store.settings.maxContinuations})`,
      });
      agent.status = "queued";
      this.store.upsertAgent(agent);
      this.#queue.unshift(task.id);
      task.status = "queued";
      this.store.upsertTask(task);
      void this.drain();
    } else {
      agent.status = wasStopped ? "stopped" : failed ? "error" : "idle";
      agent.statusMessage = wasStopped ? "Stopped by user" : failed ? task.error : undefined;
      agent.updatedAt = now();
      this.store.upsertAgent(agent);
    }

    this.bus.emit({
      type: "run.finished",
      agentId: agent.id,
      runId,
      conversationId: conversation.id,
      status: wasStopped ? "stopped" : failed ? "error" : "done",
    });
  }

  async executeTurn(
    agent: Agent,
    task: AgentTask,
    reply: Message,
    workspace: string,
    sessionId: string | undefined,
    signal: AbortSignal,
  ): Promise<RunResult> {
    const selectedAccount = this.#accounts.select(agent.provider);
    const adapter = agent.provider === "acp" && agent.acpCommand
      ? new AcpAdapter({ command: agent.acpCommand, args: agent.acpArgs ?? [], cwd: workspace })
      : adapterFor(agent.provider, {
          account: selectedAccount ?? this.store.accounts.find((a) => a.provider === agent.provider),
          settings: {
            openAiBaseUrl: process.env.OPENAI_BASE_URL,
            openAiApiKey: process.env.OPENAI_API_KEY,
            ollamaUrl: process.env.OLLAMA_URL,
            lmStudioUrl: process.env.LMSTUDIO_URL,
          },
        });

    const env: NodeJS.ProcessEnv = {
      ...process.env,
      ...agent.env,
      OPENCREW_AGENT_ID: agent.id,
      OPENCREW_AGENT_NAME: agent.name,
      OPENCREW_WORKSPACE: workspace,
    };
    const account = selectedAccount?.apiKey
      ? selectedAccount
      : this.store.accounts.find((a) => a.provider === agent.provider && a.apiKey);
    if (account?.apiKey && !account.apiKey.startsWith("••••")) {
      const descriptor = providerDescriptor(agent.provider);
      if (descriptor.apiKeyEnv) env[descriptor.apiKeyEnv] = account.apiKey;
      if (agent.provider === "gemini") env.GOOGLE_API_KEY = account.apiKey;
      if (agent.provider === "openai-compatible") env.OPENAI_API_KEY = account.apiKey;
    }
    if (agent.model.startsWith("openrouter/")) {
      const orAccount = this.#accounts.select("openrouter") ?? this.store.accounts.find((a) => a.provider === "openrouter" && a.apiKey);
      if (orAccount?.apiKey && !orAccount.apiKey.startsWith("••••")) {
        env.OPENROUTER_API_KEY = orAccount.apiKey;
      }
    }

    // Fail fast with an install hint instead of a cryptic spawn error.
    if (
      agent.provider !== "openai-compatible" &&
      agent.provider !== "openrouter" &&
      agent.provider !== "ollama" &&
      agent.provider !== "lmstudio" &&
      agent.provider !== "acp"
    ) {
      const detection = await adapter.detect().catch(() => ({ installed: false, detail: "" }));
      if (!detection.installed) {
        const descriptor = providerDescriptor(agent.provider);
        const detail = detection.detail ?? `${descriptor.cliName} is not installed.`;
        this.appendStep(reply, {
          kind: "error",
          title: `${descriptor.cliName} not found`,
          detail: `${detail}\n\nInstall it, then try again:\n${descriptor.installHint}`,
          status: "error",
          turn: 1,
        });
        return {
          text: `**${descriptor.cliName} is not installed.**\n\n${detail}\n\nInstall it with:\n\n\`\`\`bash\n${descriptor.installHint}\n\`\`\``,
          exitCode: 127,
          stoppedEarly: false,
          stopReason: detail,
        };
      }
    }

    const turn = 1;
    const onStep = (step: AgentStep) => this.appendStep(reply, { ...step, turn });
    const onText = (text: string) => {
      reply.text = redactText(text);
      this.store.upsertMessage(reply);
    };
    const onUsage = (usage: TurnUsage) => {
      reply.usage = usage;
      this.store.upsertMessage(reply);
    };

    if (this.store.settings.autoConnectBrowser) {
      if (!agent.mcpServers.includes("mcp_browser") && this.store.mcpServer("mcp_browser")) {
        agent.mcpServers = [...agent.mcpServers, "mcp_browser"];
      }
      if (!agent.skills.includes("skill_browser")) {
        agent.skills = [...agent.skills, "skill_browser"];
      }
    }

    const prompt = this.buildPrompt(agent, task, reply);

    return adapter.run({
      agent,
      prompt,
      sessionId,
      cwd: workspace,
      instructionFile: agent.instructionFile,
      env,
      mcpServers: this.store.mcpServers
        .filter((server) => server.enabled && agent.mcpServers.includes(server.id))
        .map((server) =>
          server.id === "mcp_browser"
            ? { ...server, env: { ...server.env, OPENCREW_AGENT_ID: agent.id } }
            : server,
        ),
      signal,
      onStep,
      onText,
      onUsage,
      onSessionId: (value) => {
        if (value) this.#sessions.set(this.sessionKey(agent.id, task.conversationId), value);
        else this.#sessions.delete(this.sessionKey(agent.id, task.conversationId));
      },
      onLog: (line) => {
        if (process.env.OPENCREW_DEBUG_PROVIDER) console.error(`[${agent.name}] ${redactText(line)}`);
      },
    });
  }

  buildPrompt(agent: Agent, task: AgentTask, reply: Message): string {
    const msgs = this.store
      .conversationMessages(task.conversationId)
      .filter((message) => message.id !== reply.id);
    const history = msgs
      .slice(-20)
      .map((message) => `${message.authorName}: ${message.text.slice(0, 2_000)}`)
      .join("\n\n");
    const memories = this.store.agentMemories(agent.id).slice(0, 6);
    const memoryBlock =
      memories.length > 0
        ? `Remembered context from past conversations:\n${memories.map((m) => `- [${m.topic}] ${m.summary}`).join("\n")}`
        : "";
    const recentOtherConv = this.store.conversations
      .filter((c) => c.id !== task.conversationId && c.agentIds.includes(agent.id) && !c.archived)
      .sort((a, b) => (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt))[0];
    const recentOtherSnippet = recentOtherConv
      ? this.store
          .conversationMessages(recentOtherConv.id)
          .slice(-2)
          .map((m) => `${m.authorName}: ${m.text.slice(0, 300)}`)
          .join("\n")
      : "";

    const triggerMsg = task.messageId ? this.store.message(task.messageId) : undefined;
    const attachmentLines = (triggerMsg?.attachments ?? [])
      .map((att) => `- ${att.name} (${att.kind}${att.path ? `, path: ${att.path}` : ""}${att.url ? `, url: ${att.url}` : ""})`)
      .join("\n");
    const continuation = task.continuations > 0 ? `\n\n[Continuation ${task.continuations}]\n${CONTINUATION_PROMPT}` : "";
    return [
      `You are ${agent.name}, ${agent.role}.`,
      agent.instructions.trim(),
      "",
      memoryBlock,
      recentOtherSnippet ? `Last conversation (${recentOtherConv!.title}):\n${recentOtherSnippet}` : "",
      history ? `Conversation so far:\n${history}` : "",
      attachmentLines ? `Attached files:\n${attachmentLines}` : "",
      "",
      `Current request:\n${task.prompt}${continuation}`,
    ]
      .filter(Boolean)
      .join("\n");
  }

  createAgentMessage(agent: Agent, conversationId: string, runId: string): Message {
    const message: Message = {
      id: id("msg"),
      conversationId,
      role: "agent",
      authorId: agent.id,
      authorName: agent.name,
      text: "",
      steps: [],
      attachments: [],
      queued: false,
      createdAt: now(),
      reactions: {},
      runId,
    };
    return this.store.upsertMessage(message);
  }

  appendStep(message: Message, step: Omit<AgentStep, "id" | "startedAt">): void {
    const full: AgentStep = {
      ...step,
      id: id("step"),
      startedAt: now(),
      endedAt: step.status === "running" ? undefined : now(),
    };
    message.steps.push(full);
    if (message.steps.length > 400) message.steps.splice(0, message.steps.length - 400);
    this.store.upsertMessage(message);
  }

  sessionKey(agentId: string, conversationId: string): string {
    return `${agentId}\u0000${conversationId}`;
  }

  activeRun(agentId: string): ActiveRun | undefined {
    return this.#active.get(agentId);
  }

  get activeCount(): number {
    return this.#active.size;
  }

  queuedCount(agentId?: string): number {
    return this.store.tasks.filter((task) => task.status === "queued" && (!agentId || task.agentId === agentId)).length;
  }
}

export function instructionFileFor(provider: ProviderId): Agent["instructionFile"] {
  if (provider === "claude") return "CLAUDE.md";
  if (provider === "gemini") return "GEMINI.md";
  return "AGENTS.md";
}

export function defaultAgentInput(name: string, provider: ProviderId = DEFAULT_SETTINGS.defaultProvider): Partial<Agent> & { name: string } {
  return {
    name,
    provider,
    model: provider === "opencode" ? "opencode/big-pickle" : undefined,
    role: "AI teammate",
    avatar: agentAvatar(name),
    color: pickColor(name),
  };
}