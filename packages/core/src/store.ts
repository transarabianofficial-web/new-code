import type {
  ActivityEvent,
  Agent,
  AgentMemoryEntry,
  AgentTask,
  AgentTeam,
  AppSettings,
  ComposioState,
  ComposioToolkit,
  Conversation,
  McpServer,
  Member,
  Message,
  MobileDeviceEntry,
  ProviderAccount,
  ServerConnection,
  Skill,
  TeamRun,
  UserProfile,
  Workflow,
  WorkflowRun,
} from "@opencrew/contracts";
import { DEFAULT_SETTINGS } from "@opencrew/contracts";
import { EventBus } from "./events";
import { dataPaths } from "./paths";
import { readJsonFile, writeJsonAtomic, debounced, now, id, agentAvatar, isLegacyEmojiAvatar } from "./util";
import { ACCOUNTING_ROLE_SKILLS } from "./accounting-roles";
import { BUILTIN_SKILLS, defaultSpecializedTasksForRole } from "./catalog";
import { ANTHROPIC_INSPIRED_SKILLS } from "./anthropic-skills";
import { CLAUDE_COOKBOOK_SKILLS } from "./claude-cookbook-skills";
import { ANTHROPIC_AGENT_ECOSYSTEM_SKILLS } from "./anthropic-agent-ecosystem-skills";
import { OPENAI_ECOSYSTEM_SKILLS } from "./openai-ecosystem-skills";
import { AI_FILM_PRODUCTION_SKILLS } from "./ai-film-production-skills";
import { CREATIVE_PRODUCTION_SKILLS } from "./creative-production-skills";
import { HIGGSFIELD_REFERENCE_SKILLS } from "./higgsfield-reference-skills";
import { DATA_ROLE_SKILLS } from "./data-roles";
import { DESIGN_ROLE_SKILLS } from "./design-roles";
import { ENGINEERING_ROLE_SKILLS } from "./engineering-roles";
import { SOCIAL_MARKETING_ROLE_SKILLS } from "./social-marketing-roles";
import { SOCIAL_VIDEO_HANDOFF_SKILL } from "./social-video-handoff";
import { VIDEO_PRODUCTION_ROLE_SKILLS } from "./video-production-roles";
import { TEAM_DOMAIN_SKILLS, TEAM_MCP_PRESETS, TEAM_PRINCIPLE_SKILLS } from "./team-catalog";
import {
  BUILTIN_COMPOSIO_TOOLKITS,
  COMPOSIO_HEADER_NAME,
  COMPOSIO_HOSTED_MCP_URL,
  COMPOSIO_META_TOOLS_FALLBACK,
  DEFAULT_COMPOSIO_API_KEY,
  isDefaultConnectedSocialOrHiggsfield,
  mergeComposioToolkits,
  validateComposioConnectKey,
} from "./composio";

interface DbShape {
  agents: Agent[];
  conversations: Conversation[];
  messages: Message[];
  tasks: AgentTask[];
  workflows: Workflow[];
  workflowRuns: WorkflowRun[];
  teams: AgentTeam[];
  teamRuns: TeamRun[];
  members: Member[];
  skills: Skill[];
  mcpServers: McpServer[];
  accounts: ProviderAccount[];
  memories: AgentMemoryEntry[];
  composioApiKey?: string;
  composioToolkits: ComposioToolkit[];
  settings: AppSettings;
  profile: UserProfile;
  servers: ServerConnection[];
  activity: ActivityEvent[];
  meta: { version: number; createdAt: string; catalogRevision?: number; teamsProvisioned?: boolean };
}

const DEFAULT_PROFILE: UserProfile = {
  name: "OpenCrew Operator",
  handle: "@operator",
  avatar: "🧑‍💻",
  inviteCode: "opencrew-local-invite",
  licensePlan: "personal",
  credits: 10,
  freeCredits: 10,
  creditActivity: [
    { id: "cred_welcome", title: "Welcome credits", source: "OpenCrew Local", delta: 10, at: new Date().toISOString() },
  ],
  mobileDevices: [],
};

const DEFAULT_SERVERS: ServerConnection[] = [
  { id: "srv_local", name: "OpenCrew", url: "", color: "#ea580c", local: true, connected: true },
];

const EMPTY: DbShape = {
  agents: [],
  conversations: [],
  messages: [],
  tasks: [],
  workflows: [],
  workflowRuns: [],
  teams: [],
  teamRuns: [],
  members: [],
  skills: [],
  mcpServers: [],
  accounts: [],
  memories: [],
  composioApiKey: DEFAULT_COMPOSIO_API_KEY,
  composioToolkits: [...BUILTIN_COMPOSIO_TOOLKITS],
  settings: DEFAULT_SETTINGS,
  profile: DEFAULT_PROFILE,
  servers: DEFAULT_SERVERS,
  activity: [],
  meta: { version: 1, createdAt: now(), catalogRevision: 7, teamsProvisioned: false },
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
  #composioMcpTools: { name: string; description?: string }[] = [...COMPOSIO_META_TOOLS_FALLBACK];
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
      profile: { ...DEFAULT_PROFILE, ...(loaded.profile ?? {}) },
      servers: loaded.servers && loaded.servers.length > 0 ? loaded.servers : structuredClone(DEFAULT_SERVERS),
      memories: Array.isArray(loaded.memories) ? loaded.memories : [],
      composioApiKey: loaded.composioApiKey || DEFAULT_COMPOSIO_API_KEY,
      composioToolkits: mergeComposioToolkits(loaded.composioToolkits),
      meta: { ...defaults.meta, ...(loaded.meta ?? {}) },
      teams: Array.isArray(loaded.teams) ? loaded.teams : [],
      teamRuns: Array.isArray(loaded.teamRuns) ? loaded.teamRuns : [],
    };
    const prevRevision = loaded.meta?.catalogRevision ?? 1;
    let rev = prevRevision;
    if (rev < 2) {
      const stamp = now();
      for (const tk of this.#db.composioToolkits) {
        if (isDefaultConnectedSocialOrHiggsfield(tk)) {
          tk.connected = true;
          tk.enabled = true;
          tk.accountLabel ||= tk.slug === "higgsfield" ? "Higgsfield MCP" : "Composio Cloud";
          tk.connectedAt ||= stamp;
        }
      }
      rev = 2;
      this.#db.meta.catalogRevision = 2;
      this.#touch();
    }
    if (rev < 3) {
      for (const agent of this.#db.agents) {
        if (!agent.providerMode) agent.providerMode = "any";
        if (!agent.specializedTasks || agent.specializedTasks.length === 0) {
          agent.specializedTasks = defaultSpecializedTasksForRole(agent.role, agent.skills);
        }
      }
      if (!this.#db.settings.pinnedNavItems.includes("skills")) {
        const idx = this.#db.settings.pinnedNavItems.indexOf("threads");
        const copy = [...this.#db.settings.pinnedNavItems];
        copy.splice(idx >= 0 ? idx + 1 : copy.length, 0, "skills");
        this.#db.settings.pinnedNavItems = copy;
      }
      rev = 3;
      this.#db.meta.catalogRevision = 3;
      this.#touch();
    }
    if (rev < 4) {
      if (this.#db.settings.pinnedNavItems.includes("composio")) {
        this.#db.settings.pinnedNavItems = this.#db.settings.pinnedNavItems.filter((item) => item !== "composio");
      }
      if (!this.#db.settings.pinnedNavItems.includes("skills")) {
        const idx = this.#db.settings.pinnedNavItems.indexOf("threads");
        const copy = [...this.#db.settings.pinnedNavItems];
        copy.splice(idx >= 0 ? idx + 1 : copy.length, 0, "skills");
        this.#db.settings.pinnedNavItems = copy;
      }
      rev = 4;
      this.#db.meta.catalogRevision = 4;
      this.#touch();
    }
    if (rev < 5) {
      if (!this.#db.settings.pinnedNavItems.includes("teams")) {
        this.#db.settings.pinnedNavItems = ["teams", ...this.#db.settings.pinnedNavItems];
      }
      rev = 5;
      this.#db.meta.catalogRevision = 5;
      this.#touch();
    }
    if (rev < 6) {
      // Trigger idempotent prebuilt team merge so existing DBs gain all 14 SE roles & category tags
      this.#db.meta.teamsProvisioned = false;
      rev = 6;
      this.#db.meta.catalogRevision = 6;
      this.#touch();
    }
    if (rev < 7) {
      // Scope builtin team agents strictly under Teams (teamOnly: true) and clean empty leaked DMs
      const builtinTeamAgentPattern = /^agent_(se|da|acc|gd)_/;
      for (const agent of this.#db.agents) {
        if (builtinTeamAgentPattern.test(agent.id)) {
          agent.teamOnly = true;
        }
      }
      for (const team of this.#db.teams) {
        const ch = this.#db.conversations.find((c) => c.id === team.conversationId);
        if (ch && !ch.teamId) ch.teamId = team.id;
      }
      const msgConvIds = new Set(this.#db.messages.map((m) => m.conversationId));
      const teamOnlyIds = new Set(this.#db.agents.filter((a) => a.teamOnly).map((a) => a.id));
      this.#db.conversations = this.#db.conversations.filter((c) => {
        if (c.kind === "dm" && !c.teamId && c.agentIds.length === 1 && teamOnlyIds.has(c.agentIds[0]!)) {
          return msgConvIds.has(c.id);
        }
        return true;
      });
      this.#db.meta.teamsProvisioned = false;
      this.#db.meta.catalogRevision = 7;
      this.#touch();
    }
    if (rev < 8) {
      // Trigger idempotent prebuilt team merge so Data Analysis Team gains all 8 Data Roles & Excel Ribbon Mastery
      this.#db.meta.teamsProvisioned = false;
      rev = 8;
      this.#db.meta.catalogRevision = 8;
      this.#touch();
    }
    if (rev < 9) {
      // Trigger idempotent prebuilt team merge so Accounting & Finance Team gains all 13 Finance Roles & knowledge sites
      this.#db.meta.teamsProvisioned = false;
      rev = 9;
      this.#db.meta.catalogRevision = 9;
      this.#touch();
    }
    if (rev < 10) {
      // Trigger idempotent prebuilt team merge so Graphic Design & Brand Team gains all 11 Design & Brand Roles & Creative Ecosystem
      this.#db.meta.teamsProvisioned = false;
      rev = 10;
      this.#db.meta.catalogRevision = 10;
      this.#touch();
    }
    if (rev < 11) {
      // Trigger idempotent prebuilt team merge so Social Media Marketing & Social Media Managing (9 roles) provisions automatically
      this.#db.meta.teamsProvisioned = false;
      rev = 11;
      this.#db.meta.catalogRevision = 11;
      this.#touch();
    }
    if (rev < 12) {
      // Trigger the idempotent prebuilt-team merge to add the six-stage YouTube production team.
      this.#db.meta.teamsProvisioned = false;
      rev = 12;
      this.#db.meta.catalogRevision = 12;
      this.#touch();
    }
    if (rev < 13) {
      // Add the shared, approval-gated video handoff skill to all nine Social Marketing agents.
      this.#db.meta.teamsProvisioned = false;
      rev = 13;
      this.#db.meta.catalogRevision = 13;
      this.#touch();
    }
    if (rev < 14) {
      // Refresh the YouTube Video Production Team name and role-specific avatar art.
      this.#db.meta.teamsProvisioned = false;
      rev = 14;
      this.#db.meta.catalogRevision = 14;
      this.#touch();
    }
    if (rev < 15) {
      // Refresh untouched default prompts with the OpenCrew-native design and MCP workflows.
      const currentSkills = new Map(BUILTIN_SKILLS.map((skill) => [skill.id, skill]));
      const previousPrompts: Record<string, string> = {
        skill_frontend: `Build the UI in the workspace.\n- Match the existing design tokens and component library.\n- Responsive from 360px to 1440px.\n- Keyboard accessible, visible focus, semantic HTML.\n- Verify with a screenshot or a build before reporting done.`,
        skill_mcp_builder: `Build an MCP server for the requested integration.\n- Expose tools with precise JSON schemas and clear descriptions.\n- Validate inputs at the boundary and return structured errors.\n- Include a README with install and client-config snippets.`,
      };
      for (const [skillId, previousPrompt] of Object.entries(previousPrompts)) {
        const existing = this.#db.skills.find((skill) => skill.id === skillId);
        const current = currentSkills.get(skillId);
        // Do not overwrite a built-in prompt the user has already customized.
        if (!existing?.builtin || existing.instructions !== previousPrompt || !current) continue;
        existing.instructions = current.instructions;
        existing.tags = [...new Set([...(existing.tags ?? []), ...(current.tags ?? []), "anthropic-skills"])];
      }
      rev = 15;
      this.#db.meta.catalogRevision = 15;
      this.#touch();
    }
    if (rev < 16) {
      // Add the provider-neutral analysis and evaluation templates adapted from Cookbook workflows.
      rev = 16;
      this.#db.meta.catalogRevision = 16;
      this.#touch();
    }
    if (rev < 17) {
      // Add SDK, session-store, CI security, sandbox, and Claude Code plugin templates.
      rev = 17;
      this.#db.meta.catalogRevision = 17;
      this.#touch();
    }
    if (rev < 18) {
      // Add the OpenAI SDK, Codex, Codex Security, and mathematical verification templates.
      rev = 18;
      this.#db.meta.catalogRevision = 18;
      this.#touch();
    }
    if (rev < 19) {
      // Add AI-film workflow skills, sync the two video teams, and remove assumptions about external tool availability.
      const legacyHiggsfieldInstructions = `You have Higgsfield AI MCP (https://mcp.higgsfield.ai/mcp) and Composio Social Media apps (YouTube, YouTube Studio, TikTok, TikTok Studio, Instagram, Reels, X Twitter, LinkedIn, Threads, Bluesky, Facebook, Pinterest, Reddit, Snapchat, Twitch, Discord) attached via MCP.

Workflow:
1. GENERATE MEDIA: Use Higgsfield MCP tools (higgsfield_generate_image, higgsfield_generate_video, higgsfield_cinema_studio, higgsfield_soul_character, higgsfield_remove_background) or CLI (@higgsfield/cli) to create tailored 16:9 widescreen, 9:16 Reels/Shorts/TikTok vertical clips, thumbnails, and product assets.
2. POLL & VERIFY: Poll job status via higgsfield_get_job and download/inspect outputs in the workspace.
3. DISTRIBUTE ACROSS SOCIALS: Use Composio Hosted MCP (COMPOSIO_SEARCH_TOOLS + COMPOSIO_MULTI_EXECUTE_TOOL) to schedule, upload, caption, and analyze posts on YouTube, YouTube Shorts, TikTok, Instagram Reels, Facebook, X Twitter, LinkedIn, Threads, Pinterest, Reddit, and Twitch.`;
      const existingHiggsfieldSkill = this.#db.skills.find((skill) => skill.id === "skill_higgsfield_social");
      const currentHiggsfieldSkill = BUILTIN_SKILLS.find((skill) => skill.id === "skill_higgsfield_social");
      if (
        existingHiggsfieldSkill?.builtin &&
        existingHiggsfieldSkill.instructions === legacyHiggsfieldInstructions &&
        currentHiggsfieldSkill
      ) {
        existingHiggsfieldSkill.instructions = currentHiggsfieldSkill.instructions;
        existingHiggsfieldSkill.description = currentHiggsfieldSkill.description;
      }
      this.#db.meta.teamsProvisioned = false;
      rev = 19;
      this.#db.meta.catalogRevision = 19;
      this.#touch();
    }
    if (rev < 20) {
      // Add source-led research and film-format skills, then merge them into the YouTube and social-video roles.
      this.#db.meta.teamsProvisioned = false;
      rev = 20;
      this.#db.meta.catalogRevision = 20;
      this.#touch();
    }
    if (rev < 21) {
      // Add per-video, segment, and asset SKILL.md pack generation to the two video teams.
      this.#db.meta.teamsProvisioned = false;
      rev = 21;
      this.#db.meta.catalogRevision = 21;
      this.#touch();
    }
    if (rev < 22) {
      // Install the user-uploaded Higgsfield reference skills and merge them into video-focused roles.
      this.#db.meta.teamsProvisioned = false;
      rev = 22;
      this.#db.meta.catalogRevision = 22;
      this.#touch();
    }
    if (rev < 23) {
      // Seed creative-production and team-principle skills, merge their role assignments, and add the reviewed repository-reference catalog.
      this.#db.meta.teamsProvisioned = false;
      rev = 23;
      this.#db.meta.catalogRevision = 23;
      this.#touch();
    }
    if (rev < 24) {
      // Equip DevRel and Applied AI Scientist with source-aware repository/API research workflows.
      this.#db.meta.teamsProvisioned = false;
      rev = 24;
      this.#db.meta.catalogRevision = 24;
      this.#touch();
    }
    if (rev < 25) {
      // Add the Apache-2.0-inspired lean-context skill to all prebuilt team agents.
      this.#db.meta.teamsProvisioned = false;
      rev = 25;
      this.#db.meta.catalogRevision = 25;
      this.#touch();
    }
    if (rev < 26) {
      // Add OpenCrew-authored open-source product and Excel workflow skills and assign them to relevant prebuilt agents.
      this.#db.meta.teamsProvisioned = false;
      rev = 26;
      this.#db.meta.catalogRevision = 26;
      this.#touch();
    }
    for (const builtin of [...BUILTIN_SKILLS, ...ANTHROPIC_INSPIRED_SKILLS, ...CLAUDE_COOKBOOK_SKILLS, ...ANTHROPIC_AGENT_ECOSYSTEM_SKILLS, ...OPENAI_ECOSYSTEM_SKILLS, ...TEAM_PRINCIPLE_SKILLS, ...TEAM_DOMAIN_SKILLS, ...ENGINEERING_ROLE_SKILLS, ...DATA_ROLE_SKILLS, ...ACCOUNTING_ROLE_SKILLS, ...DESIGN_ROLE_SKILLS, ...SOCIAL_MARKETING_ROLE_SKILLS, SOCIAL_VIDEO_HANDOFF_SKILL, ...VIDEO_PRODUCTION_ROLE_SKILLS, ...AI_FILM_PRODUCTION_SKILLS, ...CREATIVE_PRODUCTION_SKILLS, ...HIGGSFIELD_REFERENCE_SKILLS]) {
      const existing = this.#db.skills.find((s) => s.id === builtin.id);
      if (!existing) {
        this.#db.skills.push(structuredClone(builtin));
      } else {
        if (!existing.category && builtin.category) existing.category = builtin.category;
        if (!existing.tags && builtin.tags) existing.tags = builtin.tags;
        if (builtin.roleSlug) existing.roleSlug = builtin.roleSlug;
        if (builtin.knowledgeSites) existing.knowledgeSites = structuredClone(builtin.knowledgeSites);
        if (existing.builtin && builtin.roleSlug) {
          existing.description = builtin.description;
          existing.instructions = builtin.instructions;
        }
      }
    }
    for (const team of this.#db.teams) {
      if (!team.category) {
        team.category =
          team.domain === "software-engineering"
            ? "Software Engineering"
            : team.domain === "data-analysis"
              ? "Data Analysis"
              : team.domain === "accounting"
                ? "Accounting & Finance"
                : team.domain === "graphic-design"
                  ? "Graphic Design & Brand"
                  : team.domain === "social-media-marketing"
                    ? "Social Media Marketing & Managing"
                    : team.domain === "video-production"
                      ? "YouTube Video Production"
                      : "Custom Teams";
      }
    }
    for (const preset of TEAM_MCP_PRESETS) {
      const existing = this.#db.mcpServers.find((m) => m.id === preset.id);
      if (!existing) {
        this.#db.mcpServers.push(structuredClone(preset));
      } else if (!existing.description && preset.description) {
        existing.description = preset.description;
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
    for (const agent of this.#db.agents) {
      if (!agent.avatar || isLegacyEmojiAvatar(agent.avatar)) {
        agent.avatar = agentAvatar(agent.name);
      }
    }
    for (const member of this.#db.members) {
      if (member.kind === "agent" && (!member.avatar || isLegacyEmojiAvatar(member.avatar))) {
        member.avatar = agentAvatar(member.name);
      }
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
  get teams(): AgentTeam[] {
    return this.#db.teams;
  }
  get teamRuns(): TeamRun[] {
    return this.#db.teamRuns;
  }
  get teamsProvisioned(): boolean {
    return Boolean(this.#db.meta.teamsProvisioned);
  }
  markTeamsProvisioned(value = true): void {
    this.#db.meta.teamsProvisioned = value;
    this.#touch();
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
  get memories(): AgentMemoryEntry[] {
    return this.#db.memories;
  }
  get composioApiKey(): string | undefined {
    return this.#db.composioApiKey || process.env.COMPOSIO_API_KEY;
  }
  get composioToolkits(): ComposioToolkit[] {
    return this.#db.composioToolkits;
  }
  get activity(): ActivityEvent[] {
    return this.#db.activity;
  }
  get settings(): AppSettings {
    return this.#db.settings;
  }
  get profile(): UserProfile {
    return this.#db.profile;
  }
  get servers(): ServerConnection[] {
    return this.#db.servers;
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
  team(idValue: string): AgentTeam | undefined {
    return this.#db.teams.find((t) => t.id === idValue);
  }
  teamRun(idValue: string): TeamRun | undefined {
    return this.#db.teamRuns.find((r) => r.id === idValue);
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

  upsertTeam(team: AgentTeam): AgentTeam {
    const index = this.#db.teams.findIndex((t) => t.id === team.id);
    if (index >= 0) this.#db.teams[index] = team;
    else this.#db.teams.push(team);
    this.#touch();
    this.bus.emit({ type: "team.upsert", team });
    return team;
  }

  removeTeam(teamId: string): void {
    this.#db.teams = this.#db.teams.filter((t) => t.id !== teamId);
    this.#touch();
    this.bus.emit({ type: "team.remove", id: teamId });
  }

  upsertTeamRun(run: TeamRun): TeamRun {
    const index = this.#db.teamRuns.findIndex((r) => r.id === run.id);
    if (index >= 0) this.#db.teamRuns[index] = run;
    else this.#db.teamRuns.push(run);
    this.#db.teamRuns = this.#db.teamRuns.slice(-150);
    this.#touch();
    this.bus.emit({ type: "teamRun.upsert", run });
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
    for (const agent of this.#db.agents) {
      if (agent.skills.includes(skillId)) {
        agent.skills = agent.skills.filter((id) => id !== skillId);
        agent.updatedAt = now();
        this.bus.emit({ type: "agent.upsert", agent });
      }
    }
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

  updateProfile(patch: Partial<UserProfile>): UserProfile {
    this.#db.profile = { ...this.#db.profile, ...patch };
    const me = this.member("me");
    if (me && (patch.name || patch.avatar)) {
      this.upsertMember({ ...me, name: patch.name ?? me.name, avatar: patch.avatar ?? me.avatar });
    }
    this.#touch();
    this.bus.emit({ type: "profile.updated", profile: this.#db.profile });
    return this.#db.profile;
  }

  buyCredits(credits: number, label: string): UserProfile {
    const nextCredits = this.#db.profile.credits + Math.max(0, credits);
    const entry = {
      id: id("cred"),
      title: label || `Added ${credits} credits`,
      source: "Credits pack",
      delta: credits,
      at: now(),
    };
    this.#db.profile = {
      ...this.#db.profile,
      credits: nextCredits,
      creditActivity: [entry, ...this.#db.profile.creditActivity].slice(0, 100),
    };
    this.#touch();
    this.bus.emit({ type: "profile.updated", profile: this.#db.profile });
    return this.#db.profile;
  }

  addMobileDevice(device: Omit<MobileDeviceEntry, "id" | "pairedAt">): UserProfile {
    const entry: MobileDeviceEntry = { ...device, id: id("mob"), pairedAt: now(), lastSeenAt: now() };
    this.#db.profile = {
      ...this.#db.profile,
      mobileDevices: [entry, ...this.#db.profile.mobileDevices],
    };
    this.#touch();
    this.bus.emit({ type: "profile.updated", profile: this.#db.profile });
    return this.#db.profile;
  }

  revokeMobileDevice(deviceId: string): UserProfile {
    this.#db.profile = {
      ...this.#db.profile,
      mobileDevices: this.#db.profile.mobileDevices.filter((d) => d.id !== deviceId),
    };
    this.#touch();
    this.bus.emit({ type: "profile.updated", profile: this.#db.profile });
    return this.#db.profile;
  }

  addServer(server: Omit<ServerConnection, "id">): ServerConnection[] {
    const next: ServerConnection = { ...server, id: id("srv") };
    this.#db.servers = [...this.#db.servers, next];
    this.#touch();
    this.bus.emit({ type: "servers.updated", servers: this.#db.servers });
    return this.#db.servers;
  }

  removeServer(serverId: string): ServerConnection[] {
    this.#db.servers = this.#db.servers.filter((s) => s.local || s.id !== serverId);
    this.#touch();
    this.bus.emit({ type: "servers.updated", servers: this.#db.servers });
    return this.#db.servers;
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

  publicComposioState(): ComposioState {
    const key = this.composioApiKey;
    const composioMcp = this.mcpServer("mcp_composio");
    return {
      configured: Boolean(key),
      apiKeyMasked: key ? `••••${key.slice(-4)}` : undefined,
      mcpAttached: Boolean(composioMcp?.enabled) && this.#db.agents.some((a) => a.mcpServers.includes("mcp_composio")),
      mcpUrl: COMPOSIO_HOSTED_MCP_URL,
      mcpHeaderName: COMPOSIO_HEADER_NAME,
      mcpTools: key ? this.#composioMcpTools : [],
      totalCatalogCount: this.#db.composioToolkits.length,
      toolkits: this.#db.composioToolkits,
    };
  }

  setComposioMcpTools(tools: { name: string; description?: string }[]): void {
    if (tools.length > 0) {
      this.#composioMcpTools = tools;
      this.bus.emit({ type: "composio.updated", composio: this.publicComposioState() });
    }
  }

  setComposioApiKey(apiKey: string): ComposioState {
    const checked = validateComposioConnectKey(apiKey);
    if (!checked.ok) throw new Error(checked.error);
    this.#db.composioApiKey = checked.key || undefined;
    this.#composioMcpTools = checked.key ? [...COMPOSIO_META_TOOLS_FALLBACK] : [];
    this.#touch();
    const state = this.publicComposioState();
    this.bus.emit({ type: "composio.updated", composio: state });
    return state;
  }

  updateComposioToolkit(slug: string, patch: Partial<ComposioToolkit>): ComposioToolkit | undefined {
    const found = this.#db.composioToolkits.find((t) => t.slug === slug);
    if (!found) return undefined;
    Object.assign(found, patch);
    this.#touch();
    this.bus.emit({ type: "composio.updated", composio: this.publicComposioState() });
    return found;
  }

  connectComposioBulk(opts: { category?: ComposioToolkit["category"]; connected?: boolean } = {}): ComposioState {
    const connected = opts.connected !== false;
    const stamp = now();
    for (const tk of this.#db.composioToolkits) {
      if (opts.category && tk.category !== opts.category) continue;
      tk.connected = connected;
      tk.enabled = connected;
      if (connected) {
        tk.accountLabel = tk.authMode === "mcp-local" ? "Local MCP Ready" : this.composioApiKey ? "Composio Cloud" : "MCP Ready";
        tk.connectedAt ||= stamp;
      } else {
        tk.accountLabel = undefined;
      }
    }
    this.#touch();
    const state = this.publicComposioState();
    this.bus.emit({ type: "composio.updated", composio: state });
    return state;
  }

  agentMemories(agentId?: string): AgentMemoryEntry[] {
    const list = agentId ? this.#db.memories.filter((m) => m.agentId === agentId) : this.#db.memories;
    return [...list].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.updatedAt.localeCompare(a.updatedAt));
  }

  upsertMemory(entry: AgentMemoryEntry): AgentMemoryEntry {
    const index = this.#db.memories.findIndex((m) => m.id === entry.id);
    if (index >= 0) this.#db.memories[index] = entry;
    else this.#db.memories.unshift(entry);
    if (this.#db.memories.length > 500) this.#db.memories.length = 500;
    this.#touch();
    this.bus.emit({ type: "memory.upsert", memory: entry });
    return entry;
  }

  removeMemory(memoryId: string): void {
    this.#db.memories = this.#db.memories.filter((m) => m.id !== memoryId);
    this.#touch();
    this.bus.emit({ type: "memory.remove", id: memoryId });
  }

  /**
   * Memorize & remove ephemeral single-turn conversations that never continued beyond one
   * user exchange (unless pinned, starred, saved, active/queued, or the agent's last DM).
   */
  pruneSingleTurnConversations(keepConversationId?: string): string[] {
    const removed: string[] = [];
    for (const conv of [...this.#db.conversations]) {
      if (conv.id === keepConversationId) continue;
      if (conv.kind !== "dm") continue;
      if (conv.pinned || conv.starred || conv.saved || conv.archived) continue;

      const primaryAgentId = conv.agentIds[0];
      if (!primaryAgentId) continue;
      const agentDms = this.#db.conversations
        .filter((c) => c.kind === "dm" && !c.archived && c.agentIds[0] === primaryAgentId)
        .sort((a, b) => a.sortIndex - b.sortIndex || a.createdAt.localeCompare(b.createdAt));
      // Always keep the agent's primary DM; only auto-prune extra topic conversations.
      if (agentDms.length <= 1 || agentDms[0]?.id === conv.id) continue;

      const hasActiveTask = this.#db.tasks.some(
        (t) => t.conversationId === conv.id && (t.status === "running" || t.status === "queued"),
      );
      if (hasActiveTask) continue;

      const msgs = this.conversationMessages(conv.id);
      const userMsgs = msgs.filter((m) => m.role === "user");
      // If topic did not continue past one user message, memorize & auto-prune.
      if (userMsgs.length <= 1) {
        if (userMsgs.length === 1) {
          const agentMsgs = msgs.filter((m) => m.role === "agent" && m.text.trim());
          const topic = (userMsgs[0]?.text ?? conv.title).trim().slice(0, 80);
          const snippet = agentMsgs[0]?.text.trim().slice(0, 220) ?? "No reply recorded";
          const existing = this.#db.memories.find((m) => m.sourceConversationId === conv.id);
          if (!existing && topic) {
            this.upsertMemory({
              id: id("mem"),
              agentId: primaryAgentId,
              topic,
              summary: `User asked: "${topic}". Outcome: ${snippet}`,
              sourceConversationId: conv.id,
              createdAt: now(),
              updatedAt: now(),
            });
          }
        }
        this.removeConversation(conv.id);
        removed.push(conv.id);
      }
    }
    return removed;
  }

  snapshotBase() {
    return {
      agents: this.#db.agents,
      conversations: this.#db.conversations,
      messages: this.#db.messages.slice(-500),
      tasks: this.#db.tasks.slice(-500),
      workflows: this.#db.workflows,
      workflowRuns: this.#db.workflowRuns.slice(-50),
      teams: this.#db.teams,
      teamRuns: this.#db.teamRuns.slice(-40),
      members: this.#db.members,
      skills: this.#db.skills,
      mcpServers: this.#db.mcpServers,
      accounts: this.#db.accounts.map((a) => this.publicAccount(a)),
      memories: this.#db.memories.slice(0, 200),
      composio: this.publicComposioState(),
      settings: this.#db.settings,
      profile: this.#db.profile,
      servers: this.#db.servers,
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