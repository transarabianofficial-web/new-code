import type {
  ActivityEvent,
  Agent,
  AgentTask,
  AppSettings,
  Conversation,
  McpServer,
  Member,
  Message,
  ProviderAccount,
  Skill,
  Workflow,
  WorkflowRun,
} from "@opencrew/contracts";
import { DEFAULT_SETTINGS } from "@opencrew/contracts";
import { EventBus } from "./events";
import { dataPaths } from "./paths";
import { readJsonFile, writeJsonAtomic, debounced, now, id } from "./util";
import { BUILTIN_SKILLS } from "./catalog";

interface DbShape {
  agents: Agent[];
  conversations: Conversation[];
  messages: Message[];
  tasks: AgentTask[];
  workflows: Workflow[];
  workflowRuns: WorkflowRun[];
  members: Member[];
  skills: Skill[];
  mcpServers: McpServer[];
  accounts: ProviderAccount[];
  settings: AppSettings;
  activity: ActivityEvent[];
  meta: { version: number; createdAt: string };
}

const EMPTY: DbShape = {
  agents: [],
  conversations: [],
  messages: [],
  tasks: [],
  workflows: [],
  workflowRuns: [],
  members: [],
  skills: [],
  mcpServers: [],
  accounts: [],
  settings: DEFAULT_SETTINGS,
  activity: [],
  meta: { version: 1, createdAt: now() },
};

const MAX_MESSAGES = 20_000;
const MAX_ACTIVITY = 2_000;

/**
 * Local-first JSON store. The file is the source of truth; memory is the working copy.
 * Writes are debounced and atomic so a crash cannot leave a half-written DB.
 */
export class Store {
  readonly bus = new EventBus();
  #db: DbShape = structuredClone(EMPTY);
  #file: string;
  #flush: () => void;
  #ready: Promise<void>;

  constructor(file?: string) {
    this.#file = file ?? dataPaths().dbFile;
    this.#flush = debounced(() => this.persist(), 120);
    this.#ready = this.load();
  }

  get ready(): Promise<void> {
    return this.#ready;
  }

  async load(): Promise<void> {
    const loaded = await readJsonFile<Partial<DbShape>>(this.#file, {});
    const defaults = structuredClone(EMPTY);
    this.#db = {
      ...defaults,
      ...loaded,
      settings: { ...DEFAULT_SETTINGS, ...(loaded.settings ?? {}) },
      meta: { ...defaults.meta, ...(loaded.meta ?? {}) },
    };
    for (const builtin of BUILTIN_SKILLS) {
      if (!this.#db.skills.some((s) => s.id === builtin.id)) {
        this.#db.skills.push(builtin);
      }
    }
    if (this.#db.members.length === 0) {
      this.#db.members.push({
        id: "me",
        name: "You",
        avatar: "🧑‍💻",
        role: "owner",
        kind: "human",
        online: true,
      });
    }
    if (!this.#db.settings.workspacesRoot) {
      this.#db.settings.workspacesRoot = dataPaths().workspacesRoot;
    }
  }

  async persist(): Promise<void> {
    await writeJsonAtomic(this.#file, this.#db).catch(() => undefined);
  }

  #touch(): void {
    this.#flush();
  }

  // ---- collections -------------------------------------------------------

  get agents(): Agent[] {
    return this.#db.agents;
  }
  get conversations(): Conversation[] {
    return this.#db.conversations;
  }
  get messages(): Message[] {
    return this.#db.messages;
  }
  get tasks(): AgentTask[] {
    return this.#db.tasks;
  }
  get workflows(): Workflow[] {
    return this.#db.workflows;
  }
  get workflowRuns(): WorkflowRun[] {
    return this.#db.workflowRuns;
  }
  get members(): Member[] {
    return this.#db.members;
  }
  get skills(): Skill[] {
    return this.#db.skills;
  }
  get mcpServers(): McpServer[] {
    return this.#db.mcpServers;
  }
  get accounts(): ProviderAccount[] {
    return this.#db.accounts;
  }
  get activity(): ActivityEvent[] {
    return this.#db.activity;
  }
  get settings(): AppSettings {
    return this.#db.settings;
  }

  agent(idValue: string): Agent | undefined {
    return this.#db.agents.find((a) => a.id === idValue);
  }
  conversation(idValue: string): Conversation | undefined {
    return this.#db.conversations.find((c) => c.id === idValue);
  }
  message(idValue: string): Message | undefined {
    return this.#db.messages.find((m) => m.id === idValue);
  }
  task(idValue: string): AgentTask | undefined {
    return this.#db.tasks.find((t) => t.id === idValue);
  }
  workflow(idValue: string): Workflow | undefined {
    return this.#db.workflows.find((w) => w.id === idValue);
  }
  workflowRun(idValue: string): WorkflowRun | undefined {
    return this.#db.workflowRuns.find((r) => r.id === idValue);
  }
  account(idValue: string): ProviderAccount | undefined {
    return this.#db.accounts.find((a) => a.id === idValue);
  }
  member(idValue: string): Member | undefined {
    return this.#db.members.find((m) => m.id === idValue);
  }
  skill(idValue: string): Skill | undefined {
    return this.#db.skills.find((s) => s.id === idValue);
  }
  mcpServer(idValue: string): McpServer | undefined {
    return this.#db.mcpServers.find((s) => s.id === idValue);
  }

  // ---- mutations ---------------------------------------------------------

  upsertAgent(agent: Agent): Agent {
    const index = this.#db.agents.findIndex((a) => a.id === agent.id);
    if (index >= 0) this.#db.agents[index] = agent;
    else this.#db.agents.push(agent);
    this.#touch();
    this.bus.emit({ type: "agent.upsert", agent });
    return agent;
  }

  removeAgent(agentId: string): boolean {
    const before = this.#db.agents.length;
    this.#db.agents = this.#db.agents.filter((a) => a.id !== agentId);
    if (this.#db.agents.length === before) return false;
    this.#touch();
    this.bus.emit({ type: "agent.remove", id: agentId });
    return true;
  }

  upsertConversation(conversation: Conversation): Conversation {
    const index = this.#db.conversations.findIndex((c) => c.id === conversation.id);
    if (index >= 0) this.#db.conversations[index] = conversation;
    else this.#db.conversations.push(conversation);
    this.#touch();
    this.bus.emit({ type: "conversation.upsert", conversation });
    return conversation;
  }

  removeConversation(conversationId: string): void {
    this.#db.conversations = this.#db.conversations.filter((c) => c.id !== conversationId);
    this.#db.messages = this.#db.messages.filter((m) => m.conversationId !== conversationId);
    this.#touch();
    this.bus.emit({ type: "conversation.remove", id: conversationId });
  }

  upsertMessage(message: Message): Message {
    const index = this.#db.messages.findIndex((m) => m.id === message.id);
    if (index >= 0) this.#db.messages[index] = message;
    else this.#db.messages.push(message);
    if (this.#db.messages.length > MAX_MESSAGES) {
      this.#db.messages.splice(0, this.#db.messages.length - MAX_MESSAGES);
    }
    const conversation = this.conversation(message.conversationId);
    if (conversation) {
      conversation.lastMessageAt = message.createdAt;
      conversation.lastMessagePreview = message.text.slice(0, 140) || "📎 Attachment";
      if (message.role === "agent") conversation.unread += 1;
      this.upsertConversation(conversation);
    }
    this.#touch();
    this.bus.emit({ type: "message.upsert", message });
    return message;
  }

  upsertTask(task: AgentTask): AgentTask {
    const index = this.#db.tasks.findIndex((t) => t.id === task.id);
    if (index >= 0) this.#db.tasks[index] = task;
    else this.#db.tasks.push(task);
    this.#touch();
    this.bus.emit({ type: "task.upsert", task });
    return task;
  }

  upsertMember(member: Member): Member {
    const index = this.#db.members.findIndex((m) => m.id === member.id);
    if (index >= 0) this.#db.members[index] = member;
    else this.#db.members.push(member);
    this.#touch();
    this.bus.emit({ type: "member.upsert", member });
    return member;
  }

  upsertWorkflow(workflow: Workflow): Workflow {
    const index = this.#db.workflows.findIndex((w) => w.id === workflow.id);
    if (index >= 0) this.#db.workflows[index] = workflow;
    else this.#db.workflows.push(workflow);
    this.#touch();
    this.bus.emit({ type: "workflow.upsert", workflow });
    return workflow;
  }

  removeWorkflow(workflowId: string): void {
    this.#db.workflows = this.#db.workflows.filter((w) => w.id !== workflowId);
    this.#touch();
    this.bus.emit({ type: "workflow.remove", id: workflowId });
  }

  upsertWorkflowRun(run: WorkflowRun): WorkflowRun {
    const index = this.#db.workflowRuns.findIndex((r) => r.id === run.id);
    if (index >= 0) this.#db.workflowRuns[index] = run;
    else this.#db.workflowRuns.push(run);
    this.#db.workflowRuns = this.#db.workflowRuns.slice(-200);
    this.#touch();
    this.bus.emit({ type: "workflowRun.upsert", run });
    return run;
  }

  upsertSkill(skill: Skill): Skill {
    const index = this.#db.skills.findIndex((s) => s.id === skill.id);
    if (index >= 0) this.#db.skills[index] = skill;
    else this.#db.skills.push(skill);
    this.#touch();
    this.bus.emit({ type: "skill.upsert", skill });
    return skill;
  }

  removeSkill(skillId: string): void {
    this.#db.skills = this.#db.skills.filter((s) => s.id !== skillId);
    this.#touch();
    this.bus.emit({ type: "skill.remove", id: skillId });
  }

  upsertMcp(server: McpServer): McpServer {
    const index = this.#db.mcpServers.findIndex((s) => s.id === server.id);
    if (index >= 0) this.#db.mcpServers[index] = server;
    else this.#db.mcpServers.push(server);
    this.#touch();
    this.bus.emit({ type: "mcp.upsert", server });
    return server;
  }

  removeMcp(serverId: string): void {
    this.#db.mcpServers = this.#db.mcpServers.filter((s) => s.id !== serverId);
    this.#touch();
    this.bus.emit({ type: "mcp.remove", id: serverId });
  }

  upsertAccount(account: ProviderAccount): ProviderAccount {
    const index = this.#db.accounts.findIndex((a) => a.id === account.id);
    if (index >= 0) this.#db.accounts[index] = account;
    else this.#db.accounts.push(account);
    this.#touch();
    this.bus.emit({ type: "account.upsert", account: this.publicAccount(account) });
    return account;
  }

  removeAccount(accountId: string): void {
    this.#db.accounts = this.#db.accounts.filter((a) => a.id !== accountId);
    this.#touch();
    this.bus.emit({ type: "account.remove", id: accountId });
  }

  updateSettings(patch: Partial<AppSettings>): AppSettings {
    this.#db.settings = { ...this.#db.settings, ...patch };
    this.#touch();
    this.bus.emit({ type: "settings.updated", settings: this.#db.settings });
    return this.#db.settings;
  }

  logActivity(event: Omit<ActivityEvent, "id" | "at">): ActivityEvent {
    const full: ActivityEvent = { ...event, id: id("evt"), at: now() };
    this.#db.activity.push(full);
    if (this.#db.activity.length > MAX_ACTIVITY) {
      this.#db.activity.splice(0, this.#db.activity.length - MAX_ACTIVITY);
    }
    this.#touch();
    this.bus.emit({ type: "activity", event: full });
    return full;
  }

  conversationMessages(conversationId: string): Message[] {
    return this.#db.messages.filter((m) => m.conversationId === conversationId);
  }

  agentTasks(agentId: string): AgentTask[] {
    return this.#db.tasks
      .filter((t) => t.agentId === agentId)
      .sort((a, b) => b.priority - a.priority || a.createdAt.localeCompare(b.createdAt));
  }

  /** Never leak stored API keys to a client. */
  publicAccount(account: ProviderAccount): ProviderAccount {
    if (!account.apiKey) return account;
    return { ...account, apiKey: `••••${account.apiKey.slice(-4)}` };
  }

  snapshotBase() {
    return {
      agents: this.#db.agents,
      conversations: this.#db.conversations,
      messages: this.#db.messages.slice(-500),
      tasks: this.#db.tasks.slice(-500),
      workflows: this.#db.workflows,
      workflowRuns: this.#db.workflowRuns.slice(-50),
      members: this.#db.members,
      skills: this.#db.skills,
      mcpServers: this.#db.mcpServers,
      accounts: this.#db.accounts.map((a) => this.publicAccount(a)),
      settings: this.#db.settings,
      activity: this.#db.activity.slice(-200),
    };
  }

  resetUnread(conversationId: string): void {
    const conversation = this.conversation(conversationId);
    if (!conversation || conversation.unread === 0) return;
    conversation.unread = 0;
    this.upsertConversation(conversation);
  }
}