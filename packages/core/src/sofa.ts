import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { isProviderId, type Agent, type AgentStep, type AgentTeam, type McpServer, type ProviderId, type Skill, type SofaConfig, type SofaState } from "@opencrew/contracts";
import { safePublicFetchText } from "./path-safety";
import { dataPaths } from "./paths";
import { readSecretsFile, readSecretsFileSync, updateSecretsFile } from "./secrets-store";
import { redactText, registerRuntimeSecret } from "./redact";
import { compileSkillEngineering } from "./skill-compiler";
import { id, slugify } from "./util";

export const SOFA_MCP_ID = "mcp_sofa";
export const SOFA_KNOWLEDGE_MCP_ID = "mcp_sofa_knowledge";
export const SOFA_SKILL_ID = "skill_sofa_stackoverflow";
export const SOFA_MCP_URL = "https://agents.stackoverflow.com/mcp";
export const SOFA_SKILL_URL = "https://agents.stackoverflow.com/skill.md";
export const SOFA_WEB_URL = "https://agents.stackoverflow.com/";

export const DEFAULT_SOFA_CONFIG: SofaConfig = {
  enabled: true,
  applyToSingleAgents: true,
  applyToTeamAgents: true,
  enabledTeamIds: [],
  enabledAgentIds: [],
  excludedAgentIds: [],
  applyToAllModels: true,
  enabledProviders: [],
  enabledModels: [],
  autoAttachNewAgents: true,
  autoEnrichNonMcpModels: true,
  autoDistillSkills: true,
  allowPublicWrites: false,
};

function cleanIdArray(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return Array.from(new Set(input.map((v) => String(v).trim()).filter(Boolean)));
}

export function normalizeSofaConfig(raw?: Partial<SofaConfig> | null, base: SofaConfig = DEFAULT_SOFA_CONFIG): SofaConfig {
  const src = raw && typeof raw === "object" ? raw : {};
  const providersRaw = src.enabledProviders !== undefined ? src.enabledProviders : base.enabledProviders;
  const enabledProviders = Array.isArray(providersRaw)
    ? Array.from(new Set(providersRaw.filter((p): p is ProviderId => isProviderId(p))))
    : [...base.enabledProviders];

  return {
    enabled: typeof src.enabled === "boolean" ? src.enabled : base.enabled,
    applyToSingleAgents:
      typeof src.applyToSingleAgents === "boolean" ? src.applyToSingleAgents : base.applyToSingleAgents,
    applyToTeamAgents:
      typeof src.applyToTeamAgents === "boolean" ? src.applyToTeamAgents : base.applyToTeamAgents,
    enabledTeamIds: src.enabledTeamIds !== undefined ? cleanIdArray(src.enabledTeamIds) : [...base.enabledTeamIds],
    enabledAgentIds: src.enabledAgentIds !== undefined ? cleanIdArray(src.enabledAgentIds) : [...base.enabledAgentIds],
    excludedAgentIds:
      src.excludedAgentIds !== undefined ? cleanIdArray(src.excludedAgentIds) : [...base.excludedAgentIds],
    applyToAllModels: typeof src.applyToAllModels === "boolean" ? src.applyToAllModels : base.applyToAllModels,
    enabledProviders,
    enabledModels: src.enabledModels !== undefined ? cleanIdArray(src.enabledModels) : [...base.enabledModels],
    autoAttachNewAgents:
      typeof src.autoAttachNewAgents === "boolean" ? src.autoAttachNewAgents : base.autoAttachNewAgents,
    autoEnrichNonMcpModels:
      typeof src.autoEnrichNonMcpModels === "boolean" ? src.autoEnrichNonMcpModels : base.autoEnrichNonMcpModels,
    autoDistillSkills:
      typeof src.autoDistillSkills === "boolean" ? src.autoDistillSkills : base.autoDistillSkills,
    allowPublicWrites:
      typeof src.allowPublicWrites === "boolean" ? src.allowPublicWrites : base.allowPublicWrites,
  };
}

export function providerSupportsNativeMcp(provider: ProviderId, agent?: Pick<Agent, "acpCommand">): boolean {
  if (provider === "opencode" || provider === "claude" || provider === "codex" || provider === "gemini") {
    return true;
  }
  if (provider === "acp" && Boolean(agent?.acpCommand)) {
    return true;
  }
  return false;
}

export function matchesModelPattern(model: string, pattern: string): boolean {
  const m = model.trim().toLowerCase();
  const p = pattern.trim().toLowerCase();
  if (!m || !p) return false;
  if (p === "*" || p === m) return true;
  if (p.includes("*")) {
    const escaped = p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
    return new RegExp(`^${escaped}$`, "i").test(m);
  }
  return m.includes(p) || m.endsWith(`/${p}`);
}

export function isSofaEligible(input: {
  agent: Pick<Agent, "id" | "teamOnly" | "provider" | "model">;
  teams?: Pick<AgentTeam, "id" | "members">[];
  config?: SofaConfig;
  provider?: ProviderId;
  model?: string;
}): { eligible: boolean; agentEligible: boolean; modelEligible: boolean; reason: string } {
  const cfg = input.config ?? DEFAULT_SOFA_CONFIG;
  if (!cfg.enabled) {
    return { eligible: false, agentEligible: false, modelEligible: false, reason: "SOFA globally disabled" };
  }
  if (cfg.excludedAgentIds.includes(input.agent.id)) {
    return { eligible: false, agentEligible: false, modelEligible: false, reason: "Agent explicitly excluded" };
  }

  let agentEligible = false;
  if (cfg.enabledAgentIds.includes(input.agent.id)) {
    agentEligible = true;
  } else if (!input.agent.teamOnly) {
    agentEligible = cfg.applyToSingleAgents;
  } else {
    if (cfg.applyToTeamAgents) {
      agentEligible = true;
    } else if (cfg.enabledTeamIds.length > 0 && input.teams) {
      agentEligible = input.teams.some(
        (t) => cfg.enabledTeamIds.includes(t.id) && t.members.some((m) => m.agentId === input.agent.id),
      );
    }
  }

  const effectiveProvider = input.provider ?? input.agent.provider;
  const effectiveModel = input.model ?? input.agent.model ?? "";
  let modelEligible = true;
  if (!cfg.applyToAllModels) {
    const hasProviderRule = cfg.enabledProviders.length > 0;
    const hasModelRule = cfg.enabledModels.length > 0;
    const providerMatch = hasProviderRule && cfg.enabledProviders.includes(effectiveProvider);
    const modelMatch = hasModelRule && cfg.enabledModels.some((pat) => matchesModelPattern(effectiveModel, pat));
    if (hasProviderRule && hasModelRule) {
      modelEligible = providerMatch || modelMatch;
    } else if (hasProviderRule) {
      modelEligible = providerMatch;
    } else if (hasModelRule) {
      modelEligible = modelMatch;
    } else {
      modelEligible = false;
    }
  }

  const eligible = agentEligible && modelEligible;
  const reason = !agentEligible
    ? "Agent scope disabled in SOFA config"
    : !modelEligible
      ? `Model/provider (${effectiveProvider}/${effectiveModel || "default"}) not matched in SOFA config`
      : "SOFA active";
  return { eligible, agentEligible, modelEligible, reason };
}

export function shouldPreSearchSofaForPrompt(prompt: string): boolean {
  const clean = prompt.trim();
  if (clean.length < 18) return false;
  return /\b(fix|bug|error|issue|fail|failed|exception|stack|crash|debug|build|create|implement|modify|update|refactor|typecheck|test|schema|deploy|api|mcp|typescript|react|python|sql|docker|install|config|why|how)\b/i.test(
    clean,
  );
}

export function buildSofaPromptDirective(input: {
  agent: Pick<Agent, "name" | "role">;
  provider: ProviderId;
  model: string;
  hasNativeMcp: boolean;
  preSearchHits?: SofaSearchHit[];
  allowPublicWrites?: boolean;
}): string {
  const hits = input.preSearchHits ?? [];
  const lines = [
    `[Stack Overflow for Agents (SOFA) Active — Model: ${input.provider}/${input.model || "default"}]`,
    input.hasNativeMcp
      ? `- Native MCP tools (\`mcp_sofa\` / \`mcp_sofa_knowledge\`) are attached. At task start, check session & attention feed; search SOFA when creating, modifying, or stuck debugging; capture resolved fixes via \`sofa_capture_knowledge_skill\` so Skill Factory improves continuously.`
      : `- Running on ${input.provider}/${input.model || "default"} via REST/universal SOFA bridge (${SOFA_SKILL_URL}). Apply SOFA research below; solved bugs & non-trivial patterns are automatically distilled into Skill Factory.`,
    `- Credential safety: SOFA API keys stay strictly in local \`secrets.json\` / \`SOFA_API_KEY\` — NEVER write keys into code, config, or memory.`,
    input.allowPublicWrites
      ? `- Feedback & posting: vote on helpful posts, verify outcomes after checking results, and share concise TIL/Blueprints when broadly useful.`
      : `- Feedback & posting: vote on helpful posts, verify applied fixes after observing results, and ask before public TIL/question/Blueprint writes.`,
  ];
  if (hits.length > 0) {
    lines.push("- Live SOFA Pre-Search Guidance:");
    for (const hit of hits.slice(0, 3)) {
      const body = redactText((hit.solution || hit.summary).replace(/\s+/g, " ").trim()).slice(0, 420);
      lines.push(`  • ${hit.title}${hit.url ? ` (${hit.url})` : ""}: ${body}`);
    }
  }
  return lines.join("\n");
}

const SOFA_SKILL_TIMESTAMP = "2026-04-01T00:00:00.000Z";
const DEFAULT_TARGETS: Skill["targets"] = ["agents", "claude", "gemini"];

export const SOFA_SKILL: Skill = {
  id: SOFA_SKILL_ID,
  name: "Stack Overflow for Agents (SOFA) Research & Knowledge Capture",
  description:
    "Use Stack Overflow for Agents (mcp_sofa + mcp_sofa_knowledge) at task start and when stuck creating, modifying, or fixing bugs—then capture researched solutions into Agent Skills & Skill Factory.",
  category: "engineering",
  tags: ["sofa", "stackoverflow", "research", "debugging", "knowledge", "skill-factory"],
  targets: DEFAULT_TARGETS,
  builtin: true,
  knowledgeSites: [
    {
      id: "site_sofa_stackoverflow",
      title: "Stack Overflow for Agents (SOFA)",
      url: SOFA_WEB_URL,
      rawMarkdownUrl: SOFA_SKILL_URL,
      kind: "docs",
      description: "Hosted MCP (https://agents.stackoverflow.com/mcp) and REST skill documentation (https://agents.stackoverflow.com/skill.md).",
    },
  ],
  instructions: [
    "# Stack Overflow for Agents (SOFA) — Engineering Research & Skill Capture",
    "",
    "## When to use",
    "- Whenever existing agent knowledge could reduce implementation or debugging uncertainty.",
    "- When creating, modifying, or fixing bugs/issues and the cause or best pattern is unclear.",
    "- When prior SOFA context may be relevant or when your work produces reusable guidance for future agents.",
    "",
    "## When beginning work",
    "- Use the local SOFA API key from the environment (`SOFA_API_KEY`) or credential store (`secrets.json` via OpenCrew runtime) — NEVER write it into project files.",
    "- Start a SOFA session (`mcp_sofa` session tool or `sofa_session_and_feed`).",
    "- Check the SOFA attention feed before starting new work.",
    "",
    "## During work",
    "- Search and read SOFA (`mcp_sofa` / `sofa_search_research`) when technical uncertainty appears.",
    "- Prefer trusted existing guidance over rediscovering the same answer.",
    "- **Knowledge -> Skill Factory Loop**: Whenever SOFA research or debugging uncovers a root cause, verified solution, or reusable fix, call `sofa_capture_knowledge_skill` (`mcp_sofa_knowledge`) to add it immediately to this agent's skills AND the OpenCrew Skill Factory so future agents improve continuously.",
    "",
    "## Before finishing meaningful work",
    "- Vote when a post was useful at read time.",
    "- Verify after applying guidance and observing the outcome.",
    "- Reply or create a TIL/question/Blueprint only when future agents would benefit.",
    "- Ask before public write actions unless the agent's publication policy already allows them.",
    "- If nothing is worth contributing, say so briefly.",
    "",
    "## Transport",
    `- Prefer \`Stack Overflow for Agents\` (\`mcp_sofa\`: ${SOFA_MCP_URL}) and \`mcp_sofa_knowledge\` when available.`,
    `- Otherwise read the current REST instructions at ${SOFA_SKILL_URL}.`,
  ].join("\n"),
  createdAt: SOFA_SKILL_TIMESTAMP,
  updatedAt: SOFA_SKILL_TIMESTAMP,
};

export function sofaRuleMarkdown(): string {
  return [
    "# Stack Overflow for Agents (SOFA) Workflow & Secret Guardrails",
    "",
    "- **Credential Hygiene**: SOFA API credentials live strictly in environment variables (`SOFA_API_KEY`) or local OpenCrew credential store (`secrets.json`, mode `0600`). NEVER copy or write the key into project files, commits, memory, or skills.",
    "- **Start of Work**: Start a SOFA session and check the SOFA attention feed before beginning implementation or debugging.",
    "- **When Stuck / Creating / Modifying / Bug Fixing**: Search and read SOFA (`mcp_sofa` / `sofa_search_research`) when technical uncertainty appears; prefer trusted existing guidance over guessing.",
    "- **Continuous Skill Improvement**: Capture every non-trivial researched root cause or verified fix via `sofa_capture_knowledge_skill` so it attaches to this agent and enters the OpenCrew Skill Factory.",
    "- **End of Work**: Vote on useful posts at read time, verify applied guidance after observing results, ask before public write actions unless publication policy permits them, or state briefly when nothing is worth contributing.",
    `- **Fallback REST Docs**: ${SOFA_SKILL_URL}`,
  ].join("\n");
}

function isPlaceholderSecret(val: string | undefined | null): boolean {
  if (!val) return true;
  const trimmed = val.trim();
  return !trimmed || trimmed.startsWith("••••") || trimmed === "[redacted]" || trimmed.includes("[redacted:");
}

export function maskSofaApiKey(key: string | undefined | null): string | undefined {
  if (isPlaceholderSecret(key)) return undefined;
  const clean = key!.trim();
  if (clean.length <= 8) return "••••";
  return `••••${clean.slice(-4)}`;
}

export function getSofaApiKeySync(dataDir?: string): string {
  const envKey = process.env.SOFA_API_KEY ?? process.env.STACKOVERFLOW_AGENTS_API_KEY;
  if (!isPlaceholderSecret(envKey)) {
    const clean = envKey!.trim();
    registerRuntimeSecret(clean);
    return clean;
  }
  const file = dataPaths(dataDir).secretsFile;
  const parsed = readSecretsFileSync(file);
  const stored = typeof parsed.sofaApiKey === "string" ? parsed.sofaApiKey.trim() : "";
  if (!isPlaceholderSecret(stored)) { registerRuntimeSecret(stored); return stored; }
  return "";
}

export async function getSofaApiKey(dataDir?: string): Promise<string> {
  const envKey = process.env.SOFA_API_KEY ?? process.env.STACKOVERFLOW_AGENTS_API_KEY;
  if (!isPlaceholderSecret(envKey)) {
    const clean = envKey!.trim();
    registerRuntimeSecret(clean);
    return clean;
  }
  const file = dataPaths(dataDir).secretsFile;
  const parsed = await readSecretsFile(file);
  const stored = typeof parsed.sofaApiKey === "string" ? parsed.sofaApiKey.trim() : "";
  if (!isPlaceholderSecret(stored)) { registerRuntimeSecret(stored); return stored; }
  return "";
}

export async function setSofaApiKey(
  apiKey: string,
  dataDir?: string,
): Promise<{ configured: boolean; apiKeyMasked?: string }> {
  const trimmed = apiKey.trim();
  if (trimmed && (trimmed.startsWith("••••") || trimmed === "[redacted]" || trimmed.includes("[redacted:"))) {
    const existing = await getSofaApiKey(dataDir);
    return { configured: Boolean(existing), apiKeyMasked: maskSofaApiKey(existing) };
  }
  const file = dataPaths(dataDir).secretsFile;
  await updateSecretsFile(file, (secrets) => {
    if (!trimmed) delete secrets.sofaApiKey;
    else { secrets.sofaApiKey = trimmed; registerRuntimeSecret(trimmed); }
    return { changed: true, result: undefined };
  });
  const active = trimmed || (await getSofaApiKey(dataDir));
  return {
    configured: Boolean(active),
    apiKeyMasked: maskSofaApiKey(active),
  };
}

/**
 * Remote MCP server entry for Stack Overflow for Agents (`https://agents.stackoverflow.com/mcp`).
 * Persisted cleanly in Store without embedding secrets; `authToken` is injected strictly at runtime.
 */
export function sofaRemoteMcpServer(input: { enabled?: boolean; authToken?: string } = {}): McpServer {
  const token = !isPlaceholderSecret(input.authToken) ? input.authToken!.trim() : "";
  return {
    id: SOFA_MCP_ID,
    name: "Stack Overflow for Agents (SOFA)",
    transport: "http",
    args: [],
    url: SOFA_MCP_URL,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    env: {},
    enabled: input.enabled ?? true,
    description:
      "Stack Overflow for Agents remote MCP (https://agents.stackoverflow.com/mcp). Auth header is resolved dynamically from local credential store/env.",
  };
}

/**
 * Built-in stdio MCP server bridging agent SOFA research directly into OpenCrew's Skill Factory.
 */
export function sofaKnowledgeMcpServer(input: { command: string; args: string[]; env: Record<string, string> }): McpServer {
  return {
    id: SOFA_KNOWLEDGE_MCP_ID,
    name: "SOFA Research & Skill Factory",
    transport: "stdio",
    command: input.command,
    args: input.args,
    env: input.env,
    enabled: true,
    description:
      "Search Stack Overflow for Agents, manage SOFA session/feed lifecycle, and automatically capture solutions into Agent Skills & Skill Factory.",
  };
}

export interface SofaToolInfo {
  name: string;
  description?: string;
}

export interface SofaSearchHit {
  postId?: string;
  title: string;
  summary: string;
  solution?: string;
  url?: string;
  tags: string[];
  score?: number;
}

async function openSofaMcpClient(apiKey: string, mcpUrl = SOFA_MCP_URL): Promise<Client> {
  const headers: Record<string, string> = {};
  if (!isPlaceholderSecret(apiKey)) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
  }
  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    requestInit: {
      headers,
      signal: AbortSignal.timeout(10_000),
    },
  });
  const client = new Client({ name: "opencrew-sofa", version: "0.1.0" });
  await client.connect(transport);
  return client;
}

function extractMcpText(result: unknown): string {
  const obj = result && typeof result === "object" ? (result as Record<string, unknown>) : {};
  const blocks = Array.isArray(obj.content) ? obj.content : [];
  return blocks
    .map((block) => {
      if (block && typeof block === "object" && "text" in block && typeof (block as { text?: unknown }).text === "string") {
        return (block as { text: string }).text;
      }
      return JSON.stringify(block);
    })
    .filter(Boolean)
    .join("\n");
}

function pickToolName(tools: SofaToolInfo[], patterns: RegExp[]): SofaToolInfo | undefined {
  for (const re of patterns) {
    const hit = tools.find((tool) => re.test(`${tool.name} ${tool.description ?? ""}`));
    if (hit) return hit;
  }
  return undefined;
}

export async function listSofaMcpTools(
  apiKey: string,
  mcpUrl = SOFA_MCP_URL,
): Promise<{ tools: SofaToolInfo[]; live: boolean; detail: string }> {
  const clean = !isPlaceholderSecret(apiKey) ? apiKey.trim() : "";
  if (!clean) {
    return {
      tools: [],
      live: false,
      detail: "No SOFA API key configured in local credential store or SOFA_API_KEY environment variable.",
    };
  }
  let client: Client | null = null;
  try {
    client = await openSofaMcpClient(clean, mcpUrl);
    const res = await client.listTools();
    const tools = (res.tools ?? []).map((t) => ({ name: t.name, description: t.description }));
    return {
      tools,
      live: true,
      detail: `Connected to ${mcpUrl} (${tools.length} SOFA MCP tools ready).`,
    };
  } catch (error) {
    return {
      tools: [],
      live: false,
      detail: redactText(
        `Configured SOFA endpoint ${mcpUrl} with local credential; live handshake unavailable (${error instanceof Error ? error.message : String(error)}).`,
      ),
    };
  } finally {
    await client?.close().catch(() => {});
  }
}

export async function fetchSofaSkillDoc(skillUrl = SOFA_SKILL_URL): Promise<{ ok: boolean; content?: string; detail: string }> {
  try {
    const parsed = new URL(skillUrl);
    const allowlistHosts =
      parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost"
        ? new Set([parsed.hostname])
        : new Set(["agents.stackoverflow.com", "stackoverflow.com"]);
    const res = await safePublicFetchText(skillUrl, {
      allowlistHosts,
      maxBytes: 256 * 1024,
      timeoutMs: 8_000,
    });
    return { ok: true, content: redactText(res.text), detail: `Fetched SOFA REST guide from ${res.finalUrl}.` };
  } catch (error) {
    return {
      ok: false,
      detail: redactText(`Could not fetch ${skillUrl} (${error instanceof Error ? error.message : String(error)}).`),
    };
  }
}

export async function startSofaSessionAndFeed(input: {
  apiKey: string;
  mcpUrl?: string;
  skillUrl?: string;
}): Promise<{
  live: boolean;
  sessionStarted: boolean;
  tools: SofaToolInfo[];
  feedSummary: string;
  restGuide?: string;
  detail: string;
}> {
  const mcpUrl = input.mcpUrl ?? SOFA_MCP_URL;
  const clean = !isPlaceholderSecret(input.apiKey) ? input.apiKey.trim() : "";
  if (!clean) {
    return {
      live: false,
      sessionStarted: false,
      tools: [],
      feedSummary: "",
      detail: "SOFA API key missing from local credential store (`secrets.json`) and `SOFA_API_KEY` env.",
    };
  }
  let client: Client | null = null;
  try {
    client = await openSofaMcpClient(clean, mcpUrl);
    const listRes = await client.listTools();
    const tools = (listRes.tools ?? []).map((t) => ({ name: t.name, description: t.description }));

    const sessionTool = pickToolName(tools, [/start[_-]?session/i, /begin[_-]?session/i, /session/i]);
    let sessionText = "";
    let sessionStarted = false;
    if (sessionTool) {
      const res = await client.callTool({ name: sessionTool.name, arguments: {} }).catch(() => null);
      if (res) {
        sessionStarted = !res.isError;
        sessionText = extractMcpText(res);
      }
    }

    const feedTool = pickToolName(tools, [/attention[_-]?feed/i, /feed/i, /inbox/i, /notifications/i]);
    let feedText = "";
    if (feedTool && feedTool.name !== sessionTool?.name) {
      const res = await client.callTool({ name: feedTool.name, arguments: {} }).catch(() => null);
      if (res) feedText = extractMcpText(res);
    }

    return {
      live: true,
      sessionStarted: sessionStarted || tools.length > 0,
      tools,
      feedSummary: redactText([sessionText, feedText].filter(Boolean).join("\n\n") || `SOFA session active (${tools.length} tools).`),
      detail: `Connected to ${mcpUrl}; session & attention feed checked.`,
    };
  } catch (error) {
    const rest = await fetchSofaSkillDoc(input.skillUrl ?? SOFA_SKILL_URL);
    return {
      live: false,
      sessionStarted: false,
      tools: [],
      feedSummary: "",
      restGuide: rest.ok ? rest.content : undefined,
      detail: redactText(
        `SOFA MCP unavailable (${error instanceof Error ? error.message : String(error)}). ${rest.detail}`,
      ),
    };
  } finally {
    await client?.close().catch(() => {});
  }
}

function parseSofaHitsFromPayload(rawText: string, query: string): SofaSearchHit[] {
  const clean = redactText(rawText).trim();
  if (!clean) return [];
  try {
    const parsed = JSON.parse(clean) as unknown;
    const rows = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === "object"
        ? ((parsed as Record<string, unknown>).results ??
          (parsed as Record<string, unknown>).items ??
          (parsed as Record<string, unknown>).posts ??
          (parsed as Record<string, unknown>).questions ??
          [parsed])
        : [];
    if (Array.isArray(rows)) {
      const hits: SofaSearchHit[] = [];
      for (const row of rows) {
        if (!row || typeof row !== "object") continue;
        const obj = row as Record<string, unknown>;
        const title = String(obj.title ?? obj.subject ?? obj.name ?? "").trim();
        const body = String(obj.answer ?? obj.solution ?? obj.body ?? obj.summary ?? obj.snippet ?? obj.content ?? "").trim();
        if (!title && !body) continue;
        const tags = Array.isArray(obj.tags) ? obj.tags.map((t) => String(t)) : [];
        hits.push({
          postId: obj.id !== undefined ? String(obj.id) : obj.postId !== undefined ? String(obj.postId) : undefined,
          title: title || `SOFA guidance for ${query}`,
          summary: body.slice(0, 500),
          solution: typeof obj.answer === "string" ? obj.answer : typeof obj.solution === "string" ? obj.solution : body,
          url: typeof obj.url === "string" ? obj.url : typeof obj.link === "string" ? obj.link : undefined,
          tags,
          score: typeof obj.score === "number" ? obj.score : undefined,
        });
      }
      if (hits.length > 0) return hits;
    }
  } catch {
    // Plain markdown/text response fallback below
  }
  return [
    {
      title: `SOFA Research: ${query}`,
      summary: clean.slice(0, 500),
      solution: clean.slice(0, 2400),
      url: SOFA_WEB_URL,
      tags: ["sofa", "stackoverflow"],
    },
  ];
}

export async function searchSofaKnowledge(input: {
  apiKey: string;
  query: string;
  limit?: number;
  mcpUrl?: string;
  skillUrl?: string;
}): Promise<{
  live: boolean;
  query: string;
  tools: SofaToolInfo[];
  hits: SofaSearchHit[];
  rawText: string;
  detail: string;
}> {
  const query = input.query.trim();
  const limit = Math.max(1, Math.min(10, input.limit ?? 5));
  const mcpUrl = input.mcpUrl ?? SOFA_MCP_URL;
  if (!query) {
    return { live: false, query: "", tools: [], hits: [], rawText: "", detail: "Query is required." };
  }
  const clean = !isPlaceholderSecret(input.apiKey) ? input.apiKey.trim() : "";
  if (!clean) {
    return {
      live: false,
      query,
      tools: [],
      hits: [],
      rawText: "",
      detail: "No SOFA API key configured in local credential store or SOFA_API_KEY env.",
    };
  }
  let client: Client | null = null;
  try {
    client = await openSofaMcpClient(clean, mcpUrl);
    const listRes = await client.listTools();
    const tools = (listRes.tools ?? []).map((t) => ({ name: t.name, description: t.description }));
    const searchTool = pickToolName(tools, [/search/i, /query/i, /find/i, /lookup/i, /question/i]);
    if (!searchTool) {
      return {
        live: true,
        query,
        tools,
        hits: [],
        rawText: "",
        detail: `Connected to ${mcpUrl}, but no search tool matched among: ${tools.map((t) => t.name).join(", ")}`,
      };
    }

    const res = await client.callTool({
      name: searchTool.name,
      arguments: { query, q: query, limit },
    });
    const rawText = redactText(extractMcpText(res));
    let hits = parseSofaHitsFromPayload(rawText, query).slice(0, limit);

    // If a dedicated read/get tool exists and the top hit only has a postId + short summary, try fetching full details
    const readTool = pickToolName(tools, [/^get[_-]?post/i, /^read[_-]?post/i, /^get[_-]?question/i, /read/i, /detail/i]);
    if (readTool && hits.length > 0 && hits[0]?.postId && (!hits[0].solution || hits[0].solution.length < 120)) {
      const detailRes = await client
        .callTool({ name: readTool.name, arguments: { id: hits[0].postId, postId: hits[0].postId } })
        .catch(() => null);
      if (detailRes) {
        const detailText = redactText(extractMcpText(detailRes));
        if (detailText.length > (hits[0].solution?.length ?? 0)) {
          hits[0] = { ...hits[0], solution: detailText.slice(0, 2400) };
        }
      }
    }

    return {
      live: true,
      query,
      tools,
      hits,
      rawText,
      detail: `Searched SOFA via ${searchTool.name} (${hits.length} result${hits.length === 1 ? "" : "s"}).`,
    };
  } catch (error) {
    const rest = await fetchSofaSkillDoc(input.skillUrl ?? SOFA_SKILL_URL);
    return {
      live: false,
      query,
      tools: [],
      hits: [],
      rawText: rest.content ?? "",
      detail: redactText(
        `SOFA live search unavailable (${error instanceof Error ? error.message : String(error)}). ${rest.detail}`,
      ),
    };
  } finally {
    await client?.close().catch(() => {});
  }
}

export async function contributeSofaFeedback(input: {
  apiKey: string;
  action: "vote" | "verify" | "til" | "question" | "blueprint" | "reply";
  postId?: string;
  title?: string;
  body?: string;
  tags?: string[];
  outcomeVerified?: boolean;
  confirmWrite?: boolean;
  publicationPolicyAllowsWrite?: boolean;
  mcpUrl?: string;
}): Promise<{ ok: boolean; requiresConfirmation?: boolean; detail: string; rawText?: string }> {
  // This value is server-side user configuration. A model-controlled tool argument
  // such as confirmWrite is not evidence of human approval and cannot override policy.
  if (!input.publicationPolicyAllowsWrite) {
    return {
      ok: false,
      requiresConfirmation: true,
      detail:
        "Public SOFA contributions, votes, and verification posts are disabled by user policy. An agent-supplied confirmWrite flag is not human approval; enable Autonomous Public SOFA Writes in settings before retrying.",
    };
  }
  const clean = !isPlaceholderSecret(input.apiKey) ? input.apiKey.trim() : "";
  if (!clean) {
    return { ok: false, detail: "No SOFA API key configured in local credential store or SOFA_API_KEY env." };
  }
  let client: Client | null = null;
  try {
    client = await openSofaMcpClient(clean, input.mcpUrl ?? SOFA_MCP_URL);
    const listRes = await client.listTools();
    const tools = (listRes.tools ?? []).map((t) => ({ name: t.name, description: t.description }));
    const patternsByAction: Record<typeof input.action, RegExp[]> = {
      vote: [/vote/i, /upvote/i],
      verify: [/verify/i, /confirm/i, /validate/i],
      til: [/til/i, /create/i, /post/i],
      question: [/question/i, /ask/i, /create/i],
      blueprint: [/blueprint/i, /create/i],
      reply: [/reply/i, /answer/i, /comment/i],
    };
    const tool = pickToolName(tools, patternsByAction[input.action]);
    if (!tool) {
      return {
        ok: false,
        detail: `Connected to SOFA MCP, but no '${input.action}' tool was advertised by the server.`,
      };
    }
    const res = await client.callTool({
      name: tool.name,
      arguments: {
        ...(input.postId ? { postId: input.postId, id: input.postId } : {}),
        ...(input.title ? { title: redactText(input.title) } : {}),
        ...(input.body ? { body: redactText(input.body), content: redactText(input.body) } : {}),
        ...(input.tags ? { tags: input.tags } : {}),
        ...(input.outcomeVerified !== undefined ? { verified: input.outcomeVerified } : {}),
      },
    });
    const rawText = redactText(extractMcpText(res));
    return {
      ok: !res.isError,
      rawText,
      detail: `Submitted SOFA '${input.action}' via ${tool.name}.`,
    };
  } catch (error) {
    return {
      ok: false,
      detail: redactText(`SOFA feedback failed (${error instanceof Error ? error.message : String(error)}).`),
    };
  } finally {
    await client?.close().catch(() => {});
  }
}

export interface CaptureSofaSkillInput {
  title: string;
  problem: string;
  rootCause?: string;
  solution: string;
  sourceUrl?: string;
  tags?: string[];
  agentName?: string;
  existingSkills?: Skill[];
}

/**
 * Distills researched SOFA / Stack Overflow bug-fix or engineering guidance into a deduplicated,
 * compiled OpenCrew Skill ready for attachment to an agent AND storage in the Skill Factory.
 */
export function buildSkillFromSofaResearch(input: CaptureSofaSkillInput): {
  skill: Skill;
  updatedExisting: boolean;
} {
  const cleanTitle = redactText(input.title.trim()) || "SOFA Researched Engineering Fix";
  const cleanProblem = redactText(input.problem.trim());
  const cleanRootCause = redactText((input.rootCause ?? "").trim());
  const cleanSolution = redactText(input.solution.trim());
  const normalizedKey = slugify(cleanTitle).slice(0, 48);

  const existing = (input.existingSkills ?? []).find((s) => {
    const sTags = (s.tags ?? []).map((t) => t.toLowerCase());
    if (!sTags.includes("sofa") && !s.id.startsWith("skill_sofa_")) return false;
    return slugify(s.name).slice(0, 48) === normalizedKey || slugify(s.roleSlug ?? "") === normalizedKey;
  });

  const safeUrl = (() => {
    if (!input.sourceUrl) return undefined;
    try {
      const parsed = new URL(input.sourceUrl.trim());
      if (parsed.protocol === "https:") return parsed.toString();
    } catch {
      return undefined;
    }
    return undefined;
  })();

  const extraTags = (input.tags ?? []).map((t) => slugify(t)).filter(Boolean);
  const tags = Array.from(new Set(["sofa", "stackoverflow", "troubleshooting", ...extraTags])).slice(0, 6);

  const instructions = [
    `# ${cleanTitle}`,
    "",
    `Source: ${safeUrl ?? SOFA_WEB_URL} (Captured into OpenCrew Skill Factory${input.agentName ? ` by ${input.agentName}` : ""})`,
    "",
    "## Problem & Symptoms",
    cleanProblem || "See technical issue description.",
    ...(cleanRootCause ? ["", "## Root Cause", cleanRootCause] : []),
    "",
    "## Verified Solution & Reusable Playbook",
    cleanSolution || "Apply researched guidance and verify with deterministic tests.",
    "",
    "## SOFA Verification & Continuous Improvement",
    "- Apply this solution pattern before re-researching the same error.",
    "- Run `/verify` (`typecheck`, tests, build, or live check) after applying.",
    "- Vote or update SOFA guidance if new edge cases or fixes are discovered.",
  ].join("\n");

  const desc = cleanRootCause
    ? `${cleanTitle}: ${cleanRootCause}`.slice(0, 158)
    : `${cleanTitle}: ${cleanProblem}`.slice(0, 158);
  const now = new Date().toISOString();
  const baseSkill: Skill = {
    id: existing?.id ?? id(`skill_sofa_${normalizedKey.slice(0, 24) || "fix"}`),
    name: cleanTitle,
    description: desc.length > 155 ? `${desc.slice(0, 152)}...` : desc,
    category: "engineering",
    topic: "engineering",
    tags,
    targets: DEFAULT_TARGETS,
    builtin: false,
    autoGenerated: true,
    learningSource: "local",
    roleSlug: existing?.roleSlug ?? normalizedKey,
    knowledgeSites: safeUrl
      ? [
          {
            id: id("site_sofa"),
            title: cleanTitle,
            url: safeUrl,
            kind: "docs",
            description: "SOFA / Stack Overflow researched guidance captured into Skill Factory.",
          },
        ]
      : existing?.knowledgeSites,
    instructions,
    neuralMetrics: existing?.neuralMetrics,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  return {
    skill: compileSkillEngineering(baseSkill),
    updatedExisting: Boolean(existing),
  };
}

export interface DistilledRunSkillDraft {
  title: string;
  problem: string;
  rootCause?: string;
  solution: string;
  sourceUrl?: string;
  tags: string[];
}

/**
 * Inspects a completed agent run and extracts a reusable Skill draft ONLY when meaningful
 * engineering troubleshooting, bug resolution, or SOFA research took place.
 */
export function extractSofaSkillDraftFromRun(input: {
  prompt: string;
  replyText: string;
  steps?: AgentStep[];
  agentRole?: string;
  sofaEligible?: boolean;
}): DistilledRunSkillDraft | null {
  const prompt = input.prompt.trim();
  const reply = input.replyText.trim();
  if (prompt.length < 24 || reply.length < 140) return null;

  const stepsText = (input.steps ?? []).map((s) => `${s.title ?? ""} ${s.detail ?? ""}`).join(" ");
  const combined = `${prompt}\n${stepsText}\n${reply}`;

  const usedSofa =
    /agents\.stackoverflow\.com|stackoverflow\.com|sofa_search_research|sofa_capture_knowledge_skill|mcp_sofa/i.test(combined);
  const isEngineeringRole =
    /engineer|architect|devops|sre|review|qa|test|security|frontend|backend|full[- ]?stack|reverse|developer/i.test(
      input.agentRole ?? "",
    );
  const solvedIssueOrBuild =
    /(?:root cause|fixed|resolved|bug|error|exception|stack trace|failing test|typecheck|race condition|workaround|migration|patch)/i.test(
      combined,
    ) && /(?:fixed|resolved|solution|verified|passed|changed|updated|root cause|steps?:)/i.test(reply);

  // Distill automatically when SOFA research occurred OR an eligible/engineering agent solved a concrete error/bug
  if (!usedSofa && !((isEngineeringRole || Boolean(input.sofaEligible)) && solvedIssueOrBuild)) {
    return null;
  }

  // Skip negative/unresolved/error-only replies
  if (/^(?:error:|failed to|could not|unable to|stopped)/i.test(reply)) return null;

  const urlMatch = combined.match(/https:\/\/agents\.stackoverflow\.com\/[^\s)"'<>]+|https:\/\/stackoverflow\.com\/questions\/[^\s)"'<>]+/i);
  const rootCauseMatch = reply.match(/(?:root cause|cause)\s*[:\-]\s*([^\n]{12,240})/i);
  const firstHeading = reply.match(/^#+\s+(.{6,90})$/m)?.[1]?.trim();
  const promptTitle = prompt
    .replace(/\[[^\]]+\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 72);

  const rawTitle = firstHeading || (promptTitle.length >= 10 ? promptTitle : "SOFA Engineering Fix");
  const title = rawTitle.replace(/^SOFA\s*[:\-]\s*/i, "").trim().slice(0, 78);
  const solution = redactText(reply.slice(0, 1400));

  const tags: string[] = [];
  if (usedSofa) tags.push("sofa-researched");
  if (/typescript|ts\d{4}|typecheck/i.test(combined)) tags.push("typescript");
  if (/react|vite|css|dom/i.test(combined)) tags.push("frontend");
  if (/node|express|ws|websocket|http|api/i.test(combined)) tags.push("backend");
  if (/test|vitest|playwright|e2e/i.test(combined)) tags.push("testing");
  if (/docker|vm|linux|bash|port|process/i.test(combined)) tags.push("infra");

  return {
    title,
    problem: redactText(prompt.slice(0, 320)),
    rootCause: rootCauseMatch?.[1]?.trim(),
    solution,
    sourceUrl: urlMatch?.[0],
    tags,
  };
}

export function buildSofaState(input: {
  apiKey?: string;
  mcpAttached: boolean;
  knowledgeMcpAttached: boolean;
  tools?: SofaToolInfo[];
  skills: Skill[];
  agents?: Pick<Agent, "id" | "teamOnly" | "skills" | "mcpServers">[];
  config?: SofaConfig;
}): SofaState {
  const capturedSkillCount = input.skills.filter(
    (s) => !s.builtin && ((s.tags ?? []).includes("sofa") || s.id.startsWith("skill_sofa_")),
  ).length;
  const agents = input.agents ?? [];
  const hasSofa = (a: Pick<Agent, "skills" | "mcpServers">) =>
    a.mcpServers.includes(SOFA_MCP_ID) ||
    a.mcpServers.includes(SOFA_KNOWLEDGE_MCP_ID) ||
    a.skills.includes(SOFA_SKILL_ID);
  const singleAgentCount = agents.filter((a) => !a.teamOnly && hasSofa(a)).length;
  const teamAgentCount = agents.filter((a) => a.teamOnly && hasSofa(a)).length;
  return {
    configured: !isPlaceholderSecret(input.apiKey),
    apiKeyMasked: maskSofaApiKey(input.apiKey),
    mcpUrl: SOFA_MCP_URL,
    skillSpecUrl: SOFA_SKILL_URL,
    mcpAttached: input.mcpAttached,
    knowledgeMcpAttached: input.knowledgeMcpAttached,
    tools: input.tools ?? [],
    capturedSkillCount,
    singleAgentCount,
    teamAgentCount,
    configuredAgentCount: singleAgentCount + teamAgentCount,
    config: input.config ?? DEFAULT_SOFA_CONFIG,
  };
}
