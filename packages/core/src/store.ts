import { dirname, join } from "node:path";
import { lstat, readFile } from "node:fs/promises";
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
  CredentialStoreStatus,
  McpServer,
  Member,
  Message,
  MobileDeviceEntry,
  OpenJevConfig,
  OpenJevState,
  PendingApproval,
  ProviderAccount,
  ReaCraftProject,
  SecretLeaseRecord,
  SecurityAuditEntry,
  SecurityConfig,
  SecurityRedTeamReport,
  SecurityTaintRecord,
  ServerConnection,
  SharedBrainEntry,
  Skill,
  StorePersistenceStatus,
  SofaConfig,
  SofaState,
  TeamRun,
  UserProfile,
  Workflow,
  WorkflowRun,
  McpToolPinRecord,
} from "@opencrew/contracts";
import { defaultAgentApprovalPolicy, DEFAULT_SETTINGS, defaultSecurityConfig } from "@opencrew/contracts";
import { compileSkillEngineering } from "./skill-compiler";
import { EventBus } from "./events";
import { dataPaths } from "./paths";
import { readSecretsFileSync } from "./secrets-store";
import { redactText } from "./redact";
import {
  buildSofaState,
  DEFAULT_SOFA_CONFIG,
  getSofaApiKeySync,
  isSofaEligible,
  normalizeSofaConfig,
  SOFA_KNOWLEDGE_MCP_ID,
  SOFA_MCP_ID,
  SOFA_SKILL_ID,
  type SofaToolInfo,
} from "./sofa";
import {
  DEFAULT_OPENJEV_CONFIG,
  getCachedAvailableModels,
  getOpenJevAllowanceSnapshot,
  getOpenJevApiKeySync,
  maskOpenJevApiKey,
  normalizeOpenJevConfig,
  OPENJEV_MCP_ID,
  OPENJEV_SKILL_ID,
  OPENJEV_TOOLS_META,
} from "./openjev";
import { CRAFT_REA_MCP_ID } from "./craft-rea";
import { VECTOR_STUDIO_MCP_ID, vectorStudioMcpConfig } from "./vector-illustration-craft";
import { makeUniqueEmailAlias } from "./grok-bot-parity";
import { SecurityFirewallEngine } from "./security-firewall";
import { pinAndVerifyMcpTools } from "./security-scanner";
import { writeJsonAtomic, debounced, now, id, agentAvatar, pickColor, isLegacyEmojiAvatar, normalizeBuiltinAvatar } from "./util";
import { ACCOUNTING_ROLE_SKILLS } from "./accounting-roles";
import { BUILTIN_SKILLS, defaultSpecializedTasksForRole } from "./catalog";
import { DATA_ROLE_SKILLS } from "./data-roles";
import { DESIGN_ROLE_SKILLS } from "./design-roles";
import { ENGINEERING_ROLE_SKILLS } from "./engineering-roles";
import { CYBERSECURITY_DEFENSE_SKILLS } from "./security-skills";
import { SHIP_AND_CROSS_SKILLS } from "./ship-skills";
import { ANALYTICS_SKILL_ID, ANALYTICS_SKILL, ANALYTICS_RESOURCE } from "./analytics-workflows";
import { BOOKS_MCP_ID, BOOKS_RESOURCE, BOOKS_SKILL_ID, BOOKS_SKILL } from "./programming-books";
import { programmingBooksMcpConfig, evidenceToolsMcpConfig } from "./catalog";
import { EVIDENCE_MCP_ID } from "./evidence-tools";
import { publicMcpServerUrl, sanitizeMcpServerCredentials } from "./providers/mcp-config";
import { AGENT_CORE_SKILLS, AGENT_CORE_SKILL_IDS } from "./agent-core-skills";
import { LEARNING_RESOURCE, LEARNING_SKILL_ID, LEARNING_SKILL } from "./curriculum-learning";
import { SPEC_KIT_RESOURCE, SPEC_KIT_SKILL_IDS, SPEC_KIT_SKILLS } from "./spec-kit-skills";
import { SOCIAL_MARKETING_ROLE_SKILLS } from "./social-marketing-roles";
import { TEAM_DOMAIN_SKILLS, TEAM_MCP_PRESETS, TEAM_PRINCIPLE_SKILLS, ONLINE_SKILL_CATALOG } from "./team-catalog";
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
  approvals: PendingApproval[];
  sharedBrain: SharedBrainEntry[];
  craftProjects: ReaCraftProject[];
  securityConfig: SecurityConfig;
  securityAudit: SecurityAuditEntry[];
  securityTaints: SecurityTaintRecord[];
  mcpToolPins: McpToolPinRecord[];
  secretLeases: SecretLeaseRecord[];
  lastRedTeamReport?: SecurityRedTeamReport;
  composioApiKey?: string;
  composioToolkits: ComposioToolkit[];
  sofaConfig: SofaConfig;
  openjevConfig: OpenJevConfig;
  settings: AppSettings;
  profile: UserProfile;
  servers: ServerConnection[];
  activity: ActivityEvent[];
  meta: { version: number; createdAt: string; catalogRevision?: number; teamsProvisioned?: boolean; securityPolicyRevision?: number };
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
const DEFAULT_SERVER_COLOR = "#3b82f6";

const SAFE_BACKDROP_UPLOAD_PATH = /^\/api\/uploads\/att_[a-f0-9]{16}_[A-Za-z0-9._-]{1,80}$/;
const SAFE_HEX_COLOR = /^#[0-9a-f]{6}$/i;

function isSafeBackdropSetting(value: unknown): value is string {
  return value === "none" || (typeof value === "string" && SAFE_BACKDROP_UPLOAD_PATH.test(value));
}

function isSafeHexColor(value: unknown): value is string {
  return typeof value === "string" && SAFE_HEX_COLOR.test(value);
}

async function readStoreFile(file: string): Promise<Partial<DbShape>> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      // A dangling symlink is not a fresh installation. Never replace it.
      try { await lstat(file); } catch (statError) {
        if ((statError as NodeJS.ErrnoException).code === "ENOENT") return {};
        throw new Error(`Cannot inspect the existing store at ${file}; no data was overwritten.`, { cause: statError });
      }
    }
    throw new Error(`Cannot read the store at ${file}; no data was overwritten. Inspect the file and restore a trusted backup before restarting.`, { cause: error });
  }
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch (error) {
    throw new Error(`Store JSON at ${file} is invalid; no data was overwritten. Inspect the file and restore a trusted backup before restarting.`, { cause: error });
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(`Store at ${file} is not a JSON object; no data was overwritten.`);
  const object = parsed as Record<string, unknown>;
  for (const key of ["agents", "conversations", "messages", "tasks", "workflows", "workflowRuns", "teams", "teamRuns", "members", "skills", "mcpServers", "accounts", "memories", "approvals", "sharedBrain", "craftProjects", "securityAudit", "securityTaints", "mcpToolPins", "secretLeases", "composioToolkits", "servers", "activity"]) {
    if (key in object && !Array.isArray(object[key])) throw new Error(`Store field ${key} at ${file} is not an array; no data was overwritten.`);
  }
  for (const key of ["settings", "profile", "securityConfig", "sofaConfig", "openjevConfig", "meta"]) {
    const value = object[key];
    if (key in object && (!value || typeof value !== "object" || Array.isArray(value))) throw new Error(`Store field ${key} at ${file} is not an object; no data was overwritten.`);
  }
  return object as Partial<DbShape>;
}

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
  approvals: [],
  sharedBrain: [],
  craftProjects: [],
  securityConfig: defaultSecurityConfig(),
  securityAudit: [],
  securityTaints: [],
  mcpToolPins: [],
  secretLeases: [],
  composioApiKey: DEFAULT_COMPOSIO_API_KEY,
  composioToolkits: [...BUILTIN_COMPOSIO_TOOLKITS],
  sofaConfig: { ...DEFAULT_SOFA_CONFIG },
  openjevConfig: { ...DEFAULT_OPENJEV_CONFIG },
  settings: DEFAULT_SETTINGS,
  profile: DEFAULT_PROFILE,
  servers: DEFAULT_SERVERS,
  activity: [],
  meta: { version: 1, createdAt: now(), catalogRevision: 27, teamsProvisioned: false, securityPolicyRevision: 1 },
};

const MAX_ACTIVITY = 2_000;

/**
 * Local-first JSON store. The file is the source of truth; memory is the working copy.
 * Writes are debounced and atomic so a crash cannot leave a half-written DB.
 */
export class Store {
  readonly bus = new EventBus();
  #db: DbShape = structuredClone(EMPTY);
  readonly firewall: SecurityFirewallEngine = new SecurityFirewallEngine({
    listAuditEntries: () => this.#db.securityAudit,
    appendAuditEntry: (entry) => {
      this.#db.securityAudit.push(entry);
      if (this.#db.securityAudit.length > 800) {
        this.#db.securityAudit.splice(0, this.#db.securityAudit.length - 800);
      }
      this.#touch();
      this.bus.emit({ type: "security.auditAdded", entry });
    },
    listTaints: () => this.#db.securityTaints,
    upsertTaint: (record) => {
      const idx = this.#db.securityTaints.findIndex((t) => t.id === record.id);
      if (idx >= 0) this.#db.securityTaints[idx] = record;
      else this.#db.securityTaints.unshift(record);
      if (this.#db.securityTaints.length > 250) this.#db.securityTaints.length = 250;
      this.#touch();
    },
    getConfig: () => this.#db.securityConfig,
  });
  #composioMcpTools: { name: string; description?: string }[] = [...COMPOSIO_META_TOOLS_FALLBACK];
  #sofaTools: SofaToolInfo[] = [];
  #file: string;
  #flush: ReturnType<typeof debounced>;
  #ready: Promise<void>;
  #writeTail: Promise<void> = Promise.resolve();
  #loadError: unknown;
  #revision = 0;
  #messageIndexById = new Map<string, number>();
  #messagesByConversation = new Map<string, Message[]>();
  #messagePositionsByConversation = new Map<string, Map<string, number>>();
  #persistence: StorePersistenceStatus = { state: "normal", version: 0 };
  #credentialStatus: CredentialStoreStatus = { state: "available", version: 0 };

  constructor(file?: string) {
    this.#file = file ?? dataPaths().dbFile;
    this.#flush = debounced(() => this.#persistNow().catch(() => undefined), 120);
    this.#ready = this.load();
  }

  get ready(): Promise<void> {
    return this.#ready;
  }

  get dbFile(): string {
    return this.#file;
  }

  async load(): Promise<void> {
    try {
      await this.#loadFromDisk();
      this.#loadError = undefined;
    } catch (error) {
      this.#loadError = error;
      throw error;
    }
  }

  async #loadFromDisk(): Promise<void> {
    const loaded = await readStoreFile(this.#file);
    const defaults = structuredClone(EMPTY);
    const settings = { ...DEFAULT_SETTINGS, ...(loaded.settings ?? {}) };
    const agents = (loaded.agents ?? []).map((agent) =>
      isSafeHexColor(agent.color)
        ? agent
        : { ...agent, color: pickColor(typeof agent.name === "string" ? agent.name : "") },
    );
    const servers = (loaded.servers && loaded.servers.length > 0 ? loaded.servers : structuredClone(DEFAULT_SERVERS)).map((server) =>
      isSafeHexColor(server.color)
        ? server
        : { ...server, color: DEFAULT_SERVER_COLOR },
    );
    if (!isSafeBackdropSetting(settings.backdrop)) settings.backdrop = "none";
    if (!isSafeHexColor(settings.chatColor)) settings.chatColor = DEFAULT_SETTINGS.chatColor;
    if (!isSafeHexColor(settings.logoColor)) settings.logoColor = DEFAULT_SETTINGS.logoColor;
    // Migrate only the exact previous default pair; preserve other configured provider/model pairs.
    if (
      loaded.settings?.defaultProvider === "openrouter" &&
      loaded.settings.defaultModel === "deepseek/deepseek-r1:free"
    ) {
      settings.defaultProvider = DEFAULT_SETTINGS.defaultProvider;
      settings.defaultModel = DEFAULT_SETTINGS.defaultModel;
    }
    this.#db = {
      ...defaults,
      ...loaded,
      agents,
      settings,
      profile: { ...DEFAULT_PROFILE, ...(loaded.profile ?? {}) },
      servers,
      accounts: Array.isArray(loaded.accounts) ? loaded.accounts : [],
      memories: Array.isArray(loaded.memories) ? loaded.memories : [],
      approvals: Array.isArray(loaded.approvals) ? loaded.approvals : [],
      sharedBrain: Array.isArray(loaded.sharedBrain) ? loaded.sharedBrain : [],
      craftProjects: Array.isArray(loaded.craftProjects) ? loaded.craftProjects : [],
      securityConfig: loaded.securityConfig ? { ...defaultSecurityConfig(), ...loaded.securityConfig } : defaultSecurityConfig(),
      securityAudit: Array.isArray(loaded.securityAudit) ? loaded.securityAudit : [],
      securityTaints: Array.isArray(loaded.securityTaints) ? loaded.securityTaints : [],
      mcpToolPins: Array.isArray(loaded.mcpToolPins) ? loaded.mcpToolPins : [],
      secretLeases: Array.isArray(loaded.secretLeases) ? loaded.secretLeases : [],
      lastRedTeamReport: loaded.lastRedTeamReport,
      composioApiKey: loaded.composioApiKey || DEFAULT_COMPOSIO_API_KEY,
      composioToolkits: mergeComposioToolkits(loaded.composioToolkits),
      sofaConfig: normalizeSofaConfig(loaded.sofaConfig, DEFAULT_SOFA_CONFIG),
      openjevConfig: normalizeOpenJevConfig(loaded.openjevConfig, DEFAULT_OPENJEV_CONFIG),
      meta: { ...defaults.meta, ...(loaded.meta ?? {}) },
      teams: Array.isArray(loaded.teams) ? loaded.teams : [],
      teamRuns: Array.isArray(loaded.teamRuns) ? loaded.teamRuns : [],
    };
    this.#rebuildMessageIndexes();
    if ((loaded.meta?.securityPolicyRevision ?? 0) < 1) {
      const policyId = "pol_require_approval_sensitive";
      const desktopScriptTool = "desktop_run_creative_script";
      const policies = Array.isArray(this.#db.securityConfig.policies) ? this.#db.securityConfig.policies : [];
      this.#db.securityConfig.policies = policies;
      let approvalPolicy = policies.find((policy) => policy.id === policyId);
      let policyChanged = false;
      if (!approvalPolicy) {
        approvalPolicy = defaultSecurityConfig().policies.find((policy) => policy.id === policyId);
        if (approvalPolicy) {
          policies.push(structuredClone(approvalPolicy));
          policyChanged = true;
        }
      } else if (!approvalPolicy.tools.includes(desktopScriptTool)) {
        approvalPolicy.tools = [...approvalPolicy.tools, desktopScriptTool];
        policyChanged = true;
      }
      this.#db.meta.securityPolicyRevision = 1;
      if (policyChanged || loaded.meta?.securityPolicyRevision !== 1) this.#touch();
    }
    const loadedMcps = this.#db.mcpServers;
    const sanitizedMcps = loadedMcps.map(sanitizeMcpServerCredentials);
    const controlCredentialsFound = sanitizedMcps.some((server, index) => JSON.stringify(server) !== JSON.stringify(loadedMcps[index]));
    this.#db.mcpServers = sanitizedMcps;
    if (controlCredentialsFound) this.#touch();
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
      const builtinTeamAgentPattern = /^agent_(se|da|acc|gd|smm)_/;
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
      // Trigger idempotent prebuilt team merge so skill_token_optimization & 9 token-optimizer MCP servers sync cleanly
      this.#db.meta.teamsProvisioned = false;
      rev = 12;
      this.#db.meta.catalogRevision = 12;
      this.#touch();
    }
    if (rev < 13) {
      // Trigger idempotent merge for MIT commercial Office/Desktop automation skills & MCP servers
      this.#db.meta.teamsProvisioned = false;
      rev = 13;
      this.#db.meta.catalogRevision = 13;
      this.#touch();
    }
    if (rev < 14) {
      // Trigger idempotent merge so Security Engineer gains AppSec Watchdog, Threat Defender, AI Prompt Shield, Integrity & Honeypot skills
      this.#db.meta.teamsProvisioned = false;
      rev = 14;
      this.#db.meta.catalogRevision = 14;
      this.#touch();
    }
    if (rev < 15) {
      // Upgrade all Software Engineering roles (Code Ship / 4-stage Verified Review / SDLC / Line-by-line bug fix),
      // attach cross-cutting memory/verify/safety skills across all agents, and equip standalone coding agents with mcp_code_ship
      const codingRoleRx = /engineer|developer|architect|devops|sre|review|qa|test|security|frontend|backend|full[- ]?stack|reverse/i;
      const crossSkillIds = ["skill_cross_memory_rules", "skill_cross_outcome_verify", "skill_cross_hooks_safety"];
      const seShipSkills = ["skill_ship_lifecycle", "skill_ship_line_by_line_review", "skill_ship_bug_root_cause"];
      for (const agent of this.#db.agents) {
        const isCoder =
          agent.id.startsWith("agent_se_") ||
          codingRoleRx.test(agent.role) ||
          agent.skills.some((s) => s === "skill_code_review" || s === "skill_write_tests" || s === "skill_security_audit");
        const nextSkills = new Set([...agent.skills, ...crossSkillIds]);
        if (isCoder) {
          for (const sid of seShipSkills) nextSkills.add(sid);
          if (!agent.mcpServers.includes("mcp_code_ship")) {
            agent.mcpServers = [...agent.mcpServers, "mcp_code_ship"];
          }
        }
        agent.skills = Array.from(nextSkills);
        agent.specializedTasks = defaultSpecializedTasksForRole(agent.role, agent.skills);
      }
      this.#db.meta.teamsProvisioned = false;
      rev = 15;
      this.#db.meta.catalogRevision = 15;
      this.#touch();
    }
    if (rev < 16) {
      // Remove legacy third-party Ship/Approvals branding across agents, workflows, teams & MCP metadata
      const sanitizeCopy = (text: string): string =>
        text
          .replace(/Claude Ship/g, "Code Ship")
          .replace(/Claude Approvals/g, "Ship Approvals")
          .replace(/Claude Code Review/g, "Verified Code Review")
          .replace(/Claude Tag/g, "Incident Tag")
          .replace(/\.claude\//g, ".opencrew/")
          .replace(/CLAUDE\.md\/AGENTS\.md/g, "AGENTS.md")
          .replace(/CLAUDE\.md\/MEMORY\.md/g, "AGENTS.md/MEMORY.md")
          .replace(/CLAUDE\.md/g, "AGENTS.md")
          .replace(/\/doctor prompt-audit/g, "prompt-audit")
          .replace(/@claude/g, "@steward");
      for (const agent of this.#db.agents) {
        if (agent.instructions) agent.instructions = sanitizeCopy(agent.instructions);
        agent.specializedTasks = defaultSpecializedTasksForRole(agent.role, agent.skills);
      }
      for (const wf of this.#db.workflows) {
        wf.name = sanitizeCopy(wf.name);
        wf.description = sanitizeCopy(wf.description);
        for (const step of wf.steps) {
          step.title = sanitizeCopy(step.title);
          if (step.prompt) step.prompt = sanitizeCopy(step.prompt);
        }
      }
      for (const team of this.#db.teams) {
        team.description = sanitizeCopy(team.description);
        if (team.principles) {
          team.principles.contextStrategy = sanitizeCopy(team.principles.contextStrategy);
          team.principles.orchestratorPolicy = sanitizeCopy(team.principles.orchestratorPolicy);
          team.principles.harnessRules = team.principles.harnessRules.map(sanitizeCopy);
        }
        if (Array.isArray(team.qualityChecklist)) {
          team.qualityChecklist = team.qualityChecklist.map(sanitizeCopy);
        }
        if (Array.isArray(team.resources)) {
          team.resources = team.resources.map((res) => {
            const fresh = ONLINE_SKILL_CATALOG.find((c) => c.id === res.id);
            return fresh ? structuredClone(fresh) : { ...res, title: sanitizeCopy(res.title), description: sanitizeCopy(res.description) };
          });
        }
      }
      this.#db.meta.teamsProvisioned = false;
      rev = 16;
      this.#db.meta.catalogRevision = 16;
      this.#touch();
    }
    if (rev < 17) {
      // Ensure every standalone and team agent gets dedicated Virtual Machine + Virtual Browser skills & MCPs
      for (const agent of this.#db.agents) {
        if (!agent.skills.includes("skill_virtual_machine")) agent.skills.push("skill_virtual_machine");
        if (!agent.skills.includes("skill_browser")) agent.skills.push("skill_browser");
        if (!agent.mcpServers.includes("mcp_vm")) agent.mcpServers.push("mcp_vm");
        if (!agent.mcpServers.includes("mcp_browser")) agent.mcpServers.push("mcp_browser");
      }
      rev = 17;
      this.#db.meta.catalogRevision = 17;
      this.#touch();
    }
    if (rev < 18) {
      // Attach Stack Overflow for Agents (SOFA) skill + MCPs across Software Engineering team agents & standalone/single agents
      const codingRoleRx = /engineer|developer|architect|devops|sre|review|qa|test|security|frontend|backend|full[- ]?stack|reverse/i;
      for (const agent of this.#db.agents) {
        if (!agent.skills.includes(SOFA_SKILL_ID)) agent.skills.push(SOFA_SKILL_ID);
        const isSeOrSingle =
          !agent.teamOnly ||
          agent.id.startsWith("agent_se_") ||
          codingRoleRx.test(agent.role);
        if (isSeOrSingle) {
          if (!agent.mcpServers.includes(SOFA_MCP_ID)) agent.mcpServers.push(SOFA_MCP_ID);
          if (!agent.mcpServers.includes(SOFA_KNOWLEDGE_MCP_ID)) agent.mcpServers.push(SOFA_KNOWLEDGE_MCP_ID);
        }
      }
      this.#db.meta.teamsProvisioned = false;
      rev = 18;
      this.#db.meta.catalogRevision = 18;
      this.#touch();
    }
    if (rev < 19) {
      // Expand universal configurable SOFA coverage across ALL single agents & ALL team agents & ALL AI models
      this.#db.sofaConfig = normalizeSofaConfig(this.#db.sofaConfig, DEFAULT_SOFA_CONFIG);
      for (const agent of this.#db.agents) {
        const elig = isSofaEligible({
          agent,
          teams: this.#db.teams,
          config: this.#db.sofaConfig,
        });
        if (elig.eligible) {
          if (!agent.skills.includes(SOFA_SKILL_ID)) agent.skills.push(SOFA_SKILL_ID);
          if (!agent.mcpServers.includes(SOFA_MCP_ID)) agent.mcpServers.push(SOFA_MCP_ID);
          if (!agent.mcpServers.includes(SOFA_KNOWLEDGE_MCP_ID)) agent.mcpServers.push(SOFA_KNOWLEDGE_MCP_ID);
        }
      }
      this.#db.meta.teamsProvisioned = false;
      rev = 19;
      this.#db.meta.catalogRevision = 19;
      this.#touch();
    }
    if (rev < 20) {
      // Ensure every single & team agent has upgraded PDF/Excel/Document Studio & Desktop Control attached
      for (const agent of this.#db.agents) {
        if (!agent.skills.includes("skill_local_office_desktop")) agent.skills.push("skill_local_office_desktop");
        if (!agent.mcpServers.includes("mcp_local_office")) agent.mcpServers.push("mcp_local_office");
        if (!agent.mcpServers.includes("mcp_desktop_control")) agent.mcpServers.push("mcp_desktop_control");
      }
      rev = 20;
      this.#db.meta.catalogRevision = 20;
      this.#touch();
    }
    if (rev < 21) {
      // Equip every single & team agent with OpenJev System One Token Optimizer (skill_openjev + mcp_openjev)
      this.#db.openjevConfig = normalizeOpenJevConfig(this.#db.openjevConfig, DEFAULT_OPENJEV_CONFIG);
      if (this.#db.openjevConfig.enabled && this.#db.openjevConfig.applyToAllAgents) {
        for (const agent of this.#db.agents) {
          if (!agent.skills.includes(OPENJEV_SKILL_ID)) agent.skills.push(OPENJEV_SKILL_ID);
          if (!agent.mcpServers.includes(OPENJEV_MCP_ID)) agent.mcpServers.push(OPENJEV_MCP_ID);
        }
      }
      rev = 21;
      this.#db.meta.catalogRevision = 21;
      this.#touch();
    }
    if (rev < 22) {
      // Upgrade agents with Ask-First approval defaults, dedicated email aliases, and built-in Craft & REA MCP
      const usedAliases = new Set<string>(
        this.#db.agents.map((a) => (a.emailAlias ?? "").toLowerCase()).filter(Boolean),
      );
      for (const agent of this.#db.agents) {
        if (!agent.approvalPolicy) {
          agent.approvalPolicy = defaultAgentApprovalPolicy();
        }
        if (!agent.emailAlias) {
          agent.emailAlias = makeUniqueEmailAlias(agent.name, usedAliases);
          usedAliases.add(agent.emailAlias.toLowerCase());
        }
        if (!agent.mcpServers.includes(CRAFT_REA_MCP_ID)) {
          agent.mcpServers.push(CRAFT_REA_MCP_ID);
        }
      }
      rev = 22;
      this.#db.meta.catalogRevision = 22;
      this.#touch();
    }
    if (rev < 23) {
      if (!this.#db.securityConfig) {
        this.#db.securityConfig = defaultSecurityConfig();
      }
      if (!this.#db.settings.pinnedNavItems.includes("security")) {
        // Security stays accessible from Command Center, Settings, More views, and Command Palette cleanly
      }
      rev = 23;
      this.#db.meta.catalogRevision = 23;
      this.#touch();
    }
    if (rev < 24) {
      const svgCraftAgents = new Set([
        "agent_gd_creative_lead",
        "agent_gd_motion",
        "agent_gd_product",
        "agent_gd_critic",
        "agent_gd_studio",
        "agent_gd_technologist",
      ]);
      for (const agent of this.#db.agents) {
        if (svgCraftAgents.has(agent.id) && !agent.skills.includes("skill_gd_svg_icon_craft")) {
          agent.skills.push("skill_gd_svg_icon_craft");
        }
      }
      const gdTeam = this.#db.teams.find((t) => t.id === "team_graphic_design");
      const jiggResource = ONLINE_SKILL_CATALOG.find((r) => r.id === "res_site_jiggicons");
      if (gdTeam && jiggResource && !gdTeam.resources.some((r) => r.id === jiggResource.id)) {
        gdTeam.resources.push(structuredClone(jiggResource));
      }
      rev = 24;
      this.#db.meta.catalogRevision = 24;
      this.#touch();
    }
    if (rev < 25) {
      const vectorAgents = new Set([
        "agent_gd_creative_lead",
        "agent_gd_motion",
        "agent_gd_campaign",
        "agent_gd_editorial",
        "agent_gd_packaging",
        "agent_gd_product",
        "agent_gd_critic",
        "agent_gd_studio",
        "agent_gd_technologist",
        "agent_gd_qa",
      ]);
      for (const agent of this.#db.agents) {
        if (vectorAgents.has(agent.id)) {
          for (const sid of [
            "skill_gd_vector_illustration_craft",
            "skill_gd_logo_brand_geometry",
            "skill_gd_craft_anything_design_study",
          ]) {
            if (!agent.skills.includes(sid)) agent.skills.push(sid);
          }
          if (!agent.mcpServers.includes("mcp_vector_studio")) {
            agent.mcpServers.push("mcp_vector_studio");
          }
        }
      }
      const gdTeam = this.#db.teams.find((t) => t.id === "team_graphic_design");
      if (gdTeam) {
        for (const rid of [
          "res_mcp_recraft_remote",
          "res_site_recraft_logo",
          "res_site_ideogram_vectorizer",
          "res_repo_comfyui_recraft",
          "res_repo_vtracer",
          "res_repo_starvector",
          "res_repo_unlimited_svg",
          "res_repo_omnisvg",
          "res_repo_diffvg",
          "res_repo_svgrender_dreamer",
          "res_repo_chat2svg",
          "res_mcp_illustrator_local",
          "res_repo_craft_anything",
        ]) {
          const item = ONLINE_SKILL_CATALOG.find((r) => r.id === rid);
          if (item && !gdTeam.resources.some((r) => r.id === item.id)) {
            gdTeam.resources.push(structuredClone(item));
          }
        }
      }
      this.#db.meta.teamsProvisioned = false;
      rev = 25;
      this.#db.meta.catalogRevision = 25;
      this.#touch();
    }
    if (rev < 26) {
      const vectorAgents = new Set([
        "agent_gd_creative_lead",
        "agent_gd_motion",
        "agent_gd_campaign",
        "agent_gd_editorial",
        "agent_gd_packaging",
        "agent_gd_product",
        "agent_gd_critic",
        "agent_gd_studio",
        "agent_gd_technologist",
        "agent_gd_qa",
      ]);
      for (const agent of this.#db.agents) {
        if (vectorAgents.has(agent.id)) {
          if (!agent.skills.includes("skill_gd_recraft_complex_vector_craft")) {
            agent.skills.push("skill_gd_recraft_complex_vector_craft");
          }
          if (!agent.mcpServers.includes(VECTOR_STUDIO_MCP_ID)) {
            agent.mcpServers.push(VECTOR_STUDIO_MCP_ID);
          }
        }
      }
      this.#db.meta.teamsProvisioned = false;
      rev = 26;
      this.#db.meta.catalogRevision = 26;
      this.#touch();
    }
    if (rev < 27) {
      for (const agent of this.#db.agents) {
        for (const sid of SPEC_KIT_SKILL_IDS) {
          if (!agent.skills.includes(sid)) {
            agent.skills.push(sid);
          }
        }
      }
      const seTeam = this.#db.teams.find((t) => t.id === "team_software_eng");
      if (seTeam && !seTeam.resources.some((resource) => resource.id === SPEC_KIT_RESOURCE.id)) {
        seTeam.resources.push(structuredClone(SPEC_KIT_RESOURCE));
      }
      this.#db.meta.teamsProvisioned = false;
      rev = 27;
      this.#db.meta.catalogRevision = 27;
      this.#touch();
    }
    if (rev < 28) {
      for (const agent of this.#db.agents) {
        if (!agent.skills.includes(LEARNING_SKILL_ID)) agent.skills.push(LEARNING_SKILL_ID);
      }
      const team = this.#db.teams.find((t) => t.id === "team_software_eng");
      if (team && !team.resources.some((r) => r.id === LEARNING_RESOURCE.id)) team.resources.push(structuredClone(LEARNING_RESOURCE));
      this.#db.meta.teamsProvisioned = false;
      rev = 28;
      this.#db.meta.catalogRevision = 28;
      this.#touch();
    }
    if (rev < 29) {
      if (!this.#db.mcpServers.some((m) => m.id === BOOKS_MCP_ID)) this.#db.mcpServers.push(programmingBooksMcpConfig());
      const team = this.#db.teams.find((t) => t.id === "team_software_eng");
      const teamIds = new Set(team?.members.map((m) => m.agentId) ?? []);
      for (const agent of this.#db.agents) {
        if (!agent.skills.includes(BOOKS_SKILL_ID)) agent.skills.push(BOOKS_SKILL_ID);
        if ((teamIds.has(agent.id) || agent.id.startsWith("agent_se_")) && !agent.mcpServers.includes(BOOKS_MCP_ID)) agent.mcpServers.push(BOOKS_MCP_ID);
      }
      if (team && !team.resources.some((r) => r.id === BOOKS_RESOURCE.id)) team.resources.push(structuredClone(BOOKS_RESOURCE));
      this.#db.meta.teamsProvisioned = false;
      rev = 29;
      this.#db.meta.catalogRevision = 29;
      this.#touch();
    }
    if (rev < 30) {
      for (const agent of this.#db.agents) if (!agent.skills.includes(ANALYTICS_SKILL_ID)) agent.skills.push(ANALYTICS_SKILL_ID);
      const team = this.#db.teams.find((t) => t.id === "team_data_analysis");
      if (team && !team.resources.some((r) => r.id === ANALYTICS_RESOURCE.id)) team.resources.push(structuredClone(ANALYTICS_RESOURCE));
      this.#db.meta.teamsProvisioned = false;
      rev = 30;
      this.#db.meta.catalogRevision = 30;
      this.#touch();
    }
    if (rev < 31) {
      if (!this.#db.mcpServers.some((m) => m.id === EVIDENCE_MCP_ID)) this.#db.mcpServers.push(evidenceToolsMcpConfig());
      for (const agent of this.#db.agents) if (!agent.mcpServers.includes(EVIDENCE_MCP_ID)) agent.mcpServers.push(EVIDENCE_MCP_ID);
      rev = 31;
      this.#db.meta.catalogRevision = 31;
      this.#touch();
    }
    if (rev < 32) {
      for (const agent of this.#db.agents) {
        agent.skills = Array.from(new Set([...agent.skills, ...AGENT_CORE_SKILL_IDS]));
      }
      rev = 32;
      this.#db.meta.catalogRevision = 32;
      this.#touch();
    }
    if (rev < 33) {
      for (const agent of this.#db.agents) {
        const oldName = agent.name;
        const newName = oldName === "E2E Nightly Auditor" && agent.marketplaceTemplateId === "tpl_nightly_audit"
          ? "Nightly Audit Engineer"
          : oldName === "E2E Build Sentinel" && agent.role === "Focused Engineering Specialist"
            ? "Build Reliability Engineer" : oldName;
        agent.name = newName;
        agent.avatar = normalizeBuiltinAvatar(agent.avatar);
        const member = this.#db.members.find((m) => m.kind === "agent" && m.id === `member_${agent.id}`);
        if (member) {
          if (member.name === oldName) member.name = newName;
          member.avatar = normalizeBuiltinAvatar(member.avatar);
        }
        if (oldName !== newName) {
          for (const conversation of this.#db.conversations) {
            if (conversation.agentIds.length === 1 && conversation.agentIds[0] === agent.id && conversation.title === oldName) conversation.title = newName;
          }
          for (const workflow of this.#db.workflows) {
            if (workflow.steps.some((step) => step.agentId === agent.id) && (workflow.name === `${oldName} Routine` || workflow.name === `${oldName}: Nightly Repo Audit`)) {
              workflow.name = newName + workflow.name.slice(oldName.length);
            }
          }
        }
      }
      rev = 33;
      this.#db.meta.catalogRevision = 33;
      this.#touch();
    }
    if (rev < 34) {
      // Prior releases defaulted every new agent to automatic provider approvals.
      // Reset that implicit opt-in once; users can explicitly re-enable ACP one-time approvals.
      for (const agent of this.#db.agents) agent.autoApprove = false;
      rev = 34;
      this.#db.meta.catalogRevision = 34;
      this.#touch();
    }
    if (rev < 35) {
      // Add outcome-first prompting to all agents and the complete local SDLC/Ship
      // playbook to engineering agents. Preserve all user-selected skills and settings.
      const codingRoleRx = /engineer|developer|programmer|coder|software|architect|devops|sre|review|qa|test|security|frontend|backend|full[- ]?stack|reverse/i;
      const engineeringSkillIds = [
        "skill_ship_lifecycle",
        "skill_ship_line_by_line_review",
        "skill_ship_bug_root_cause",
        "skill_sdlc_spec_plan",
        "skill_sdlc_hooks_worktrees",
      ];
      for (const agent of this.#db.agents) {
        const isCoder = agent.id.startsWith("agent_se_") || codingRoleRx.test(agent.role) ||
          agent.skills.some((skillId) => ["skill_code_review", "skill_write_tests", "skill_security_audit"].includes(skillId));
        const nextSkills = new Set([...agent.skills, "skill_prompt_engineering_52"]);
        if (isCoder) {
          for (const skillId of engineeringSkillIds) nextSkills.add(skillId);
          if (!agent.mcpServers.includes("mcp_code_ship")) agent.mcpServers.push("mcp_code_ship");
        }
        agent.skills = Array.from(nextSkills);
        agent.autoMemoryEnabled ??= true;
        if (!agent.specializedTasks?.length) agent.specializedTasks = defaultSpecializedTasksForRole(agent.role, agent.skills);
      }
      this.#db.meta.teamsProvisioned = false;
      rev = 35;
      this.#db.meta.catalogRevision = 35;
      this.#touch();
    }
    for (const builtin of [...BUILTIN_SKILLS, ...TEAM_PRINCIPLE_SKILLS, ...TEAM_DOMAIN_SKILLS, ...SHIP_AND_CROSS_SKILLS, ...SPEC_KIT_SKILLS, LEARNING_SKILL, BOOKS_SKILL, ANALYTICS_SKILL, ...AGENT_CORE_SKILLS, ...ENGINEERING_ROLE_SKILLS, ...CYBERSECURITY_DEFENSE_SKILLS, ...DATA_ROLE_SKILLS, ...ACCOUNTING_ROLE_SKILLS, ...DESIGN_ROLE_SKILLS, ...SOCIAL_MARKETING_ROLE_SKILLS]) {
      const existing = this.#db.skills.find((s) => s.id === builtin.id);
      if (!existing) {
        this.#db.skills.push(structuredClone(builtin));
      } else {
        if (!existing.category && builtin.category) existing.category = builtin.category;
        if (builtin.tags) existing.tags = [...builtin.tags];
        if (builtin.roleSlug) existing.roleSlug = builtin.roleSlug;
        if (builtin.knowledgeSites) existing.knowledgeSites = structuredClone(builtin.knowledgeSites);
        if (existing.builtin) {
          existing.name = builtin.name;
          existing.description = builtin.description;
          existing.instructions = builtin.instructions;
        }
      }
    }
    for (let i = 0; i < this.#db.skills.length; i++) {
      const sk = this.#db.skills[i]!;
      if (!sk.engineeringSpec || !sk.tokenMetrics || !sk.topic || !sk.neuralMetrics) {
        this.#db.skills[i] = compileSkillEngineering(sk);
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
                    : "Custom Teams";
      }
    }
    for (const preset of TEAM_MCP_PRESETS) {
      const existing = this.#db.mcpServers.find((m) => m.id === preset.id);
      if (!existing) {
        this.#db.mcpServers.push(structuredClone(preset));
      } else if (existing.id === "mcp_code_ship" || (!existing.description && preset.description)) {
        existing.name = preset.name;
        if (preset.description) existing.description = preset.description;
      }
    }
    if (!this.#db.mcpServers.some((m) => m.id === VECTOR_STUDIO_MCP_ID)) {
      this.#db.mcpServers.push(
        vectorStudioMcpConfig({
          url: "http://127.0.0.1:4777",
          token: "",
          dataDir: dirname(this.#file),
        }),
      );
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
    // Catalog migrations and default seeding also insert MCP records directly; keep
    // the credential invariant true after those paths, not just for loaded/upserted rows.
    const finalizedMcps = this.#db.mcpServers.map(sanitizeMcpServerCredentials);
    if (finalizedMcps.some((server, index) => JSON.stringify(server) !== JSON.stringify(this.#db.mcpServers[index]))) {
      this.#db.mcpServers = finalizedMcps;
      this.#touch();
    }
  }

  get persistenceStatus(): StorePersistenceStatus {
    return { ...this.#persistence };
  }

  async persist(): Promise<void> {
    // An explicit save (including server shutdown) supersedes the debounce timer.
    // Wait for a timer callback that already started so it cannot write after teardown.
    await this.#flush.cancel();
    await this.#persistNow();
  }

  async #persistNow(): Promise<void> {
    try {
      // A failed initial load must never be followed by saving default data.
      await this.#ready;
      if (this.#loadError) throw this.#loadError;
      let revisionWritten = -1;
      const write = this.#writeTail.then(() => {
        if (this.#loadError) throw this.#loadError;
        revisionWritten = this.#revision;
        return writeJsonAtomic(this.#file, this.#db);
      });
      this.#writeTail = write.catch(() => undefined);
      await write;
      // Do not clear an earlier failure while newer mutations remain pending.
      if (this.#persistence.state === "save-failed" && revisionWritten === this.#revision && !this.#loadError) {
        this.#persistence = { state: "normal", version: this.#persistence.version + 1 };
        this.bus.emit({ type: "store.persistence", status: this.persistenceStatus });
      }
    } catch (error) {
      console.error("Store save failed; recent changes may not be durable.", error);
      this.#persistence = { state: "save-failed", version: this.#persistence.version + 1 };
      this.bus.emit({ type: "store.persistence", status: this.persistenceStatus });
      throw error;
    }
  }

  #touch(): void {
    this.#revision++;
    this.#flush();
  }

  #rebuildMessageIndexes(): void {
    this.#messageIndexById.clear();
    this.#messagesByConversation.clear();
    this.#messagePositionsByConversation.clear();
    for (let index = 0; index < this.#db.messages.length; index++) {
      const message = this.#db.messages[index]!;
      let messages = this.#messagesByConversation.get(message.conversationId);
      let positions = this.#messagePositionsByConversation.get(message.conversationId);
      if (!messages) {
        messages = [];
        positions = new Map();
        this.#messagesByConversation.set(message.conversationId, messages);
        this.#messagePositionsByConversation.set(message.conversationId, positions);
      }
      if (!this.#messageIndexById.has(message.id)) this.#messageIndexById.set(message.id, index);
      if (!positions!.has(message.id)) positions!.set(message.id, messages.length);
      messages.push(message);
    }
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
  get catalogRevision(): number {
    return Number(this.#db.meta.catalogRevision ?? 1);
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
    return this.#db.mcpServers.map((server) => structuredClone(server));
  }
  get accounts(): ProviderAccount[] {
    return this.#db.accounts;
  }
  get memories(): AgentMemoryEntry[] {
    return this.#db.memories;
  }
  get approvals(): PendingApproval[] {
    return this.#db.approvals;
  }
  get sharedBrain(): SharedBrainEntry[] {
    return this.#db.sharedBrain;
  }
  get craftProjects(): ReaCraftProject[] {
    return this.#db.craftProjects;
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
    const index = this.#messageIndexById.get(idValue);
    return index === undefined ? undefined : this.#db.messages[index];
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
    const server = this.#db.mcpServers.find((s) => s.id === idValue);
    return server ? structuredClone(server) : undefined;
  }

  // ---- mutations ---------------------------------------------------------

  upsertAgent(agent: Agent): Agent {
    if (!isSafeHexColor(agent.color)) agent.color = pickColor(agent.name);
    const index = this.#db.agents.findIndex((a) => a.id === agent.id);
    if (index >= 0) this.#db.agents[index] = agent;
    else {
      // Cover direct creation paths in addition to AgentRuntime.createAgent.
      // Existing agents can still explicitly change their own skill assignments.
      agent.skills = Array.from(new Set([...agent.skills, ...AGENT_CORE_SKILL_IDS]));
      this.#db.agents.push(agent);
    }
    this.#touch();
    this.bus.emit({ type: "agent.upsert", agent: this.publicAgent(agent) });
    return agent;
  }

  removeAgent(agentId: string): boolean {
    const before = this.#db.agents.length;
    this.#db.agents = this.#db.agents.filter((a) => a.id !== agentId);
    if (this.#db.agents.length === before) return false;
    for (const team of this.#db.teams) {
      if (team.members.some((m) => m.agentId === agentId)) {
        team.members = team.members.filter((m) => m.agentId !== agentId);
        team.updatedAt = now();
        this.bus.emit({ type: "team.upsert", team });
      }
    }
    for (const conv of this.#db.conversations) {
      if (conv.agentIds.includes(agentId)) {
        conv.agentIds = conv.agentIds.filter((id) => id !== agentId);
        this.bus.emit({ type: "conversation.upsert", conversation: conv });
      }
    }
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
    this.#rebuildMessageIndexes();
    this.#touch();
    this.bus.emit({ type: "conversation.remove", id: conversationId });
  }

  upsertMessage(message: Message): Message {
    const index = this.#messageIndexById.get(message.id);
    const previous = index === undefined ? undefined : this.#db.messages[index];
    if (index !== undefined) {
      this.#db.messages[index] = message;
      if (previous?.conversationId === message.conversationId) {
        const localIndex = this.#messagePositionsByConversation.get(message.conversationId)?.get(message.id);
        const localMessages = this.#messagesByConversation.get(message.conversationId);
        if (localIndex !== undefined && localMessages) localMessages[localIndex] = message;
        else this.#rebuildMessageIndexes();
      } else {
        // Message ids normally stay in one conversation; rebuild safely if a sync
        // or import moves one so both conversation-local indexes remain coherent.
        this.#rebuildMessageIndexes();
      }
    } else {
      const newIndex = this.#db.messages.length;
      this.#db.messages.push(message);
      this.#messageIndexById.set(message.id, newIndex);
      let localMessages = this.#messagesByConversation.get(message.conversationId);
      let localPositions = this.#messagePositionsByConversation.get(message.conversationId);
      if (!localMessages) {
        localMessages = [];
        localPositions = new Map();
        this.#messagesByConversation.set(message.conversationId, localMessages);
        this.#messagePositionsByConversation.set(message.conversationId, localPositions);
      }
      localPositions!.set(message.id, localMessages.length);
      localMessages.push(message);
    }
    const conversation = this.conversation(message.conversationId);
    if (conversation) {
      // Streaming, plans and reactions update an existing message many times.
      // Count only new messages and do not let older updates replace the latest preview.
      const localMessages = this.#messagesByConversation.get(conversation.id);
      const latest = localMessages?.[localMessages.length - 1];
      if (latest?.id === message.id) {
        conversation.lastMessageAt = message.createdAt;
        conversation.lastMessagePreview = message.text.slice(0, 140) ||
          (message.attachments.length ? "📎 Attachment" : message.role === "agent" ? "Working…" : "");
      }
      if (index === undefined && message.role === "agent") conversation.unread += 1;
      this.upsertConversation(conversation);
    }
    this.#touch();
    this.bus.emit({ type: "message.upsert", message });
    return message;
  }

  replaceConversationMessages(conversationId: string, messages: Message[]): Message[] {
    this.#db.messages = [
      ...this.#db.messages.filter((m) => m.conversationId !== conversationId),
      ...messages,
    ];
    this.#rebuildMessageIndexes();
    const conversation = this.conversation(conversationId);
    const last = messages[messages.length - 1];
    if (conversation) {
      conversation.lastMessageAt = last?.createdAt ?? conversation.createdAt;
      conversation.lastMessagePreview = last?.text.slice(0, 140) || "Context compacted";
      this.upsertConversation(conversation);
    }
    this.#touch();
    this.bus.emit({ type: "conversation.messagesReplaced", conversationId, messages });
    return messages;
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
    if (index >= 0) this.#db.workflowRuns.splice(index, 1);
    // Most recently updated terminal runs must remain in the bounded history.
    this.#db.workflowRuns.push(run);
    // Never evict in-flight runs: their task/approval linkage is needed to
    // finish or cancel them. Keep a separate bounded tail of terminal history.
    const activeRuns = this.#db.workflowRuns.filter((r) => r.status === "running" || r.status === "waiting-approval");
    const terminalRuns = this.#db.workflowRuns.filter((r) => r.status !== "running" && r.status !== "waiting-approval").slice(-200);
    const kept = new Set([...activeRuns, ...terminalRuns]);
    this.#db.workflowRuns = this.#db.workflowRuns.filter((r) => kept.has(r));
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
    const compiled =
      !skill.engineeringSpec || !skill.tokenMetrics || !skill.topic || !skill.neuralMetrics
        ? compileSkillEngineering(skill)
        : skill;
    const index = this.#db.skills.findIndex((s) => s.id === compiled.id);
    if (index >= 0) this.#db.skills[index] = compiled;
    else this.#db.skills.push(compiled);
    this.#touch();
    this.bus.emit({ type: "skill.upsert", skill: compiled });
    if ((compiled.tags ?? []).includes("sofa") || compiled.id.startsWith("skill_sofa_")) {
      this.bus.emit({ type: "sofa.updated", sofa: this.publicSofaState() });
    }
    return compiled;
  }

  removeSkill(skillId: string): void {
    this.#db.skills = this.#db.skills.filter((s) => s.id !== skillId);
    for (const agent of this.#db.agents) {
      if (agent.skills.includes(skillId)) {
        agent.skills = agent.skills.filter((id) => id !== skillId);
        agent.updatedAt = now();
        this.bus.emit({ type: "agent.upsert", agent: this.publicAgent(agent) });
      }
    }
    this.#touch();
    this.bus.emit({ type: "skill.remove", id: skillId });
    if (skillId.startsWith("skill_sofa_")) {
      this.bus.emit({ type: "sofa.updated", sofa: this.publicSofaState() });
    }
  }

  upsertMcp(server: McpServer): McpServer {
    const cleanServer = sanitizeMcpServerCredentials(server);
    const index = this.#db.mcpServers.findIndex((s) => s.id === cleanServer.id);
    if (index >= 0) this.#db.mcpServers[index] = cleanServer;
    else this.#db.mcpServers.push(cleanServer);
    this.#touch();
    this.bus.emit({ type: "mcp.upsert", server: this.publicMcpServer(cleanServer) });
    if (cleanServer.id === SOFA_MCP_ID || cleanServer.id === SOFA_KNOWLEDGE_MCP_ID) {
      this.bus.emit({ type: "sofa.updated", sofa: this.publicSofaState() });
    }
    // Never return the Store-owned record: subsequent changes must re-enter
    // upsertMcp so the reserved credential rules are applied again.
    return structuredClone(cleanServer);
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
    const safePatch: Partial<AppSettings> = {};
    for (const [k, v] of Object.entries(patch ?? {})) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      if (k === "backdrop") {
        if (isSafeBackdropSetting(v)) safePatch.backdrop = v;
        continue;
      }
      if (k === "chatColor") {
        if (isSafeHexColor(v)) safePatch.chatColor = v;
        continue;
      }
      if (k === "logoColor") {
        if (isSafeHexColor(v)) safePatch.logoColor = v;
        continue;
      }
      if (k === "serverPort") {
        const portNum = Number(v);
        if (Number.isInteger(portNum) && portNum >= 1 && portNum <= 65535) {
          safePatch.serverPort = portNum;
        }
        continue;
      }
      if (k === "maxContinuations" || k === "noProgressTurnLimit" || k === "maxAccountCount") {
        const n = Number(v);
        if (Number.isInteger(n) && n >= 0 && n <= 10_000) {
          (safePatch as Record<string, unknown>)[k] = n;
        }
        continue;
      }
      (safePatch as Record<string, unknown>)[k] = v;
    }
    this.#db.settings = { ...this.#db.settings, ...safePatch };
    this.#touch();
    this.bus.emit({ type: "settings.updated", settings: this.#db.settings });
    return this.#db.settings;
  }

  updateProfile(patch: Partial<UserProfile>): UserProfile {
    const allowed: Partial<UserProfile> = {};
    for (const k of ["name", "handle", "avatar", "licensePlan"] as const) {
      if (patch && Object.prototype.hasOwnProperty.call(patch, k) && patch[k] !== undefined) {
        (allowed as Record<string, unknown>)[k] = patch[k];
      }
    }
    this.#db.profile = { ...this.#db.profile, ...allowed };
    const me = this.member("me");
    if (me && (allowed.name || allowed.avatar)) {
      this.upsertMember({ ...me, name: allowed.name ?? me.name, avatar: allowed.avatar ?? me.avatar });
    }
    this.#touch();
    this.bus.emit({ type: "profile.updated", profile: this.#db.profile });
    return this.#db.profile;
  }

  buyCredits(credits: number, label: string): UserProfile {
    if (!Number.isFinite(credits) || credits <= 0 || credits > 1_000_000) {
      throw new Error("Credits must be a positive finite number (1 to 1,000,000)");
    }
    const cleanCredits = Math.round(credits);
    const nextCredits = this.#db.profile.credits + cleanCredits;
    const entry = {
      id: id("cred"),
      title: (label || `Added ${cleanCredits} credits`).slice(0, 120),
      source: "Credits pack",
      delta: cleanCredits,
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
    if (server.url) {
      let parsed: URL;
      try {
        parsed = new URL(server.url);
      } catch {
        throw new Error("Invalid remote server URL");
      }
      if (!["http:", "https:", "ws:", "wss:"].includes(parsed.protocol)) {
        throw new Error("Server URL must use http, https, ws, or wss");
      }
    }
    const next: ServerConnection = {
      ...server,
      color: isSafeHexColor(server.color) ? server.color : DEFAULT_SERVER_COLOR,
      id: id("srv"),
    };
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
    return [...(this.#messagesByConversation.get(conversationId) ?? [])];
  }

  /** Return a bounded history window without scanning/copying the store-wide transcript. */
  conversationMessageWindow(
    conversationId: string,
    beforeId?: string,
    maxMessages = 50,
  ): { messages: Message[]; hasMore: boolean } {
    const conversationMessages = this.#messagesByConversation.get(conversationId) ?? [];
    const end = beforeId === undefined
      ? conversationMessages.length
      : this.#messagePositionsByConversation.get(conversationId)?.get(beforeId);
    if (end === undefined) throw new Error("History cursor no longer exists; reopen the conversation to reload history.");
    const limit = Math.max(1, Math.min(100, Math.floor(maxMessages) || 50));
    const start = Math.max(0, end - limit);
    return { messages: conversationMessages.slice(start, end), hasMore: start > 0 };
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

  publicMcpServer(server: McpServer): McpServer {
    const maskMap = (record: Record<string, string> | undefined): Record<string, string> | undefined => {
      if (!record) return undefined;
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(record)) {
        if (
          /key|secret|token|password|auth|credential|private|bearer|cookie|session/i.test(k) ||
          redactText(v) !== v
        ) {
          out[k] = v.startsWith("••••") || v === "[redacted]" ? v : v.length >= 8 ? `••••${v.slice(-4)}` : "[redacted]";
        } else {
          out[k] = v;
        }
      }
      return out;
    };
    return {
      ...server,
      args: [...(server.args ?? [])],
      url: publicMcpServerUrl(server.url),
      headers: maskMap(server.headers),
      env: maskMap(server.env) ?? {},
    };
  }

  publicAgent(agent: Agent): Agent {
    const outEnv: Record<string, string> = {};
    for (const [k, v] of Object.entries(agent.env ?? {})) {
      if (
        /key|secret|token|password|auth|credential|private|bearer|cookie|session/i.test(k) ||
        redactText(v) !== v
      ) {
        outEnv[k] = v.startsWith("••••") || v === "[redacted]" ? v : v.length >= 8 ? `••••${v.slice(-4)}` : "[redacted]";
      } else {
        outEnv[k] = v;
      }
    }
    return { ...agent, env: outEnv };
  }

  get sofaConfig(): SofaConfig {
    return this.#db.sofaConfig;
  }

  setSofaConfig(patch: Partial<SofaConfig>, applyNow = true): SofaState {
    this.#db.sofaConfig = normalizeSofaConfig(patch, this.#db.sofaConfig);
    this.#touch();
    if (applyNow) {
      this.syncSofaAttachments();
    }
    const state = this.publicSofaState();
    this.bus.emit({ type: "sofa.updated", sofa: state });
    return state;
  }

  syncSofaAttachments(): string[] {
    const cfg = this.#db.sofaConfig;
    const touchedIds: string[] = [];
    for (const agent of this.#db.agents) {
      const elig = isSofaEligible({
        agent,
        teams: this.#db.teams,
        config: cfg,
      });
      let changed = false;
      if (elig.eligible) {
        if (!agent.skills.includes(SOFA_SKILL_ID)) {
          agent.skills = [...agent.skills, SOFA_SKILL_ID];
          changed = true;
        }
        if (!agent.mcpServers.includes(SOFA_MCP_ID)) {
          agent.mcpServers = [...agent.mcpServers, SOFA_MCP_ID];
          changed = true;
        }
        if (!agent.mcpServers.includes(SOFA_KNOWLEDGE_MCP_ID)) {
          agent.mcpServers = [...agent.mcpServers, SOFA_KNOWLEDGE_MCP_ID];
          changed = true;
        }
      } else {
        const nextSkills = agent.skills.filter((s) => s !== SOFA_SKILL_ID);
        const nextMcps = agent.mcpServers.filter((m) => m !== SOFA_MCP_ID && m !== SOFA_KNOWLEDGE_MCP_ID);
        if (nextSkills.length !== agent.skills.length || nextMcps.length !== agent.mcpServers.length) {
          agent.skills = nextSkills;
          agent.mcpServers = nextMcps;
          changed = true;
        }
      }
      if (changed) {
        agent.updatedAt = now();
        this.bus.emit({ type: "agent.upsert", agent: this.publicAgent(agent) });
        touchedIds.push(agent.id);
      }
    }
    if (touchedIds.length > 0) this.#touch();
    return touchedIds;
  }

  publicSofaState(): SofaState {
    let key = "";
    try { key = getSofaApiKeySync(dirname(this.#file)); } catch { /* Status is exposed separately; do not break the whole snapshot. */ }
    const sofaMcp = this.mcpServer(SOFA_MCP_ID);
    const knowledgeMcp = this.mcpServer(SOFA_KNOWLEDGE_MCP_ID);
    return buildSofaState({
      apiKey: key,
      mcpAttached:
        Boolean(sofaMcp?.enabled) && this.#db.agents.some((a) => a.mcpServers.includes(SOFA_MCP_ID)),
      knowledgeMcpAttached:
        Boolean(knowledgeMcp?.enabled) &&
        this.#db.agents.some((a) => a.mcpServers.includes(SOFA_KNOWLEDGE_MCP_ID)),
      tools: this.#sofaTools,
      skills: this.#db.skills,
      agents: this.#db.agents,
      config: this.#db.sofaConfig,
    });
  }

  setSofaTools(tools: SofaToolInfo[]): SofaState {
    if (tools.length > 0) this.#sofaTools = tools;
    const state = this.publicSofaState();
    this.bus.emit({ type: "sofa.updated", sofa: state });
    return state;
  }

  get openjevConfig(): OpenJevConfig {
    return this.#db.openjevConfig;
  }

  setOpenJevConfig(patch: Partial<OpenJevConfig>, applyNow = true): OpenJevState {
    this.#db.openjevConfig = normalizeOpenJevConfig(patch, this.#db.openjevConfig);
    this.#touch();
    if (applyNow) {
      this.syncOpenJevAttachments();
    }
    const state = this.publicOpenJevState();
    this.bus.emit({ type: "openjev.updated", openjev: state });
    return state;
  }

  syncOpenJevAttachments(): string[] {
    const cfg = this.#db.openjevConfig;
    const touchedIds: string[] = [];
    for (const agent of this.#db.agents) {
      let changed = false;
      if (cfg.enabled && cfg.applyToAllAgents) {
        if (!agent.skills.includes(OPENJEV_SKILL_ID)) {
          agent.skills = [...agent.skills, OPENJEV_SKILL_ID];
          changed = true;
        }
        if (!agent.mcpServers.includes(OPENJEV_MCP_ID)) {
          agent.mcpServers = [...agent.mcpServers, OPENJEV_MCP_ID];
          changed = true;
        }
      } else if (!cfg.enabled) {
        const nextSkills = agent.skills.filter((s) => s !== OPENJEV_SKILL_ID);
        const nextMcps = agent.mcpServers.filter((m) => m !== OPENJEV_MCP_ID);
        if (nextSkills.length !== agent.skills.length || nextMcps.length !== agent.mcpServers.length) {
          agent.skills = nextSkills;
          agent.mcpServers = nextMcps;
          changed = true;
        }
      }
      if (changed) {
        agent.updatedAt = now();
        this.bus.emit({ type: "agent.upsert", agent: this.publicAgent(agent) });
        touchedIds.push(agent.id);
      }
    }
    if (touchedIds.length > 0) this.#touch();
    return touchedIds;
  }

  publicOpenJevState(): OpenJevState {
    let key = "";
    try { key = getOpenJevApiKeySync(dirname(this.#file)); } catch { /* Status is exposed separately. */ }
    const cfg = this.#db.openjevConfig;
    const mcp = this.mcpServer(OPENJEV_MCP_ID);
    const configuredAgentCount = this.#db.agents.filter(
      (a) => a.mcpServers.includes(OPENJEV_MCP_ID) || a.skills.includes(OPENJEV_SKILL_ID),
    ).length;
    const allowance = getOpenJevAllowanceSnapshot(cfg);
    return {
      configured: cfg.endpointMode === "self-hosted" || Boolean(key),
      apiKeyMasked: maskOpenJevApiKey(key),
      endpointMode: cfg.endpointMode,
      baseUrl: cfg.baseUrl,
      model: cfg.model,
      unlimitedMode: cfg.endpointMode === "self-hosted",
      allowance,
      mcpAttached: Boolean(mcp?.enabled) && this.#db.agents.some((a) => a.mcpServers.includes(OPENJEV_MCP_ID)),
      configuredAgentCount,
      tools: [...OPENJEV_TOOLS_META],
      availableModels: getCachedAvailableModels(),
      config: cfg,
    };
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
    // Never silently evict a pinned note. If pins alone fill the nominal
    // limit, allow one unpinned entry so that a just-saved note is retained.
    const pinnedCount = this.#db.memories.filter((m) => m.pinned).length;
    const limit = Math.max(500, pinnedCount + (entry.pinned ? 0 : 1));
    const evicted: string[] = [];
    for (let i = this.#db.memories.length - 1; i >= 0 && this.#db.memories.length > limit; i--) {
      const candidate = this.#db.memories[i]!;
      if (!candidate.pinned && candidate.id !== entry.id) {
        evicted.push(candidate.id);
        this.#db.memories.splice(i, 1);
      }
    }
    this.#touch();
    for (const memoryId of evicted) this.bus.emit({ type: "memory.remove", id: memoryId });
    this.bus.emit({ type: "memory.upsert", memory: entry });
    return entry;
  }

  removeMemory(memoryId: string): void {
    this.#db.memories = this.#db.memories.filter((m) => m.id !== memoryId);
    this.#touch();
    this.bus.emit({ type: "memory.remove", id: memoryId });
  }

  approval(approvalId: string): PendingApproval | undefined {
    return this.#db.approvals.find((a) => a.id === approvalId);
  }

  upsertApproval(entry: PendingApproval): PendingApproval {
    const index = this.#db.approvals.findIndex((a) => a.id === entry.id);
    if (index >= 0) this.#db.approvals[index] = entry;
    else this.#db.approvals.unshift(entry);
    if (this.#db.approvals.length > 300) this.#db.approvals.length = 300;
    this.#touch();
    this.bus.emit({ type: "approval.upsert", approval: entry });
    return entry;
  }

  removeApproval(approvalId: string): void {
    this.#db.approvals = this.#db.approvals.filter((a) => a.id !== approvalId);
    this.#touch();
    this.bus.emit({ type: "approval.remove", id: approvalId });
  }

  upsertBrainEntry(entry: SharedBrainEntry): SharedBrainEntry {
    const index = this.#db.sharedBrain.findIndex((b) => b.id === entry.id);
    if (index >= 0) this.#db.sharedBrain[index] = entry;
    else this.#db.sharedBrain.unshift(entry);
    if (this.#db.sharedBrain.length > 300) this.#db.sharedBrain.length = 300;
    this.#touch();
    this.bus.emit({ type: "brain.upsert", entry });
    return entry;
  }

  removeBrainEntry(entryId: string): void {
    this.#db.sharedBrain = this.#db.sharedBrain.filter((b) => b.id !== entryId);
    this.#touch();
    this.bus.emit({ type: "brain.remove", id: entryId });
  }

  get securityConfig(): SecurityConfig {
    return this.#db.securityConfig;
  }

  get securityAudit(): SecurityAuditEntry[] {
    return this.#db.securityAudit;
  }

  get securityTaints(): SecurityTaintRecord[] {
    return this.#db.securityTaints;
  }

  get mcpToolPins(): McpToolPinRecord[] {
    return this.#db.mcpToolPins;
  }

  get secretLeases(): SecretLeaseRecord[] {
    return this.#db.secretLeases;
  }

  get lastRedTeamReport(): SecurityRedTeamReport | undefined {
    return this.#db.lastRedTeamReport;
  }

  /** Public security posture must never expose the token signing key. */
  publicSecurityConfig(): SecurityConfig {
    const { jwtSecret: _secret, ...enterpriseAuth } = this.#db.securityConfig.enterpriseAuth;
    return { ...this.#db.securityConfig, enterpriseAuth };
  }

  updateSecurityConfig(patch: Partial<SecurityConfig>): SecurityConfig {
    this.#db.securityConfig = {
      ...this.#db.securityConfig,
      ...patch,
      ipAllowlist: patch.ipAllowlist
        ? { ...this.#db.securityConfig.ipAllowlist, ...patch.ipAllowlist }
        : this.#db.securityConfig.ipAllowlist,
      enterpriseAuth: patch.enterpriseAuth
        ? { ...this.#db.securityConfig.enterpriseAuth, ...patch.enterpriseAuth }
        : this.#db.securityConfig.enterpriseAuth,
      policies: Array.isArray(patch.policies) ? patch.policies : this.#db.securityConfig.policies,
    };
    this.#touch();
    this.bus.emit({ type: "security.updated", config: this.publicSecurityConfig() });
    return this.#db.securityConfig;
  }

  pinServerTools(
    serverId: string,
    serverName: string,
    tools: { name: string; description?: string; inputSchema?: unknown }[],
  ) {
    const res = pinAndVerifyMcpTools({
      serverId,
      serverName,
      tools,
      existingPins: this.#db.mcpToolPins,
    });
    const otherPins = this.#db.mcpToolPins.filter((p) => p.serverId !== serverId);
    this.#db.mcpToolPins = [...res.pins, ...otherPins].slice(0, 500);
    for (const pin of res.pins) {
      this.bus.emit({ type: "security.pinUpdated", pin });
    }
    if (res.alerts.length > 0) {
      for (const a of res.alerts) {
        this.firewall.appendAudit({
          category: "rug-pull",
          action: a.kind,
          resource: `${serverId}/${a.toolName}`,
          verdict: "deny",
          reason: a.detail,
        });
      }
      // Quarantine server automatically on rug-pull or poisoning detection
      const srv = this.mcpServer(serverId);
      if (srv && srv.enabled) {
        srv.enabled = false;
        this.upsertMcp(srv);
      }
    }
    this.#touch();
    return res;
  }

  upsertSecretLease(lease: SecretLeaseRecord): SecretLeaseRecord {
    const idx = this.#db.secretLeases.findIndex((l) => l.id === lease.id);
    if (idx >= 0) this.#db.secretLeases[idx] = lease;
    else this.#db.secretLeases.unshift(lease);
    if (this.#db.secretLeases.length > 200) this.#db.secretLeases.length = 200;
    this.#touch();
    this.bus.emit({ type: "security.leaseUpdated", lease });
    return lease;
  }

  setLastRedTeamReport(report: SecurityRedTeamReport): SecurityRedTeamReport {
    this.#db.lastRedTeamReport = report;
    this.#touch();
    this.bus.emit({ type: "security.redTeamUpdated", report });
    return report;
  }

  craftProject(projectId: string): ReaCraftProject | undefined {
    return this.#db.craftProjects.find((p) => p.id === projectId);
  }

  upsertCraftProject(project: ReaCraftProject): ReaCraftProject {
    const index = this.#db.craftProjects.findIndex((p) => p.id === project.id);
    if (index >= 0) this.#db.craftProjects[index] = project;
    else this.#db.craftProjects.unshift(project);
    if (this.#db.craftProjects.length > 100) this.#db.craftProjects.length = 100;
    this.#touch();
    this.bus.emit({ type: "craft.upsert", project });
    return project;
  }

  removeCraftProject(projectId: string): void {
    this.#db.craftProjects = this.#db.craftProjects.filter((p) => p.id !== projectId);
    this.#touch();
    this.bus.emit({ type: "craft.remove", id: projectId });
  }

  checkCredentialStore(): CredentialStoreStatus {
    let state: CredentialStoreStatus["state"] = "available";
    try { readSecretsFileSync(join(dirname(this.#file), "secrets.json")); } catch { state = "error"; }
    if (state !== this.#credentialStatus.state) {
      this.#credentialStatus = { state, version: this.#credentialStatus.version + 1 };
      this.bus.emit({ type: "credentials.status", status: { ...this.#credentialStatus } });
    }
    return { ...this.#credentialStatus };
  }

  snapshotBase() {
    return {
      credentialStore: this.checkCredentialStore(),
      storePersistence: this.persistenceStatus,
      agents: this.#db.agents.map((a) => this.publicAgent(a)),
      conversations: this.#db.conversations,
      messages: this.#db.messages.slice(-500),
      tasks: this.#db.tasks.slice(-500),
      workflows: this.#db.workflows,
      workflowRuns: this.#db.workflowRuns.filter((r) => r.status === "running" || r.status === "waiting-approval" || this.#db.workflowRuns.slice(-50).includes(r)),
      teams: this.#db.teams,
      teamRuns: this.#db.teamRuns.slice(-40),
      members: this.#db.members,
      skills: this.#db.skills,
      mcpServers: this.#db.mcpServers.map((s) => this.publicMcpServer(s)),
      accounts: this.#db.accounts.map((a) => this.publicAccount(a)),
      memories: this.#db.memories.slice(0, 200),
      approvals: this.#db.approvals.slice(0, 150),
      sharedBrain: this.#db.sharedBrain.slice(0, 200),
      craftProjects: this.#db.craftProjects.slice(0, 50),
      securityConfig: this.publicSecurityConfig(),
      securityAudit: this.#db.securityAudit.slice(-150),
      securityTaints: this.#db.securityTaints.slice(0, 80),
      mcpToolPins: this.#db.mcpToolPins.slice(0, 200),
      secretLeases: this.#db.secretLeases.slice(0, 80),
      lastRedTeamReport: this.#db.lastRedTeamReport,
      composio: this.publicComposioState(),
      sofa: this.publicSofaState(),
      openjev: this.publicOpenJevState(),
      settings: this.#db.settings,
      profile: this.#db.profile,
      servers: this.#db.servers.map((server) => ({
        ...server,
        url: server.url ? (publicMcpServerUrl(server.url) ?? "[redacted]") : server.url,
      })),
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