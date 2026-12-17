import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, Cpu, Gauge, Loader2, RefreshCw, ShieldCheck, SlidersHorizontal, Sparkles, Users, Zap } from "lucide-react";
import type {
  LiveTokenMonitorSnapshot,
  TaskPriorityLevel,
  TeamTokenBudgetConfig,
  TokenOptimizationConfig,
  UsageReport,
} from "@opencrew/contracts";
import { SubSectionIcon } from "../components/Bevel3DIcons";
import { Avatar, Badge, Button, Card, SectionHeader, Select } from "../components/ui";
import { cx, formatCost, formatProviderModel, formatTokens } from "../lib/format";
import { useStore } from "../lib/store";

const PROVIDER_COLORS: Record<string, string> = {
  opencode: "#4ade80",
  openrouter: "#0ea5e9",
  nvidia: "#76b900",
  deepseek: "#2563eb",
  glm: "#f97316",
  openai: "#10a37f",
  "anthropic-api": "#c084fc",
  "gemini-api": "#4285f4",
  gemini: "#3b82f6",
  claude: "#f97316",
  codex: "#a855f7",
  grok: "#ec4899",
  ollama: "#14b8a6",
  lmstudio: "#eab308",
  "openai-compatible": "#6366f1",
  acp: "#06b6d4",
};

const PRIORITY_BADGE_TONE: Record<TaskPriorityLevel, "red" | "yellow" | "blue" | "neutral"> = {
  critical: "red",
  high: "yellow",
  normal: "blue",
  low: "neutral",
};

function providerColor(provider: string): string {
  return PROVIDER_COLORS[provider] ?? "#8b5cf6";
}

export function UsageView() {
  const store = useStore();
  const [viewMode, setViewMode] = useState<"live" | "analytics">("live");
  const [windowHours, setWindowHours] = useState<number>(24);
  const [monitorState, setMonitorState] = useState<LiveTokenMonitorSnapshot | null>(null);
  const [loadingMonitor, setLoadingMonitor] = useState(false);
  const [scopeFilter, setScopeFilter] = useState<"all" | "single" | "team">("all");
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [agentId, setAgentId] = useState<string>("");
  const [metric, setMetric] = useState<"cost" | "tokens">("cost");
  const [days, setDays] = useState<number>(30);
  const [breakdownTab, setBreakdownTab] = useState<"model" | "agent" | "day" | "skill">("agent");
  const [showDailyTable, setShowDailyTable] = useState(false);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [report, setReport] = useState<UsageReport | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);

  const loadMonitor = useCallback(async () => {
    setLoadingMonitor(true);
    try {
      const next = await store.request<LiveTokenMonitorSnapshot>({
        type: "token.monitor",
        windowHours,
      });
      setMonitorState(next);
    } catch {
      // Keep previous telemetry if transient failure occurs.
    } finally {
      setLoadingMonitor(false);
    }
  }, [store, windowHours]);

  const loadReport = useCallback(async () => {
    setLoadingReport(true);
    try {
      const next = await store.request<UsageReport>({
        type: "usage.report",
        days,
        agentId: agentId || undefined,
      });
      setReport(next);
    } catch {
      // Keep the previous report on screen if refresh fails.
    } finally {
      setLoadingReport(false);
    }
  }, [store, days, agentId]);

  useEffect(() => {
    if (!store.connected) return;
    void loadMonitor();
    void loadReport();
  }, [store.connected, loadMonitor, loadReport]);

  // Reflect real-time pushed token.live events immediately when using the default 24h window
  const monitor = useMemo(() => {
    if (windowHours === 24 && store.tokenMonitor) {
      if (!monitorState || store.tokenMonitor.timestamp >= monitorState.timestamp) {
        return store.tokenMonitor;
      }
    }
    return monitorState ?? store.tokenMonitor;
  }, [windowHours, store.tokenMonitor, monitorState]);

  // Periodic light polling while user watches Live Monitor tab so burn-rates & active elapsed times tick cleanly
  useEffect(() => {
    if (!store.connected || viewMode !== "live") return;
    const timer = setInterval(() => {
      void loadMonitor();
    }, 4000);
    return () => clearInterval(timer);
  }, [store.connected, viewMode, loadMonitor]);

  const handleEquipPreset = async (
    targetType: "agent" | "team",
    targetId: string,
    preset: "single-agent-ide" | "multi-agent-swarm" | "free-ast-commercial",
  ) => {
    setBusyKey(`${targetType}:${targetId}:${preset}`);
    try {
      await store.request({
        type: "team.attachOptimizerStack",
        targetType,
        targetId,
        preset,
      });
      store.pushToast("success", `Equipped ${preset} MCP optimization stack.`);
      await loadMonitor();
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Failed to equip optimizer stack");
    } finally {
      setBusyKey(null);
    }
  };

  const handleRebalanceTeam = async (teamId: string) => {
    setBusyKey(`rebalance:${teamId}`);
    try {
      await store.request({ type: "team.tokenRebalance", teamId });
      store.pushToast("success", "Rebalanced team shared token pool by task priority.");
      await loadMonitor();
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Failed to rebalance team tokens");
    } finally {
      setBusyKey(null);
    }
  };

  const handleMemberPriorityChange = async (teamId: string, memberAgentId: string, priority: TaskPriorityLevel) => {
    setBusyKey(`prio:${teamId}:${memberAgentId}`);
    try {
      await store.request({
        type: "team.tokenBudget.update",
        teamId,
        budget: {},
        memberPriorities: { [memberAgentId]: priority },
      });
      await loadMonitor();
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Failed to update task priority");
    } finally {
      setBusyKey(null);
    }
  };

  const handleTeamPolicyChange = async (
    teamId: string,
    patch: Partial<TeamTokenBudgetConfig>,
  ) => {
    setBusyKey(`team-cfg:${teamId}`);
    try {
      await store.request({
        type: "team.tokenBudget.update",
        teamId,
        budget: patch,
      });
      await loadMonitor();
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Failed to update team token budget");
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleAgentOpt = async (
    singleAgentId: string,
    patch: Partial<TokenOptimizationConfig>,
  ) => {
    setBusyKey(`ag-opt:${singleAgentId}`);
    try {
      await store.request({
        type: "agent.tokenPolicy.update",
        agentId: singleAgentId,
        policy: { optimization: patch as TokenOptimizationConfig },
        attachRecommendedMcps: true,
      });
      await loadMonitor();
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Failed to update agent token optimizer");
    } finally {
      setBusyKey(null);
    }
  };

  const quotas = useMemo(() => {
    const withUsage = store.accounts.filter((a) => a.usage && typeof a.usage.usedPct === "number");
    if (withUsage.length > 0) {
      return withUsage.slice(0, 3).map((a) => ({ label: a.label, provider: a.provider, pct: Math.round(a.usage!.usedPct) }));
    }
    return store.accounts.slice(0, 2).map((a, idx) => ({
      label: a.label,
      provider: a.provider,
      pct: a.status === "limited" ? 100 : idx === 0 ? 12 : 4,
    }));
  }, [store.accounts]);

  const activeProviders = useMemo(() => {
    if (!report) return [];
    const set = new Set<string>();
    for (const d of report.daily) {
      for (const k of Object.keys(d.byProvider)) set.add(k);
    }
    return [...set];
  }, [report]);

  const maxDailyVal = useMemo(() => {
    if (!report || report.daily.length === 0) return 1;
    const vals = report.daily.map((d) => (metric === "cost" ? d.totalCostUsd : d.totalTokens));
    return Math.max(metric === "cost" ? 0.01 : 100, ...vals);
  }, [report, metric]);

  const rows = report ? report.breakdown[breakdownTab] : [];
  const hoveredDay = hoverIndex !== null && report ? report.daily[hoverIndex] : null;

  const filteredModels = useMemo(() => {
    if (!monitor) return [];
    if (scopeFilter === "single") return monitor.models.filter((m) => m.singleAgentCount > 0 || m.activeRuns > 0);
    if (scopeFilter === "team") return monitor.models.filter((m) => m.teamAgentCount > 0 || m.sharedSingleModelTeams.length > 0);
    return monitor.models;
  }, [monitor, scopeFilter]);

  return (
    <div className="h-full overflow-y-auto bg-transparent">
      <div className="max-w-6xl mx-auto px-6 py-6 space-y-6">
        <SectionHeader
          icon="usage"
          title="Usage & Real-Time Token Monitor"
          subtitle="Live LLM token tracking for ANY model, MCP context compression savings (Headroom, mcp-compressor, sqz, Serena, Agent-MCP), and priority-weighted shared team pools."
          actions={
            <>
              {(loadingMonitor || loadingReport) && <Loader2 size={14} className="animate-spin text-ink-400" />}
              <div className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-xs text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>LIVE MONITOR</span>
              </div>
              {quotas.map((q) => (
                <div key={`${q.provider}-${q.label}`} className="h-8 px-2.5 rounded-full bevel-pill flex items-center gap-1.5 text-xs text-ink-200" title={`${q.label} quota`}>
                  <span
                    className="h-3.5 w-3.5 rounded-full border-2 flex items-center justify-center"
                    style={{ borderColor: providerColor(q.provider) }}
                  />
                  <span>{q.pct}%</span>
                </div>
              ))}
              {viewMode === "live" ? (
                <Select value={String(windowHours)} onChange={(e) => setWindowHours(Number(e.target.value))} className="h-8 text-xs">
                  <option value="1">Last 1 hour</option>
                  <option value="24">Last 24 hours</option>
                  <option value="168">Last 7 days</option>
                  <option value="0">All time</option>
                </Select>
              ) : (
                <>
                  <Select value={agentId} onChange={(e) => setAgentId(e.target.value)} className="h-8 text-xs">
                    <option value="">All agents</option>
                    {store.agents.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </Select>
                  <Select value={metric} onChange={(e) => setMetric(e.target.value as "cost" | "tokens")} className="h-8 text-xs">
                    <option value="cost">Cost</option>
                    <option value="tokens">Tokens</option>
                  </Select>
                  <Select value={String(days)} onChange={(e) => setDays(Number(e.target.value))} className="h-8 text-xs">
                    <option value="7">7 days</option>
                    <option value="30">30 days</option>
                    <option value="90">90 days</option>
                    <option value="0">All time</option>
                  </Select>
                </>
              )}
              <button
                onClick={() => void (viewMode === "live" ? loadMonitor() : loadReport())}
                disabled={loadingMonitor || loadingReport}
                aria-label="Refresh usage"
                className="h-8 w-8 rounded-xl bevel-btn flex items-center justify-center text-ink-300"
              >
                <RefreshCw size={13} className={(loadingMonitor || loadingReport) ? "animate-spin" : ""} />
              </button>
            </>
          }
        />

        {/* Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line-subtle)] pb-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setViewMode("live")}
              className={cx(
                "inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-medium transition-all",
                viewMode === "live"
                  ? "bevel-card text-ink-100 ring-1 ring-[var(--color-accent)]/40"
                  : "text-ink-400 hover:text-ink-100 hover:bg-[var(--chip-bg)]",
              )}
            >
              <Activity size={14} className="text-emerald-400" />
              <span>Real-Time LLM Token Monitor</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("analytics")}
              className={cx(
                "inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-medium transition-all",
                viewMode === "analytics"
                  ? "bevel-card text-ink-100 ring-1 ring-[var(--color-accent)]/40"
                  : "text-ink-400 hover:text-ink-100 hover:bg-[var(--chip-bg)]",
              )}
            >
              <SubSectionIcon name="insights" size="xs" active={viewMode === "analytics"} />
              <span>Historical Analytics &amp; Heatmap</span>
            </button>
          </div>
          {viewMode === "live" && (
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: "all", label: "All Scopes" },
                  { id: "single", label: "Single Agents" },
                  { id: "team", label: "Team Agents" },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setScopeFilter(pill.id)}
                  className={cx(
                    "px-2.5 py-1 rounded-full text-xs font-medium border transition-colors",
                    scopeFilter === pill.id
                      ? "bg-[var(--color-accent)]/20 border-[var(--color-accent)] text-ink-100"
                      : "bg-[var(--chip-bg)] border-[var(--line-subtle)] text-ink-400 hover:text-ink-100",
                  )}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* MODE 1: REAL-TIME LIVE TOKEN MONITOR FOR ANY LLM MODEL (SINGLE + TEAM) */}
        {viewMode === "live" && (
          !monitor ? (
            <div className="py-20 text-center text-xs text-ink-400">
              <Loader2 size={20} className="animate-spin mx-auto mb-2" />
              Initializing real-time token telemetry…
            </div>
          ) : (
            <div className="space-y-6">
              {/* Top KPI Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <Card className="px-4 py-3">
                  <div className="text-[11px] text-ink-400 flex items-center gap-1.5">
                    <Activity size={12} className="text-emerald-400" />
                    <span>Active Runs Now</span>
                  </div>
                  <div className="text-xl font-bold text-ink-100 mt-1 font-mono">{monitor.summary.activeRuns}</div>
                  <div className="text-[10.5px] text-ink-400 mt-0.5">
                    {monitor.summary.singleAgentsActive} single · {monitor.summary.teamAgentsActive} team
                  </div>
                </Card>
                <Card className="px-4 py-3">
                  <div className="text-[11px] text-ink-400 flex items-center gap-1.5">
                    <Gauge size={12} className="text-sky-400" />
                    <span>Live Burn Rate</span>
                  </div>
                  <div className="text-xl font-bold text-ink-100 mt-1 font-mono">
                    {formatTokens(monitor.summary.liveTokensPerMin)}<span className="text-xs text-ink-400">/m</span>
                  </div>
                  <div className="text-[10.5px] text-ink-400 mt-0.5">10-min rolling window</div>
                </Card>
                <Card className="px-4 py-3">
                  <div className="text-[11px] text-ink-400 flex items-center gap-1.5">
                    <Cpu size={12} className="text-violet-400" />
                    <span>Models Monitored</span>
                  </div>
                  <div className="text-xl font-bold text-ink-100 mt-1 font-mono">{monitor.models.length}</div>
                  <div className="text-[10.5px] text-ink-400 mt-0.5">
                    {monitor.summary.distinctModelsUsed} active in window
                  </div>
                </Card>
                <Card className="px-4 py-3">
                  <div className="text-[11px] text-ink-400 flex items-center gap-1.5">
                    <Zap size={12} className="text-amber-400" />
                    <span>Window Tokens</span>
                  </div>
                  <div className="text-xl font-bold text-ink-100 mt-1 font-mono">
                    {formatTokens(monitor.summary.windowTotalTokens)}
                  </div>
                  <div className="text-[10.5px] text-ink-400 mt-0.5">
                    Est. {formatCost(monitor.summary.windowCostUsd) || "$0.00"}
                  </div>
                </Card>
                <Card className="px-4 py-3 border-emerald-500/25">
                  <div className="text-[11px] text-emerald-300 flex items-center gap-1.5">
                    <Sparkles size={12} />
                    <span>MCP Tokens Saved</span>
                  </div>
                  <div className="text-xl font-bold text-emerald-300 mt-1 font-mono">
                    {formatTokens(monitor.summary.windowSavedTokens)}
                  </div>
                  <div className="text-[10.5px] text-emerald-400/80 mt-0.5">
                    ~{monitor.summary.compressionSavingsPct}% bloat reduction
                  </div>
                </Card>
                <Card className="px-4 py-3">
                  <div className="text-[11px] text-ink-400 flex items-center gap-1.5">
                    <Users size={12} className="text-cyan-400" />
                    <span>Shared-Model Teams</span>
                  </div>
                  <div className="text-xl font-bold text-ink-100 mt-1 font-mono">
                    {monitor.summary.sharedSingleModelTeams}/{monitor.teams.length}
                  </div>
                  <div className="text-[10.5px] text-ink-400 mt-0.5">Priority pool managed</div>
                </Card>
              </div>

              {store.openjev && (
                <Card className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 border-sky-500/25">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Sparkles size={14} className="text-sky-400" />
                    <span className="text-xs font-semibold text-ink-100">OpenJev / Codiv System One Harness</span>
                    <Badge tone={store.openjev.unlimitedMode ? "green" : "blue"}>
                      {store.openjev.unlimitedMode ? "Unlimited Self-Hosted" : "Codiv Free (5M/day · 50M/mo)"}
                    </Badge>
                    <Badge tone="neutral">{store.openjev.model}</Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-300 font-mono">
                    <span>Calls: {monitor.summary.openjevCalls ?? store.openjev.allowance.callsCount}</span>
                    <span>Cache Hits: {monitor.summary.openjevCacheHits ?? store.openjev.allowance.cacheHits}</span>
                    <span className="text-emerald-300 font-semibold">
                      Frontier Saved: {formatTokens(monitor.summary.openjevFrontierTokensSaved ?? store.openjev.allowance.estimatedFrontierTokensSaved)}
                    </span>
                  </div>
                </Card>
              )}

              {/* Active Streaming Sessions Right Now */}
              <Card className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Activity size={15} className="text-emerald-400" />
                    <div>
                      <div className="text-sm font-semibold text-ink-100">Active In-Flight LLM Streams</div>
                      <div className="text-[11px] text-ink-400">
                        Streams token deltas live mid-turn as single or team agents run on any provider/model.
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-ink-400">Updated {new Date(monitor.timestamp).toLocaleTimeString()}</span>
                </div>
                {monitor.liveSessions.length === 0 ? (
                  <div className="px-3 py-4 rounded-xl bg-[var(--chip-bg)]/40 border border-[var(--line-subtle)] text-xs text-ink-400 text-center">
                    No active LLM calls right now — start a chat, task, or Team Quality Loop to watch tokens stream live per model and priority quota.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {monitor.liveSessions.map((s) => (
                      <div key={s.runId} className="p-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <Avatar value={s.avatar} size={28} color={s.color} interactive={false} />
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-ink-100 truncate">{s.agentName}</div>
                              <div className="text-[11px] text-ink-400 truncate">
                                {s.scope === "team" ? `Team: ${s.teamName}` : "Single Standalone Agent"} · {s.taskTitle}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Badge tone={PRIORITY_BADGE_TONE[s.taskPriority]}>{s.taskPriority}</Badge>
                            <Badge tone="green">{s.tokensPerSec} tok/s</Badge>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-ink-300">
                          <span className="px-2 py-0.5 rounded-md bg-[var(--chip-bg)] border border-[var(--line-subtle)]">
                            {s.provider}/{s.model}
                          </span>
                          <span>
                            in {formatTokens(s.inputTokens)} · out {formatTokens(s.outputTokens)} · saved {formatTokens(s.estimatedSavedTokens)}
                          </span>
                        </div>
                        {s.allocatedCapTokens && (
                          <div className="space-y-1">
                            <div className="flex justify-between text-[10.5px] text-ink-400">
                              <span>Priority Quota Utilization</span>
                              <span className="font-mono">{s.utilizationPct ?? 0}% of {formatTokens(s.allocatedCapTokens)}</span>
                            </div>
                            <div className="h-1.5 rounded-full bg-[var(--chip-bg)] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-emerald-400 transition-all"
                                style={{ width: `${Math.min(100, s.utilizationPct ?? 0)}%` }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              {/* ALL LLM Models Live Usage Matrix */}
              <Card className="overflow-hidden">
                <div className="px-4 py-3 border-b border-[var(--line-subtle)] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Cpu size={15} className="text-violet-400" />
                    <div>
                      <div className="text-sm font-semibold text-ink-100">All LLM Models Live Usage</div>
                      <div className="text-[11px] text-ink-400">
                        Unified telemetry across hosted APIs, local runtimes, CLI agents, and ACP models for Single Agents and Teams.
                      </div>
                    </div>
                  </div>
                  <Badge tone="blue">{filteredModels.length} models</Badge>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--line-subtle)] text-ink-400">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Provider / LLM Model</th>
                        <th className="px-3 py-2.5 font-medium">Scope &amp; Shared Teams</th>
                        <th className="px-3 py-2.5 font-medium text-right">Live</th>
                        <th className="px-3 py-2.5 font-medium text-right">Input</th>
                        <th className="px-3 py-2.5 font-medium text-right">Output</th>
                        <th className="px-3 py-2.5 font-medium text-right">Cache Hit</th>
                        <th className="px-3 py-2.5 font-medium text-right">MCP Saved</th>
                        <th className="px-3 py-2.5 font-medium text-right">Rate</th>
                        <th className="px-4 py-2.5 font-medium text-right">Total / Cost</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {filteredModels.map((m) => (
                        <tr key={m.key} className="hover:bg-[var(--chip-hover)] transition-colors">
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2">
                              <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: providerColor(m.provider) }} />
                              <div>
                                <div className="font-semibold text-ink-100 font-mono">{m.model}</div>
                                <div className="text-[10.5px] text-ink-400">{m.providerName}</div>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap items-center gap-1">
                              {m.singleAgentCount > 0 && <Badge tone="blue">{m.singleAgentCount} single</Badge>}
                              {m.teamAgentCount > 0 && <Badge tone="purple">{m.teamAgentCount} team</Badge>}
                              {m.sharedSingleModelTeams.map((st) => (
                                <Badge key={st.teamId} tone="green">Shared: {st.teamName}</Badge>
                              ))}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono">
                            {m.activeRuns > 0 ? (
                              <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                {m.activeRuns}
                              </span>
                            ) : (
                              <span className="text-ink-500">0</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-300">{formatTokens(m.inputTokens)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-300">{formatTokens(m.outputTokens)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-400">{m.cacheHitPct}%</td>
                          <td className="px-3 py-2.5 text-right font-mono text-emerald-300">{formatTokens(m.estimatedSavedTokens)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-ink-300">{formatTokens(m.tokensPerMin)}/m</td>
                          <td className="px-4 py-2.5 text-right font-mono">
                            <div className="text-ink-100 font-semibold">{formatTokens(m.totalTokens)}</div>
                            <div className="text-[10.5px] text-ink-400">{formatCost(m.costUsd) || "$0.00"}</div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* Teams Shared-Model Pool & Priority Distribution */}
              {scopeFilter !== "single" && (
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Users size={15} className="text-cyan-400" />
                      <div>
                        <h2 className="text-sm font-semibold text-ink-100">
                          Team Shared-Model Observation &amp; Priority Token Distribution
                        </h2>
                        <p className="text-[11px] text-ink-400">
                          Observe shared-model team consumption and dynamically distribute tokens toward higher-priority member tasks (`critical &gt; high &gt; normal &gt; low`).
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4">
                    {monitor.teams.map((tm) => {
                      const obs = tm.observation;
                      return (
                        <Card key={tm.teamId} className="p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="text-lg">{tm.icon}</span>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-semibold text-ink-100">{tm.teamName}</span>
                                  {obs.singleModelActive ? (
                                    <Badge tone="green">
                                      Single-Model Pool · {formatProviderModel(obs.sharedProvider, obs.sharedModel)}
                                    </Badge>
                                  ) : (
                                    <Badge tone="purple">{obs.distinctModelCount} Distinct Models</Badge>
                                  )}
                                  <Badge tone="blue">{obs.allocations.length} members</Badge>
                                </div>
                                <div className="text-[11px] text-ink-400 mt-0.5">
                                  Consumed {formatTokens(obs.consumedTotal)} / {formatTokens(obs.totalBudget)} ({obs.utilizationPct}%) · Reserved {formatTokens(obs.reserveTokens)} · Saved {formatTokens(obs.savedTotal)} · Burn {formatTokens(obs.burnRateTokensPerMin)}/m
                                </div>
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <Select
                                aria-label={`Overflow policy for ${tm.teamName}`}
                                value={tm.budget.overflowPolicy}
                                onChange={(e) =>
                                  void handleTeamPolicyChange(tm.teamId, {
                                    overflowPolicy: e.target.value as TeamTokenBudgetConfig["overflowPolicy"],
                                  })
                                }
                                className="h-8 text-xs"
                              >
                                <option value="reallocate">Auto-Reallocate Surplus</option>
                                <option value="throttle-low-priority">Throttle Low Priority</option>
                                <option value="pause-on-cap">Pause On Cap</option>
                              </Select>
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={busyKey === `rebalance:${tm.teamId}`}
                                onClick={() => void handleRebalanceTeam(tm.teamId)}
                              >
                                Rebalance by Priority
                              </Button>
                              <Button
                                size="sm"
                                variant="primary"
                                disabled={busyKey === `team:${tm.teamId}:multi-agent-swarm`}
                                onClick={() => void handleEquipPreset("team", tm.teamId, "multi-agent-swarm")}
                              >
                                Equip Headroom + Agent-MCP
                              </Button>
                            </div>
                          </div>

                          <div className="h-2 rounded-full bg-[var(--chip-bg)] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-violet-500 transition-all"
                              style={{ width: `${Math.min(100, obs.utilizationPct)}%` }}
                            />
                          </div>

                          {obs.allocationLog[0] && (
                            <div className="text-[11px] text-ink-300 px-2.5 py-1.5 rounded-xl bg-[var(--chip-bg)]/50 border border-[var(--line-subtle)] font-mono">
                              {obs.allocationLog[0].summary}
                            </div>
                          )}

                          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                            {obs.allocations.map((alloc) => (
                              <div
                                key={alloc.agentId}
                                className="p-2.5 rounded-xl border border-[var(--line-subtle)] bg-[var(--chip-bg)]/35 space-y-1.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <Avatar value={alloc.avatar} size={22} color={alloc.color} interactive={false} />
                                    <div className="min-w-0">
                                      <div className="text-xs font-semibold text-ink-100 truncate">{alloc.agentName}</div>
                                      <div className="text-[10px] text-ink-400 truncate font-mono">
                                        {alloc.provider}/{alloc.model.split("/").pop()}
                                      </div>
                                    </div>
                                  </div>
                                  <Select
                                    aria-label={`Priority for ${alloc.agentName}`}
                                    value={alloc.taskPriority}
                                    onChange={(e) =>
                                      void handleMemberPriorityChange(tm.teamId, alloc.agentId, e.target.value as TaskPriorityLevel)
                                    }
                                    className="h-7 text-[11px] w-24"
                                  >
                                    <option value="critical">Critical</option>
                                    <option value="high">High</option>
                                    <option value="normal">Normal</option>
                                    <option value="low">Low</option>
                                  </Select>
                                </div>
                                <div className="flex items-center justify-between text-[10.5px] font-mono text-ink-300">
                                  <span>
                                    {formatTokens(alloc.consumedTokens)} / {formatTokens(alloc.allocatedTokens)}
                                  </span>
                                  <span
                                    className={cx(
                                      alloc.reallocatedBonus > 0
                                        ? "text-emerald-300"
                                        : alloc.reallocatedBonus < 0
                                          ? "text-amber-300"
                                          : "text-ink-400",
                                    )}
                                  >
                                    {alloc.reallocatedBonus > 0
                                      ? `+${formatTokens(alloc.reallocatedBonus)}`
                                      : alloc.reallocatedBonus < 0
                                        ? `${formatTokens(alloc.reallocatedBonus)}`
                                        : `${alloc.utilizationPct}%`}
                                  </span>
                                </div>
                                <div className="h-1 rounded-full bg-[var(--chip-bg)] overflow-hidden">
                                  <div
                                    className={cx(
                                      "h-full rounded-full transition-all",
                                      alloc.status === "exhausted"
                                        ? "bg-rose-500"
                                        : alloc.status === "warning" || alloc.status === "throttled"
                                          ? "bg-amber-400"
                                          : "bg-emerald-400",
                                    )}
                                    style={{ width: `${Math.min(100, alloc.utilizationPct)}%` }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Single Agents Token Budget & MCP Compression Stack */}
              {scopeFilter !== "team" && (
                <section className="space-y-3">
                  <div className="flex items-center gap-2">
                    <ShieldCheck size={15} className="text-emerald-400" />
                    <div>
                      <h2 className="text-sm font-semibold text-ink-100">
                        Single Standalone Agents · MCP Schema &amp; Response Compression
                      </h2>
                      <p className="text-[11px] text-ink-400">
                        Prevent schema bloat &amp; raw output waste per standalone agent using mcp-compressor, Headroom, sqz, Serena (MIT AST lookup), and token-lens-mcp.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {monitor.singleAgents.map((sa) => (
                      <Card key={sa.agentId} className="p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar value={sa.avatar} size={34} color={sa.color} status={sa.status} interactive={false} />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-ink-100 truncate">{sa.name}</div>
                              <div className="text-[11px] text-ink-400 font-mono truncate">
                                {sa.provider}/{sa.model} · {sa.mcpCount} MCPs
                              </div>
                            </div>
                          </div>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busyKey === `agent:${sa.agentId}:single-agent-ide`}
                            onClick={() => void handleEquipPreset("agent", sa.agentId, "single-agent-ide")}
                          >
                            Equip Single-Agent Stack
                          </Button>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-xs">
                          <div className="px-2.5 py-1.5 rounded-xl bg-[var(--chip-bg)]/45 border border-[var(--line-subtle)]">
                            <div className="text-[10px] text-ink-400">Today / Limit</div>
                            <div className="font-mono font-semibold text-ink-100 mt-0.5">
                              {formatTokens(sa.todayTokens)} / {sa.dailyLimit > 0 ? formatTokens(sa.dailyLimit) : "∞"}
                            </div>
                          </div>
                          <div className="px-2.5 py-1.5 rounded-xl bg-[var(--chip-bg)]/45 border border-[var(--line-subtle)]">
                            <div className="text-[10px] text-ink-400">Schema Bloat</div>
                            <div className="font-mono font-semibold text-amber-300 mt-0.5">{formatTokens(sa.schemaBloatTokens)}</div>
                          </div>
                          <div className="px-2.5 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
                            <div className="text-[10px] text-emerald-300">Saved Tokens</div>
                            <div className="font-mono font-semibold text-emerald-300 mt-0.5">{formatTokens(sa.estimatedSavedTokens)}</div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <Select
                            aria-label={`Schema compression for ${sa.name}`}
                            value={sa.policy.optimization.schemaCompression}
                            onChange={(e) =>
                              void handleToggleAgentOpt(sa.agentId, {
                                schemaCompression: e.target.value as TokenOptimizationConfig["schemaCompression"],
                              })
                            }
                            className="h-7 text-[11px]"
                          >
                            <option value="off">mcp-compressor: Off</option>
                            <option value="low">mcp-compressor: Low</option>
                            <option value="medium">mcp-compressor: Medium</option>
                            <option value="max">mcp-compressor: Max</option>
                          </Select>
                          {(
                            [
                              { key: "outputCompression", label: "Headroom" },
                              { key: "deduplicateLogs", label: "sqz" },
                              { key: "astCodeLookup", label: "Serena AST" },
                              { key: "auditSchemaBloat", label: "token-lens" },
                            ] as const
                          ).map((flag) => {
                            const active = Boolean(sa.policy.optimization[flag.key]);
                            return (
                              <button
                                key={flag.key}
                                type="button"
                                onClick={() => void handleToggleAgentOpt(sa.agentId, { [flag.key]: !active })}
                                className={cx(
                                  "px-2 py-1 rounded-lg text-[11px] font-medium border transition-colors",
                                  active
                                    ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                                    : "bg-[var(--chip-bg)] border-[var(--line-subtle)] text-ink-400 hover:text-ink-200",
                                )}
                              >
                                {active ? "✓ " : ""}{flag.label}
                              </button>
                            );
                          })}
                        </div>
                      </Card>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )
        )}

        {/* MODE 2: HISTORICAL USAGE & ANALYTICS */}
        {viewMode === "analytics" && (
          !report ? (
            <div className="py-20 text-center text-xs text-ink-400">
              <Loader2 size={20} className="animate-spin mx-auto mb-2" />
              Loading usage report…
            </div>
          ) : (
            <>
              {/* Hero Summary + Stacked Bar Chart */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <Card className="lg:col-span-5 p-5 flex flex-col justify-between gap-5">
                  <div>
                    <div className="text-3xl font-bold tracking-tight text-ink-100">
                      {metric === "cost" ? (formatCost(report.totalCostUsd) || "$0.00") : formatTokens(report.totalTokens)}
                    </div>
                    <div className="text-xs text-ink-400 mt-1">
                      {report.sessionCount} sessions · API estimate · {metric === "cost" ? "USD" : "Total tokens"}
                    </div>
                  </div>

                  <div className="space-y-3 border-t border-ink-800 pt-4">
                    {report.providers.length > 0 ? (
                      report.providers.map((p) => (
                        <div key={p.provider} className="space-y-0.5">
                          <div className="flex items-center justify-between text-sm">
                            <div className="flex items-center gap-2 font-medium text-ink-100">
                              <span className="h-2 w-2 rounded-full" style={{ background: providerColor(p.provider) }} />
                              <span>{p.name}</span>
                            </div>
                            <span className="font-mono text-xs text-ink-100">
                              {metric === "cost" ? (formatCost(p.costUsd) || "$0.00") : formatTokens(p.tokens)}
                            </span>
                          </div>
                          <div className="text-[11px] text-ink-400 pl-4">
                            {p.sharePct.toFixed(1)}% of known {metric} · {formatTokens(p.tokens)} tokens
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="text-xs text-ink-400">No metered turns recorded in this window yet.</div>
                    )}
                  </div>
                </Card>

                <Card className="lg:col-span-7 p-5 flex flex-col justify-between">
                  <div className="flex items-center justify-between mb-3">
                    <div className="text-sm font-medium text-ink-100">
                      {metric === "cost" ? "Daily cost" : "Daily tokens"}
                    </div>
                    <div className="flex items-center gap-3">
                      {hoveredDay && (
                        <span className="text-[11px] text-ink-300 font-mono">
                          {hoveredDay.date}: {metric === "cost" ? (formatCost(hoveredDay.totalCostUsd) || "$0.00") : formatTokens(hoveredDay.totalTokens)}
                        </span>
                      )}
                      <button
                        onClick={() => setShowDailyTable((v) => !v)}
                        className="text-xs text-ink-400 hover:text-ink-100"
                      >
                        {showDailyTable ? "View chart" : "View daily data"}
                      </button>
                    </div>
                  </div>

                  {showDailyTable ? (
                    <div className="max-h-48 overflow-y-auto divide-y divide-ink-800/70 text-xs">
                      {[...report.daily].reverse().map((d) => (
                        <div key={d.date} className="py-2 flex items-center justify-between">
                          <span className="font-mono text-ink-300">{d.date}</span>
                          <span className="text-ink-400">{formatTokens(d.totalTokens)} tokens</span>
                          <span className="font-mono text-ink-100">{formatCost(d.totalCostUsd) || "$0.00"}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="relative h-44 flex items-end gap-1 pt-4 border-b border-ink-800">
                      {report.daily.map((day, idx) => {
                        const totalVal = metric === "cost" ? day.totalCostUsd : day.totalTokens;
                        const heightPct = totalVal > 0 ? Math.max(4, Math.min(100, (totalVal / maxDailyVal) * 100)) : 0;
                        const segments = activeProviders
                          .map((prov) => ({
                            prov,
                            val: metric === "cost" ? day.byProvider[prov]?.costUsd ?? 0 : day.byProvider[prov]?.tokens ?? 0,
                          }))
                          .filter((s) => s.val > 0);
                        return (
                          <div
                            key={day.date}
                            onMouseEnter={() => setHoverIndex(idx)}
                            onMouseLeave={() => setHoverIndex(null)}
                            className="flex-1 h-full flex flex-col justify-end group cursor-pointer"
                            title={`${day.date}: ${metric === "cost" ? (formatCost(day.totalCostUsd) || "$0.00") : `${formatTokens(day.totalTokens)} tokens`}`}
                          >
                            <div
                              className="w-full rounded-t-sm overflow-hidden flex flex-col-reverse transition-opacity group-hover:opacity-90"
                              style={{ height: `${heightPct}%` }}
                            >
                              {segments.map((seg) => (
                                <div
                                  key={seg.prov}
                                  style={{
                                    height: `${totalVal > 0 ? (seg.val / totalVal) * 100 : 0}%`,
                                    background: providerColor(seg.prov),
                                  }}
                                />
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {!showDailyTable && report.daily.length > 0 && (
                    <div className="flex items-center justify-between text-[10px] text-ink-500 mt-2 font-mono">
                      <span>{report.daily[0]?.date}</span>
                      <span>{report.daily[Math.floor(report.daily.length / 2)]?.date}</span>
                      <span>{report.daily[report.daily.length - 1]?.date}</span>
                    </div>
                  )}
                </Card>
              </div>

              {/* Totals KPI Grid */}
              <section className="space-y-2.5">
                <h2 className="text-xs font-medium text-ink-300 flex items-center gap-2">
                  <SubSectionIcon name="insights" size="xs" />
                  <span>Totals</span>
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                  <KpiCard label="Tokens without cache reads" value={formatTokens(report.totals.tokensWithoutCacheReads)} />
                  <KpiCard label="Processed tokens with cache reads" value={formatTokens(report.totals.processedWithCacheReads)} />
                  <KpiCard label="Cached input" value={formatTokens(report.totals.cachedInput)} />
                  <KpiCard label="Uncached input" value={formatTokens(report.totals.uncachedInput)} />
                  <KpiCard label="Cache creation" value={formatTokens(report.totals.cacheCreation)} />
                  <KpiCard label="Output" value={formatTokens(report.totals.output)} />
                  <KpiCard label="User messages" value={String(report.totals.userMessages)} />
                  <KpiCard label="Completed assistant messages" value={String(report.totals.assistantMessages)} />
                </div>
              </section>

              {/* Breakdown Table */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-medium text-ink-300 flex items-center gap-2">
                    <SubSectionIcon name="activity" size="xs" />
                    <span>Breakdown</span>
                  </h2>
                  <div className="inline-flex rounded-lg border border-ink-800 bg-ink-900 p-0.5 text-xs">
                    {(
                      [
                        { id: "model", icon: "model" as const },
                        { id: "agent", icon: "agent" as const },
                        { id: "day", icon: "day" as const },
                        { id: "skill", icon: "skills-mcp" as const },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        onClick={() => setBreakdownTab(tab.id)}
                        className={cx(
                          "px-2.5 h-7 rounded-md capitalize transition-colors inline-flex items-center gap-1.5",
                          breakdownTab === tab.id ? "bg-ink-800 text-ink-100 font-medium" : "text-ink-400 hover:text-ink-200",
                        )}
                      >
                        <SubSectionIcon name={tab.icon} size="xs" active={breakdownTab === tab.id} />
                        <span>{tab.id}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <Card className="overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-ink-800 text-ink-400">
                      <tr>
                        <th className="px-4 py-2.5 font-medium capitalize">{breakdownTab}</th>
                        <th className="px-4 py-2.5 font-medium text-right">Cost</th>
                        <th className="px-4 py-2.5 font-medium text-right">Share</th>
                        <th className="px-4 py-2.5 font-medium text-right">Tokens</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {rows.map((row) => {
                        const rowAgent = breakdownTab === "agent"
                          ? store.agents.find((a) => a.id === row.key || a.name === row.label)
                          : undefined;
                        return (
                          <tr key={row.key} className="hover:bg-[var(--chip-hover)] transition-colors">
                            <td className="px-4 py-2.5 font-medium text-ink-100">
                              <span className="inline-flex items-center gap-2">
                                {rowAgent && <Avatar value={rowAgent.avatar} size={20} color={rowAgent.color} />}
                                {row.label}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-ink-200">{formatCost(row.costUsd) || "$0.00"}</td>
                            <td className="px-4 py-2.5 text-right text-ink-400">{row.sharePct.toFixed(1)}%</td>
                            <td className="px-4 py-2.5 text-right font-mono text-ink-300">{formatTokens(row.tokens)}</td>
                          </tr>
                        );
                      })}
                      {rows.length === 0 && (
                        <tr>
                          <td colSpan={4} className="px-4 py-8 text-center text-ink-400">
                            No usage entries for this filter.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </Card>
              </section>
            </>
          )
        )}
      </div>
    </div>
  );
}

function KpiCard({ label, value }: { label: string; value: string }) {
  return (
    <Card className="px-4 py-3">
      <div className="text-[11px] text-ink-400 leading-snug">{label}</div>
      <div className="text-lg font-semibold text-ink-100 mt-1.5 font-mono">{value}</div>
    </Card>
  );
}
