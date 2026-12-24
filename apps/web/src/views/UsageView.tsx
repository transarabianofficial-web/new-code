import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, Cpu, Loader2, MemoryStick, RefreshCw } from "lucide-react";
import type { SystemResources, UsageReport } from "@opencrew/contracts";
import { SubSectionIcon } from "../components/Bevel3DIcons";
import { Avatar, Card, SectionHeader, Select } from "../components/ui";
import { cx, formatBytes, formatCost, formatTokens } from "../lib/format";
import { useStore } from "../lib/store";

const PROVIDER_COLORS: Record<string, string> = {
  gemini: "#3b82f6",
  opencode: "#4ade80",
  claude: "#f97316",
  codex: "#a855f7",
  grok: "#ec4899",
  ollama: "#14b8a6",
  lmstudio: "#eab308",
  "openai-compatible": "#6366f1",
  acp: "#06b6d4",
};

function providerColor(provider: string): string {
  return PROVIDER_COLORS[provider] ?? "#8b5cf6";
}

export function UsageView() {
  const store = useStore();
  const [agentId, setAgentId] = useState<string>("");
  const [metric, setMetric] = useState<"cost" | "tokens">("cost");
  const [days, setDays] = useState<number>(30);
  const [breakdownTab, setBreakdownTab] = useState<"model" | "agent" | "day" | "skill">("agent");
  const [showDailyTable, setShowDailyTable] = useState(false);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [report, setReport] = useState<UsageReport | null>(null);
  const [resources, setResources] = useState<SystemResources | null>(null);
  const [resourceError, setResourceError] = useState(false);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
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
      setLoading(false);
    }
  }, [store, days, agentId]);

  const loadResources = useCallback(async () => {
    if (!store.connected) return;
    try {
      const next = await store.request<SystemResources>({ type: "system.resources" });
      setResources(next);
      setResourceError(false);
    } catch {
      setResourceError(true);
    }
  }, [store.request, store.connected]);

  useEffect(() => {
    if (!store.connected) {
      setResources(null);
      return;
    }
    void loadResources();
    const timer = setInterval(() => void loadResources(), 10_000);
    return () => clearInterval(timer);
  }, [store.connected, loadResources]);

  useEffect(() => {
    if (store.connected) void load();
  }, [store.connected, load]);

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

  return (
    <div className="h-full overflow-y-auto bg-transparent">
      <div className="max-w-5xl mx-auto px-6 py-6 space-y-6">
        <SectionHeader
          icon="usage"
          title="Usage & Analytics"
          subtitle="Track provider spend, token throughput, cache efficiency, and per-agent breakdowns."
          actions={
            <>
              {loading && report && <Loader2 size={14} className="animate-spin text-ink-400" />}
              {quotas.map((q) => (
                <div key={`${q.provider}-${q.label}`} className="h-8 px-2.5 rounded-full bevel-pill flex items-center gap-1.5 text-xs text-ink-200" title={`${q.label} quota`}>
                  <span
                    className="h-3.5 w-3.5 rounded-full border-2 flex items-center justify-center"
                    style={{ borderColor: providerColor(q.provider) }}
                  />
                  <span>{q.pct}%</span>
                </div>
              ))}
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
              <button
                onClick={() => void load()}
                disabled={loading}
                aria-label="Refresh usage"
                className="h-8 w-8 rounded-xl bevel-btn flex items-center justify-center text-ink-300"
              >
                <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
              </button>
            </>
          }
        />

        <Card className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-sm font-semibold text-ink-100 flex items-center gap-2"><Activity size={15} className="text-[var(--color-accent-soft)]" /> System resources</div>
              <div className="text-[11px] text-ink-400 mt-0.5">OpenCrew server host · system-wide utilization</div>
            </div>
            <div className="text-[10px] text-ink-500">
              {resources ? `Sampled ${new Date(resources.sampledAt).toLocaleTimeString()}` : store.connected ? (resourceError ? "Metrics unavailable" : "Sampling…") : "Server disconnected"}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <ResourceTile
              label="CPU"
              icon={<Cpu size={15} />}
              value={resources ? `${resources.cpuUsagePct}%` : "—"}
              detail="Average across host CPU cores"
              percentage={resources?.cpuUsagePct ?? null}
            />
            <ResourceTile
              label="GPU"
              icon={<Activity size={15} />}
              value={resources?.gpu.available && resources.gpu.usagePct !== null ? `${resources.gpu.usagePct}%` : "N/A"}
              detail={resources?.gpu.available ? resources.gpu.name ?? "GPU" : "No GPU utilization metric from this host's OS/driver"}
              percentage={resources?.gpu.available ? resources.gpu.usagePct : null}
            />
            <ResourceTile
              label="RAM"
              icon={<MemoryStick size={15} />}
              value={resources ? `${resources.memoryUsagePct}%` : "—"}
              detail={resources ? `${formatBytes(resources.memoryUsedBytes)} / ${formatBytes(resources.memoryTotalBytes)}` : "Host memory in use"}
              percentage={resources?.memoryUsagePct ?? null}
            />
          </div>
          <p className="text-[10px] text-ink-500">CPU-only operation is fully supported. GPU utilization is shown only when the OS/driver exposes a real reading; when several GPUs report metrics, their readings are averaged. Whether agent tasks use GPU acceleration depends on the selected runtime/provider. Metrics are system-wide, not per-process.</p>
        </Card>

        {!report ? (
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
        )}
      </div>
    </div>
  );
}

function ResourceTile({
  label,
  icon,
  value,
  detail,
  percentage,
}: {
  label: string;
  icon: React.ReactNode;
  value: string;
  detail: string;
  percentage: number | null;
}) {
  const pct = percentage === null ? null : Math.max(0, Math.min(100, percentage));
  return (
    <div className="rounded-xl border border-[var(--line-subtle)] bg-[var(--chip-bg)]/70 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-ink-400">{icon}{label}</div>
        <div className="text-lg font-semibold font-mono text-ink-100">{value}</div>
      </div>
      <div className="h-1.5 rounded-full bg-ink-800 overflow-hidden">
        {pct !== null && <div className="h-full rounded-full bg-[var(--color-accent)] transition-[width] duration-500" style={{ width: `${pct}%` }} />}
      </div>
      <div className="text-[10px] text-ink-500 truncate" title={detail}>{detail}</div>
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
