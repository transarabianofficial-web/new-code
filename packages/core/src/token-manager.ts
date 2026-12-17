import type {
  Agent,
  AgentTeam,
  AgentTokenPolicy,
  LiveModelTokenMetric,
  LiveSingleAgentTokenMetric,
  LiveTokenMonitorSnapshot,
  LiveTokenSession,
  ProviderId,
  TaskPriorityLevel,
  TeamMember,
  TeamMemberTokenAllocation,
  TeamRun,
  TeamTokenBudgetConfig,
  TeamTokenObservation,
  TokenOptimizationConfig,
} from "@opencrew/contracts";
import {
  defaultAgentTokenPolicy,
  defaultTeamTokenBudgetConfig,
  PRIORITY_WEIGHTS,
  PROVIDERS,
} from "@opencrew/contracts";
import { getOpenJevAllowanceSnapshot } from "./openjev";
import type { Store } from "./store";

export interface ActiveTokenRunSnapshot {
  runId: string;
  agentId: string;
  conversationId: string;
  taskId?: string;
  taskTitle: string;
  taskPriority: number;
  provider: ProviderId;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  startedAt: number;
}

export const OPTIMIZER_STACK_MCPS = {
  "single-agent-ide": ["mcp_compressor", "mcp_sqz", "mcp_serena", "mcp_token_lens"],
  "multi-agent-swarm": ["mcp_headroom", "mcp_agent_mcp", "mcp_compressor", "mcp_github_pm", "mcp_lastmile_agent", "mcp_token_lens"],
  "free-ast-commercial": ["mcp_serena", "mcp_ast_grep", "mcp_compressor", "mcp_sqz"],
} as const;

export const ALL_OPTIMIZER_MCP_IDS = new Set([
  "mcp_headroom",
  "mcp_compressor",
  "mcp_sqz",
  "mcp_token_lens",
  "mcp_serena",
  "mcp_ast_grep",
  "mcp_github_pm",
  "mcp_agent_mcp",
  "mcp_lastmile_agent",
]);

const SCHEMA_TOKENS_PER_MCP: Record<string, number> = {
  mcp_github: 1450,
  mcp_gitlab: 1200,
  mcp_browser: 980,
  mcp_playwright: 950,
  mcp_meta_ads: 920,
  mcp_dbhub: 840,
  mcp_duckdb: 620,
  mcp_toolbox: 880,
  mcp_google_analytics: 740,
  mcp_gsc: 540,
  mcp_whatsapp: 680,
  mcp_firecrawl: 620,
  mcp_beancount: 580,
  mcp_figma_ctx: 760,
  mcp_blender: 890,
};

function providerDisplayName(provider: string): string {
  return PROVIDERS.find((p) => p.id === provider)?.name ?? provider;
}

export function estimateTokensFromText(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function defaultTaskPriorityForMember(member: TeamMember): TaskPriorityLevel {
  if (member.taskPriority) return member.taskPriority;
  if (member.teamRole === "orchestrator" || member.teamRole === "validator" || member.teamRole === "reviewer") {
    return "high";
  }
  return "normal";
}

export function numericPriorityToLevel(num?: number): TaskPriorityLevel {
  if (typeof num !== "number") return "normal";
  if (num >= 90) return "critical";
  if (num >= 70) return "high";
  if (num <= 30) return "low";
  return "normal";
}

export function levelToNumericPriority(level: TaskPriorityLevel): number {
  switch (level) {
    case "critical":
      return 100;
    case "high":
      return 75;
    case "normal":
      return 50;
    case "low":
      return 25;
  }
}

export function schemaCompressionFactor(level: TokenOptimizationConfig["schemaCompression"]): number {
  switch (level) {
    case "max":
      return 0.72;
    case "medium":
      return 0.52;
    case "low":
      return 0.28;
    default:
      return 0;
  }
}

export function runtimeOptimizationSavingsRatio(opt: TokenOptimizationConfig, scope: "single" | "team"): number {
  let savedRatio = 0;
  if (opt.schemaCompression === "max") savedRatio += 0.14;
  else if (opt.schemaCompression === "medium") savedRatio += 0.09;
  else if (opt.schemaCompression === "low") savedRatio += 0.04;
  if (opt.outputCompression) savedRatio += 0.18; // headroomlabs-ai/headroom
  if (opt.deduplicateLogs) savedRatio += 0.09; // ojuschugh1/sqz
  if (opt.astCodeLookup) savedRatio += 0.12; // oraios/serena or ast-grep-mcp
  if (scope === "team" && opt.sharedKnowledgeGraph) savedRatio += 0.14; // rinadelph/Agent-MCP
  return Math.min(0.68, savedRatio);
}

/**
 * Observes live & historical LLM token usage across single agents and team agents,
 * distributes shared single-model team budgets dynamically by task priority, and
 * enforces/reports MCP token optimization savings (Headroom, mcp-compressor, sqz, Serena, Agent-MCP).
 */
export class TokenManager {
  constructor(private readonly store: Store) {}

  getAgentPolicy(agent: Agent): AgentTokenPolicy {
    const fallback = defaultAgentTokenPolicy(agent.teamOnly ? "team" : "single");
    if (!agent.tokenPolicy) return fallback;
    return {
      ...fallback,
      ...agent.tokenPolicy,
      optimization: {
        ...fallback.optimization,
        ...(agent.tokenPolicy.optimization ?? {}),
      },
    };
  }

  getTeamBudget(team: AgentTeam): TeamTokenBudgetConfig {
    const fallback = defaultTeamTokenBudgetConfig();
    if (!team.tokenBudget) return fallback;
    return {
      ...fallback,
      ...team.tokenBudget,
      optimization: {
        ...fallback.optimization,
        ...(team.tokenBudget.optimization ?? {}),
      },
    };
  }

  estimateSchemaTokens(agent: Agent, opt: TokenOptimizationConfig): { rawTokens: number; savedTokens: number; effectiveTokens: number } {
    const nonOptimizerMcps = agent.mcpServers.filter((idVal) => !ALL_OPTIMIZER_MCP_IDS.has(idVal));
    let rawTokens = agent.skills.length * 140;
    for (const mcpId of nonOptimizerMcps) {
      rawTokens += SCHEMA_TOKENS_PER_MCP[mcpId] ?? 420;
    }
    const factor = schemaCompressionFactor(opt.schemaCompression);
    const savedTokens = Math.round(rawTokens * factor);
    return {
      rawTokens,
      savedTokens,
      effectiveTokens: Math.max(0, rawTokens - savedTokens),
    };
  }

  /**
   * Observes current team token consumption (both finished messages and active in-flight runs)
   * and distributes available pool tokens across members by task priority.
   * Especially designed for teams sharing a single LLM model so high-priority tasks
   * never stall while idle/low-priority members hold unused quota.
   */
  observeAndDistributeTeamTokens(
    team: AgentTeam,
    options: { run?: TeamRun; activeRuns?: ActiveTokenRunSnapshot[] } = {},
  ): TeamTokenObservation {
    const budget = this.getTeamBudget(team);
    const activeRuns = options.activeRuns ?? [];
    const run = options.run;
    const nowMs = Date.now();
    const cutoffMs = run ? Date.parse(run.startedAt) : nowMs - 24 * 3600_000;

    // Inspect models across team members to detect single-model shared operation
    const distinctModels = new Set<string>();
    const memberModels = new Map<string, { provider: ProviderId; model: string }>();
    for (const m of team.members) {
      const ag = this.store.agent(m.agentId);
      const prov = (budget.singleModelLock?.enabled ? budget.singleModelLock.provider : ag?.provider) ?? this.store.settings.defaultProvider;
      const mod = (budget.singleModelLock?.enabled ? budget.singleModelLock.model : ag?.model) ?? this.store.settings.defaultModel;
      distinctModels.add(`${prov}:${mod}`);
      memberModels.set(m.agentId, { provider: prov, model: mod });
    }

    const singleModelActive = Boolean(budget.singleModelLock?.enabled) || budget.mode === "shared-single-model" || distinctModels.size <= 1;
    const firstModel = [...distinctModels][0];
    const [firstProv, ...restModel] = (firstModel ?? `${this.store.settings.defaultProvider}:${this.store.settings.defaultModel}`).split(":");
    const sharedProvider = singleModelActive
      ? (budget.singleModelLock?.enabled ? budget.singleModelLock.provider : (firstProv as ProviderId))
      : undefined;
    const sharedModel = singleModelActive
      ? (budget.singleModelLock?.enabled ? budget.singleModelLock.model : restModel.join(":"))
      : undefined;

    const totalBudget = Math.max(10_000, run ? budget.totalRunTokenBudget : budget.totalDailyTokenBudget);
    const reservePct = Math.min(45, Math.max(0, budget.reserveBufferPct));
    const reserveTokens = Math.round(totalBudget * (reservePct / 100));
    const distributableBudget = Math.max(5_000, totalBudget - reserveTokens);

    // Aggregate consumption per member in this run or 24h team window
    const memberConsumed = new Map<string, { tokens: number; cached: number; recentTokens: number }>();
    for (const m of team.members) {
      memberConsumed.set(m.agentId, { tokens: 0, cached: 0, recentTokens: 0 });
    }

    const teamMessages = this.store.messages.filter((msg) => {
      if (msg.role !== "agent" || !msg.usage) return false;
      const ms = Date.parse(msg.createdAt);
      if (Number.isFinite(cutoffMs) && Number.isFinite(ms) && ms < cutoffMs) return false;
      const conv = this.store.conversation(msg.conversationId);
      const belongsToTeam = msg.conversationId === team.conversationId || conv?.teamId === team.id;
      return belongsToTeam;
    });

    for (const msg of teamMessages) {
      const bucket = memberConsumed.get(msg.authorId);
      if (!bucket || !msg.usage) continue;
      const total = Math.max(0, (msg.usage.inputTokens ?? 0) + (msg.usage.outputTokens ?? 0));
      bucket.tokens += total;
      bucket.cached += Math.max(0, msg.usage.cachedTokens ?? 0);
      const ageMs = nowMs - Date.parse(msg.createdAt);
      if (Number.isFinite(ageMs) && ageMs <= 10 * 60_000) {
        bucket.recentTokens += total;
      }
    }

    // Add live streaming in-flight tokens for active team members
    const activeByAgent = new Map<string, ActiveTokenRunSnapshot>();
    for (const ar of activeRuns) {
      const conv = this.store.conversation(ar.conversationId);
      if (ar.conversationId === team.conversationId || conv?.teamId === team.id) {
        activeByAgent.set(ar.agentId, ar);
        const bucket = memberConsumed.get(ar.agentId);
        if (bucket) {
          const liveTok = ar.inputTokens + ar.outputTokens;
          bucket.tokens += liveTok;
          bucket.cached += ar.cachedTokens;
          bucket.recentTokens += liveTok;
        }
      }
    }

    // Determine effective priority weights (base member priority + live task priority boost)
    const ratioSaved = runtimeOptimizationSavingsRatio(budget.optimization, "team");
    const memberDrafts = team.members.map((m) => {
      const ag = this.store.agent(m.agentId);
      const liveRun = activeByAgent.get(m.agentId);
      const queuedTask = this.store.tasks.find(
        (t) => t.agentId === m.agentId && (t.status === "running" || t.status === "queued") && (t.conversationId === team.conversationId || this.store.conversation(t.conversationId)?.teamId === team.id),
      );
      const taskPriority: TaskPriorityLevel = liveRun
        ? numericPriorityToLevel(liveRun.taskPriority)
        : queuedTask
          ? numericPriorityToLevel(queuedTask.priority)
          : defaultTaskPriorityForMember(m);
      const baseWeight = PRIORITY_WEIGHTS[taskPriority];
      const activeBoost = liveRun ? 1.35 : queuedTask ? 1.15 : 1.0;
      const weight = Number((baseWeight * activeBoost).toFixed(2));
      const consumed = memberConsumed.get(m.agentId)?.tokens ?? 0;
      const cached = memberConsumed.get(m.agentId)?.cached ?? 0;
      const saved = Math.round(consumed * ratioSaved);
      const mInfo = memberModels.get(m.agentId) ?? {
        provider: this.store.settings.defaultProvider,
        model: this.store.settings.defaultModel,
      };
      return {
        member: m,
        agent: ag,
        provider: mInfo.provider,
        model: mInfo.model,
        taskPriority,
        weight,
        consumed,
        cached,
        saved,
        isActive: Boolean(liveRun || queuedTask),
        activeTaskTitle: liveRun?.taskTitle ?? queuedTask?.title,
      };
    });

    const totalWeight = Math.max(1, memberDrafts.reduce((acc, d) => acc + d.weight, 0));

    // Pass 1: Initial proportional allocation by priority weight
    const baseAlloc = memberDrafts.map((d) => Math.floor(distributableBudget * (d.weight / totalWeight)));

    // Pass 2: Dynamic reallocation when overflowPolicy === "reallocate"
    const reallocatedBonus = new Array<number>(memberDrafts.length).fill(0);
    const allocationLog: { at: string; summary: string }[] = [];
    if (budget.overflowPolicy === "reallocate" && memberDrafts.length > 1) {
      let surplusPool = 0;
      const donations: { idx: number; amount: number }[] = [];
      const needyIndices: number[] = [];

      for (let i = 0; i < memberDrafts.length; i += 1) {
        const d = memberDrafts[i]!;
        const cap = baseAlloc[i]!;
        const needsMore = d.consumed > cap * 0.85 || (d.isActive && (d.taskPriority === "critical" || d.taskPriority === "high"));
        if (!d.isActive && d.consumed < cap * 0.35 && (d.taskPriority === "low" || d.taskPriority === "normal")) {
          const donate = Math.floor((cap - d.consumed) * 0.4);
          if (donate > 500) {
            surplusPool += donate;
            donations.push({ idx: i, amount: donate });
          }
        } else if (needsMore) {
          needyIndices.push(i);
        }
      }

      if (surplusPool > 0 && needyIndices.length > 0) {
        for (const don of donations) {
          reallocatedBonus[don.idx] = -don.amount;
        }
        const needyWeight = needyIndices.reduce((s, idx) => s + memberDrafts[idx]!.weight, 0);
        for (const idx of needyIndices) {
          const share = Math.floor(surplusPool * (memberDrafts[idx]!.weight / Math.max(1, needyWeight)));
          reallocatedBonus[idx]! += share;
        }
        const donorNames = donations.map((don) => memberDrafts[don.idx]?.agent?.name ?? memberDrafts[don.idx]!.member.agentId).slice(0, 3).join(", ");
        const needyNames = needyIndices.map((idx) => memberDrafts[idx]?.agent?.name ?? memberDrafts[idx]!.member.agentId).slice(0, 3).join(", ");
        allocationLog.push({
          at: new Date(nowMs).toISOString(),
          summary: `Reallocated ${surplusPool.toLocaleString()} idle tokens from [${donorNames}] -> priority tasks [${needyNames}]`,
        });
      }
    }

    const consumedTotal = memberDrafts.reduce((s, d) => s + d.consumed, 0);
    const cachedTotal = memberDrafts.reduce((s, d) => s + d.cached, 0);
    const savedTotal = memberDrafts.reduce((s, d) => s + d.saved, 0);
    const recentTokensTotal = [...memberConsumed.values()].reduce((s, b) => s + b.recentTokens, 0);
    const teamUtilPct = totalBudget > 0 ? Math.min(100, Math.round((consumedTotal / totalBudget) * 100)) : 0;

    const allocations: TeamMemberTokenAllocation[] = memberDrafts.map((d, idx) => {
      const allocated = Math.max(500, baseAlloc[idx]! + reallocatedBonus[idx]!);
      const remaining = Math.max(0, allocated - d.consumed);
      const utilPct = allocated > 0 ? Math.min(100, Math.round((d.consumed / allocated) * 100)) : 0;
      let status: TeamMemberTokenAllocation["status"] = "healthy";
      if (remaining <= 0) status = "exhausted";
      else if (budget.overflowPolicy === "throttle-low-priority" && d.taskPriority === "low" && teamUtilPct >= 75) status = "throttled";
      else if (utilPct >= 80) status = "warning";

      return {
        agentId: d.member.agentId,
        agentName: d.agent?.name ?? d.member.agentId,
        avatar: d.agent?.avatar ?? "/avatars/atlas.png",
        color: d.agent?.color ?? "#38bdf8",
        teamRole: d.member.teamRole,
        provider: d.provider,
        model: d.model,
        taskPriority: d.taskPriority,
        priorityWeight: d.weight,
        allocatedTokens: allocated,
        consumedTokens: d.consumed,
        cachedTokens: d.cached,
        savedTokens: d.saved,
        remainingTokens: remaining,
        reallocatedBonus: reallocatedBonus[idx]!,
        utilizationPct: utilPct,
        status,
        activeTaskTitle: d.activeTaskTitle,
      };
    });

    const summaryTargetModel = sharedModel?.startsWith(`${sharedProvider}/`) ? sharedModel : `${sharedProvider}/${sharedModel}`;
    if (allocationLog.length === 0) {
      allocationLog.push({
        at: new Date(nowMs).toISOString(),
        summary: singleModelActive
          ? `Shared model ${summaryTargetModel}: ${distributableBudget.toLocaleString()} tokens distributed across ${allocations.length} members (${reserveTokens.toLocaleString()} reserved)`
          : `Distributed ${distributableBudget.toLocaleString()} tokens by task priority across ${allocations.length} agents`,
      });
    }

    return {
      teamId: team.id,
      runId: run?.id,
      mode: budget.mode,
      singleModelActive,
      sharedProvider,
      sharedModel,
      distinctModelCount: distinctModels.size,
      totalBudget,
      reserveTokens,
      distributableBudget,
      consumedTotal,
      cachedTotal,
      savedTotal,
      remainingTotal: Math.max(0, totalBudget - consumedTotal),
      utilizationPct: teamUtilPct,
      burnRateTokensPerMin: Math.round(recentTokensTotal / 10),
      allocations,
      allocationLog,
      updatedAt: new Date(nowMs).toISOString(),
    };
  }

  /**
   * Guardrail check executed right before dispatching an agent turn.
   */
  checkDispatchGuardrail(
    agent: Agent,
    conversationId: string,
    activeRuns: ActiveTokenRunSnapshot[] = [],
  ): { allowed: boolean; throttleConcise: boolean; reason?: string; remainingTokens?: number } {
    const policy = this.getAgentPolicy(agent);
    if (!policy.enabled) return { allowed: true, throttleConcise: false };

    const conv = this.store.conversation(conversationId);
    const team = conv?.teamId
      ? this.store.team(conv.teamId)
      : this.store.teams.find((t) => t.conversationId === conversationId);

    if (team) {
      const budget = this.getTeamBudget(team);
      if (budget.enabled) {
        const obs = this.observeAndDistributeTeamTokens(team, { activeRuns });
        const alloc = obs.allocations.find((a) => a.agentId === agent.id);
        if (alloc) {
          if (alloc.status === "exhausted" && budget.overflowPolicy === "pause-on-cap" && alloc.taskPriority !== "critical") {
            return {
              allowed: false,
              throttleConcise: true,
              remainingTokens: 0,
              reason: `Team priority token cap reached for ${agent.name} (${alloc.consumedTokens.toLocaleString()}/${alloc.allocatedTokens.toLocaleString()} tokens on ${obs.sharedModel ?? agent.model}). Raise priority or rebalance team tokens to continue.`,
            };
          }
          if (alloc.status === "throttled" || alloc.status === "warning") {
            return { allowed: true, throttleConcise: true, remainingTokens: alloc.remainingTokens };
          }
          return { allowed: true, throttleConcise: false, remainingTokens: alloc.remainingTokens };
        }
      }
    }

    // Single standalone agent daily cap
    if (policy.dailyTokenLimit > 0) {
      const dayStartMs = Date.now() - 24 * 3600_000;
      const usedToday = this.store.messages
        .filter((m) => m.role === "agent" && m.authorId === agent.id && m.usage && Date.parse(m.createdAt) >= dayStartMs)
        .reduce((s, m) => s + (m.usage?.inputTokens ?? 0) + (m.usage?.outputTokens ?? 0), 0);
      if (usedToday >= policy.dailyTokenLimit && policy.overflowAction === "pause") {
        return {
          allowed: false,
          throttleConcise: true,
          remainingTokens: 0,
          reason: `Daily token budget reached for ${agent.name} (${usedToday.toLocaleString()}/${policy.dailyTokenLimit.toLocaleString()} tokens).`,
        };
      }
      if (usedToday >= policy.dailyTokenLimit * 0.85) {
        return { allowed: true, throttleConcise: true, remainingTokens: Math.max(0, policy.dailyTokenLimit - usedToday) };
      }
    }

    return { allowed: true, throttleConcise: false };
  }

  /**
   * Builds compact token-optimization instructions appended to the prompt when enabled.
   */
  buildPromptBudgetDirective(agent: Agent, conversationId: string, throttleConcise: boolean): string {
    const policy = this.getAgentPolicy(agent);
    const conv = this.store.conversation(conversationId);
    const team = conv?.teamId
      ? this.store.team(conv.teamId)
      : this.store.teams.find((t) => t.conversationId === conversationId);
    const opt = team ? this.getTeamBudget(team).optimization : policy.optimization;

    const hints: string[] = [];
    if (opt.schemaCompression !== "off") hints.push(`mcp-compressor(${opt.schemaCompression})`);
    if (opt.outputCompression) hints.push("headroom(JSON/RAG compression)");
    if (opt.deduplicateLogs) hints.push("sqz(log deduplication)");
    if (opt.astCodeLookup) hints.push("serena/ast-grep(AST symbol reads instead of full-file dumps)");
    if (team && opt.sharedKnowledgeGraph) hints.push("Agent-MCP(share concise slice summaries, not full logs)");

    const lines = [`[TOKEN_OPTIMIZATION]: Active stack = ${hints.join(", ") || "standard"}. Write verbose dumps to workspace files and return concise diffs + evidence.`];
    if (team) {
      const obs = this.observeAndDistributeTeamTokens(team);
      const alloc = obs.allocations.find((a) => a.agentId === agent.id);
      if (alloc) {
        lines.push(
          `[TEAM_PRIORITY_QUOTA]: Shared model=${obs.sharedModel ?? agent.model} · Task priority=${alloc.taskPriority.toUpperCase()} · Remaining quota=${alloc.remainingTokens.toLocaleString()}/${alloc.allocatedTokens.toLocaleString()} tokens.`,
        );
      }
    }
    if (throttleConcise || policy.perTurnTokenLimit > 0) {
      const cap = policy.perTurnTokenLimit > 0 ? ` Keep output <= ${policy.perTurnTokenLimit} tokens.` : "";
      lines.push(`[BUDGET_GUARDRAIL]: Budget pressure detected — avoid repeating tool traces or redundant context.${cap}`);
    }
    return lines.join("\n");
  }

  /**
   * Builds the real-time monitor payload covering ANY LLM model across Single Agents and Team Agents.
   */
  buildLiveMonitor(windowHours = 24, activeRuns: ActiveTokenRunSnapshot[] = []): LiveTokenMonitorSnapshot {
    const nowMs = Date.now();
    const cutoffMs = windowHours > 0 ? nowMs - windowHours * 3600_000 : 0;
    const agentById = new Map(this.store.agents.map((a) => [a.id, a]));
    const teamByConv = new Map<string, AgentTeam>();
    for (const t of this.store.teams) {
      teamByConv.set(t.conversationId, t);
    }

    const teamObsMap = new Map<string, TeamTokenObservation>();
    for (const team of this.store.teams) {
      const activeTeamRun = this.store.teamRuns.find((r) => r.teamId === team.id && r.status === "running");
      teamObsMap.set(team.id, this.observeAndDistributeTeamTokens(team, { run: activeTeamRun, activeRuns }));
    }

    const activeSessions: LiveTokenSession[] = activeRuns.map((ar) => {
      const ag = agentById.get(ar.agentId);
      const conv = this.store.conversation(ar.conversationId);
      const team = conv?.teamId ? this.store.team(conv.teamId) : teamByConv.get(ar.conversationId);
      const elapsedMs = Math.max(500, nowMs - ar.startedAt);
      const totalTokens = ar.inputTokens + ar.outputTokens;
      const opt = team ? this.getTeamBudget(team).optimization : ag ? this.getAgentPolicy(ag).optimization : defaultAgentTokenPolicy().optimization;
      const savedRatio = runtimeOptimizationSavingsRatio(opt, team ? "team" : "single");
      const alloc = team ? teamObsMap.get(team.id)?.allocations.find((a) => a.agentId === ar.agentId) : undefined;
      return {
        runId: ar.runId,
        agentId: ar.agentId,
        agentName: ag?.name ?? ar.agentId,
        avatar: ag?.avatar ?? "/avatars/atlas.png",
        color: ag?.color ?? "#38bdf8",
        scope: team ? "team" : "single",
        teamId: team?.id,
        teamName: team?.name,
        provider: ar.provider,
        model: ar.model,
        taskTitle: ar.taskTitle,
        taskPriority: numericPriorityToLevel(ar.taskPriority),
        inputTokens: ar.inputTokens,
        outputTokens: ar.outputTokens,
        cachedTokens: ar.cachedTokens,
        totalTokens,
        estimatedSavedTokens: Math.round(totalTokens * savedRatio),
        tokensPerSec: Number((totalTokens / (elapsedMs / 1000)).toFixed(1)),
        durationMs: elapsedMs,
        allocatedCapTokens: alloc?.allocatedTokens,
        utilizationPct: alloc?.utilizationPct,
        startedAt: new Date(ar.startedAt).toISOString(),
      };
    });

    // Aggregate per provider:model across ALL historical messages in window + active sessions
    const modelMap = new Map<string, {
      provider: ProviderId;
      model: string;
      inputTokens: number;
      outputTokens: number;
      cachedTokens: number;
      savedTokens: number;
      costUsd: number;
      recentTokens: number;
      lastActiveAt?: string;
      singleAgentIds: Set<string>;
      teamAgentIds: Set<string>;
    }>();

    const ensureModelBucket = (provider: ProviderId, model: string) => {
      const key = `${provider}:${model}`;
      let b = modelMap.get(key);
      if (!b) {
        b = {
          provider,
          model,
          inputTokens: 0,
          outputTokens: 0,
          cachedTokens: 0,
          savedTokens: 0,
          costUsd: 0,
          recentTokens: 0,
          singleAgentIds: new Set(),
          teamAgentIds: new Set(),
        };
        modelMap.set(key, b);
      }
      return b;
    };

    // Pre-register every model currently configured across single & team agents so zero-usage models still show up
    for (const ag of this.store.agents) {
      const b = ensureModelBucket(ag.provider, ag.model);
      if (ag.teamOnly) b.teamAgentIds.add(ag.id);
      else b.singleAgentIds.add(ag.id);
    }

    const singleAgentWindow = new Map<string, { today: number; total: number; saved: number }>();

    for (const msg of this.store.messages) {
      if (msg.role !== "agent" || !msg.usage) continue;
      const ms = Date.parse(msg.createdAt);
      const ag = agentById.get(msg.authorId);
      const provider = msg.usage.provider || ag?.provider || this.store.settings.defaultProvider;
      const model = msg.usage.model || ag?.model || this.store.settings.defaultModel;
      const inTok = Math.max(0, msg.usage.inputTokens ?? 0);
      const outTok = Math.max(0, msg.usage.outputTokens ?? 0);
      const cachedTok = Math.max(0, msg.usage.cachedTokens ?? 0);
      const total = inTok + outTok;
      const conv = this.store.conversation(msg.conversationId);
      const isTeamMsg = Boolean(ag?.teamOnly || conv?.teamId || teamByConv.has(msg.conversationId));
      const opt = ag ? this.getAgentPolicy(ag).optimization : defaultAgentTokenPolicy().optimization;
      const saved = Math.round(total * runtimeOptimizationSavingsRatio(opt, isTeamMsg ? "team" : "single"));

      if (ag && !ag.teamOnly) {
        const cur = singleAgentWindow.get(ag.id) ?? { today: 0, total: 0, saved: 0 };
        cur.total += total;
        if (Number.isFinite(ms) && ms >= nowMs - 24 * 3600_000) {
          cur.today += total;
          cur.saved += saved;
        }
        singleAgentWindow.set(ag.id, cur);
      }

      if (cutoffMs && Number.isFinite(ms) && ms < cutoffMs) continue;

      const mb = ensureModelBucket(provider, model);
      mb.inputTokens += inTok;
      mb.outputTokens += outTok;
      mb.cachedTokens += cachedTok;
      mb.savedTokens += saved;
      mb.costUsd += Math.max(0, msg.usage.costUsd ?? 0);
      if (Number.isFinite(ms) && ms >= nowMs - 10 * 60_000) mb.recentTokens += total;
      if (!mb.lastActiveAt || msg.createdAt > mb.lastActiveAt) mb.lastActiveAt = msg.createdAt;
      if (ag) {
        if (isTeamMsg) mb.teamAgentIds.add(ag.id);
        else mb.singleAgentIds.add(ag.id);
      }
    }

    // Add live active streaming runs into model totals
    for (const s of activeSessions) {
      const mb = ensureModelBucket(s.provider, s.model);
      mb.inputTokens += s.inputTokens;
      mb.outputTokens += s.outputTokens;
      mb.cachedTokens += s.cachedTokens;
      mb.savedTokens += s.estimatedSavedTokens;
      mb.recentTokens += s.totalTokens;
      mb.lastActiveAt = s.startedAt;
    }

    const models: LiveModelTokenMetric[] = [...modelMap.entries()]
      .map(([key, b]) => {
        const totalTokens = b.inputTokens + b.outputTokens;
        const activeRunsCount = activeSessions.filter((s) => `${s.provider}:${s.model}` === key).length;
        const sharedTeams = this.store.teams
          .filter((t) => {
            const obs = teamObsMap.get(t.id);
            return obs?.singleModelActive && `${obs.sharedProvider}:${obs.sharedModel}` === key;
          })
          .map((t) => ({ teamId: t.id, teamName: t.name }));

        return {
          key,
          provider: b.provider,
          providerName: providerDisplayName(b.provider),
          model: b.model,
          activeRuns: activeRunsCount,
          singleAgentCount: b.singleAgentIds.size,
          teamAgentCount: b.teamAgentIds.size,
          sharedSingleModelTeams: sharedTeams,
          inputTokens: b.inputTokens,
          outputTokens: b.outputTokens,
          cachedTokens: b.cachedTokens,
          totalTokens,
          estimatedSavedTokens: b.savedTokens,
          costUsd: b.costUsd,
          cacheHitPct: b.inputTokens > 0 ? Math.min(100, Math.round((b.cachedTokens / b.inputTokens) * 100)) : 0,
          tokensPerMin: Math.round(b.recentTokens / 10),
          lastActiveAt: b.lastActiveAt,
        };
      })
      .sort((a, b) => b.activeRuns - a.activeRuns || b.totalTokens - a.totalTokens || b.teamAgentCount + b.singleAgentCount - (a.teamAgentCount + a.singleAgentCount));

    const singleAgents: LiveSingleAgentTokenMetric[] = this.store.agents
      .filter((a) => !a.teamOnly)
      .map((ag) => {
        const policy = this.getAgentPolicy(ag);
        const schema = this.estimateSchemaTokens(ag, policy.optimization);
        const win = singleAgentWindow.get(ag.id) ?? { today: 0, total: 0, saved: 0 };
        const live = activeSessions.filter((s) => s.agentId === ag.id).reduce((sum, s) => sum + s.totalTokens, 0);
        const todayWithLive = win.today + live;
        const utilPct = policy.dailyTokenLimit > 0 ? Math.min(100, Math.round((todayWithLive / policy.dailyTokenLimit) * 100)) : 0;
        const optMcps = ag.mcpServers.filter((idVal) => ALL_OPTIMIZER_MCP_IDS.has(idVal));
        return {
          agentId: ag.id,
          name: ag.name,
          avatar: ag.avatar,
          color: ag.color,
          status: ag.status,
          provider: ag.provider,
          model: ag.model,
          activeTokens: live,
          todayTokens: todayWithLive,
          totalTokens: win.total + live,
          estimatedSavedTokens: win.saved + schema.savedTokens,
          dailyLimit: policy.dailyTokenLimit,
          utilizationPct: utilPct,
          schemaBloatTokens: schema.rawTokens,
          schemaSavedTokens: schema.savedTokens,
          mcpCount: ag.mcpServers.length,
          optimizerMcps: optMcps,
          policy,
        };
      });

    const teams = this.store.teams.map((t) => ({
      teamId: t.id,
      teamName: t.name,
      domain: t.domain,
      icon: t.icon,
      color: t.color,
      budget: this.getTeamBudget(t),
      observation: teamObsMap.get(t.id)!,
    }));

    const windowTotalTokens = models.reduce((s, m) => s + m.totalTokens, 0);
    const openjevAllowance = getOpenJevAllowanceSnapshot(this.store.openjevConfig);
    const windowSavedTokens =
      models.reduce((s, m) => s + m.estimatedSavedTokens, 0) +
      openjevAllowance.estimatedFrontierTokensSaved;
    const windowCostUsd = models.reduce((s, m) => s + m.costUsd, 0);
    const liveTokensPerMin = models.reduce((s, m) => s + m.tokensPerMin, 0);
    const compressionSavingsPct =
      windowTotalTokens + windowSavedTokens > 0
        ? Math.min(95, Math.round((windowSavedTokens / (windowTotalTokens + windowSavedTokens)) * 100))
        : 0;

    return {
      timestamp: new Date(nowMs).toISOString(),
      windowHours,
      summary: {
        activeRuns: activeSessions.length,
        singleAgentsActive: activeSessions.filter((s) => s.scope === "single").length,
        teamAgentsActive: activeSessions.filter((s) => s.scope === "team").length,
        distinctModelsUsed: models.filter((m) => m.totalTokens > 0 || m.activeRuns > 0).length || models.length,
        sharedSingleModelTeams: teams.filter((t) => t.observation.singleModelActive).length,
        liveTokensPerMin,
        windowTotalTokens,
        windowSavedTokens,
        windowCostUsd,
        compressionSavingsPct,
        openjevCalls: openjevAllowance.callsCount,
        openjevInputTokens: openjevAllowance.dailyUsedTokens,
        openjevCacheHits: openjevAllowance.cacheHits,
        openjevFrontierTokensSaved: openjevAllowance.estimatedFrontierTokensSaved,
      },
      liveSessions: activeSessions,
      models,
      singleAgents,
      teams,
    };
  }
}
