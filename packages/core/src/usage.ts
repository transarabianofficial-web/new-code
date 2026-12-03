import type { ProviderId, UsageBreakdownRow, UsageDailyPoint, UsageProviderSummary, UsageReport } from "@opencrew/contracts";
import { PROVIDERS } from "@opencrew/contracts";
import type { Store } from "./store";

function providerDisplayName(provider: string): string {
  return PROVIDERS.find((p) => p.id === provider)?.name ?? provider;
}

function isoDateOnly(iso: string): string {
  return iso.slice(0, 10);
}

/**
 * Compute Usage analytics and Profile activity stats across messages, tasks, and agents.
 */
export function buildUsageReport(store: Store, options: { days?: number; agentId?: string } = {}): UsageReport {
  const days = options.days ?? 30;
  const nowMs = Date.now();
  const cutoffMs = days > 0 ? nowMs - days * 86_400_000 : 0;

  const agentById = new Map(store.agents.map((a) => [a.id, a]));
  const skillById = new Map(store.skills.map((s) => [s.id, s]));

  const filteredMessages = store.messages.filter((m) => {
    const ms = Date.parse(m.createdAt);
    if (cutoffMs && (!Number.isFinite(ms) || ms < cutoffMs)) return false;
    if (options.agentId) {
      if (m.role === "agent" && m.authorId !== options.agentId) return false;
      if (m.role === "user") {
        const conv = store.conversation(m.conversationId);
        if (conv && !conv.agentIds.includes(options.agentId)) return false;
      }
    }
    return true;
  });

  const providerMap = new Map<string, { costUsd: number; tokens: number }>();
  const dailyMap = new Map<string, UsageDailyPoint>();
  const modelMap = new Map<string, { label: string; costUsd: number; tokens: number }>();
  const agentMap = new Map<string, { label: string; costUsd: number; tokens: number }>();
  const skillMap = new Map<string, { label: string; costUsd: number; tokens: number }>();
  const sessionIds = new Set<string>();

  let cachedInput = 0;
  let uncachedInput = 0;
  const cacheCreation = 0;
  let output = 0;
  let userMessages = 0;
  let assistantMessages = 0;
  let totalCostUsd = 0;

  // Populate daily buckets for chart continuity when days <= 90.
  const spanDays = days > 0 && days <= 90 ? days : 30;
  for (let i = spanDays - 1; i >= 0; i -= 1) {
    const dayStr = new Date(nowMs - i * 86_400_000).toISOString().slice(0, 10);
    dailyMap.set(dayStr, { date: dayStr, totalCostUsd: 0, totalTokens: 0, byProvider: {} });
  }

  for (const msg of filteredMessages) {
    sessionIds.add(msg.conversationId);
    if (msg.role === "user") {
      userMessages += 1;
      continue;
    }
    if (msg.role !== "agent") continue;
    assistantMessages += 1;

    const usage = msg.usage;
    if (!usage) continue;

    const agent = agentById.get(msg.authorId);
    const provider = usage.provider || agent?.provider || "opencode";
    const model = usage.model || agent?.model || "default";
    const inTok = Math.max(0, usage.inputTokens ?? 0);
    const outTok = Math.max(0, usage.outputTokens ?? 0);
    const cachedTok = Math.max(0, usage.cachedTokens ?? 0);
    const uncachedTok = Math.max(0, inTok - cachedTok);
    const msgTokensWithoutCacheReads = uncachedTok + outTok;
    const cost = Math.max(0, usage.costUsd ?? 0);

    cachedInput += cachedTok;
    uncachedInput += uncachedTok;
    output += outTok;
    totalCostUsd += cost;

    const provAgg = providerMap.get(provider) ?? { costUsd: 0, tokens: 0 };
    provAgg.costUsd += cost;
    provAgg.tokens += msgTokensWithoutCacheReads + cachedTok;
    providerMap.set(provider, provAgg);

    const dayKey = isoDateOnly(msg.createdAt);
    const dayEntry = dailyMap.get(dayKey) ?? { date: dayKey, totalCostUsd: 0, totalTokens: 0, byProvider: {} };
    dayEntry.totalCostUsd += cost;
    dayEntry.totalTokens += msgTokensWithoutCacheReads + cachedTok;
    const pDay = dayEntry.byProvider[provider] ?? { costUsd: 0, tokens: 0 };
    pDay.costUsd += cost;
    pDay.tokens += msgTokensWithoutCacheReads + cachedTok;
    dayEntry.byProvider[provider] = pDay;
    dailyMap.set(dayKey, dayEntry);

    const modelKey = `${provider}:${model}`;
    const mAgg = modelMap.get(modelKey) ?? { label: model, costUsd: 0, tokens: 0 };
    mAgg.costUsd += cost;
    mAgg.tokens += msgTokensWithoutCacheReads + cachedTok;
    modelMap.set(modelKey, mAgg);

    const aAgg = agentMap.get(msg.authorId) ?? { label: agent?.name ?? msg.authorName, costUsd: 0, tokens: 0 };
    aAgg.costUsd += cost;
    aAgg.tokens += msgTokensWithoutCacheReads + cachedTok;
    agentMap.set(msg.authorId, aAgg);

    const agentSkills = agent?.skills ?? [];
    if (agentSkills.length > 0) {
      const share = 1 / agentSkills.length;
      for (const skillId of agentSkills) {
        const sAgg = skillMap.get(skillId) ?? { label: skillById.get(skillId)?.name ?? skillId, costUsd: 0, tokens: 0 };
        sAgg.costUsd += cost * share;
        sAgg.tokens += Math.round((msgTokensWithoutCacheReads + cachedTok) * share);
        skillMap.set(skillId, sAgg);
      }
    }
  }

  const totalTokens = uncachedInput + output + cachedInput;
  const tokensWithoutCacheReads = uncachedInput + output;

  const providers: UsageProviderSummary[] = [...providerMap.entries()]
    .map(([provider, v]) => ({
      provider: provider as ProviderId,
      name: providerDisplayName(provider),
      costUsd: v.costUsd,
      tokens: v.tokens,
      sharePct: totalCostUsd > 0 ? (v.costUsd / totalCostUsd) * 100 : totalTokens > 0 ? (v.tokens / totalTokens) * 100 : 0,
    }))
    .sort((a, b) => b.costUsd - a.costUsd || b.tokens - a.tokens);

  const daily = [...dailyMap.values()].sort((a, b) => a.date.localeCompare(b.date));

  const toRows = (entries: Array<[string, { label: string; costUsd: number; tokens: number }]>): UsageBreakdownRow[] =>
    entries
      .map(([key, v]) => ({
        key,
        label: v.label,
        costUsd: v.costUsd,
        tokens: v.tokens,
        sharePct: totalCostUsd > 0 ? (v.costUsd / totalCostUsd) * 100 : totalTokens > 0 ? (v.tokens / totalTokens) * 100 : 0,
      }))
      .sort((a, b) => b.costUsd - a.costUsd || b.tokens - a.tokens);

  const dayRows: UsageBreakdownRow[] = daily
    .filter((d) => d.totalTokens > 0 || d.totalCostUsd > 0)
    .reverse()
    .map((d) => ({
      key: d.date,
      label: d.date,
      costUsd: d.totalCostUsd,
      tokens: d.totalTokens,
      sharePct: totalCostUsd > 0 ? (d.totalCostUsd / totalCostUsd) * 100 : totalTokens > 0 ? (d.totalTokens / totalTokens) * 100 : 0,
    }));

  const profileStats = buildProfileStats(store, nowMs);

  return {
    days,
    totalCostUsd,
    totalTokens,
    sessionCount: sessionIds.size,
    providers,
    daily,
    totals: {
      tokensWithoutCacheReads,
      processedWithCacheReads: totalTokens,
      cachedInput,
      uncachedInput,
      cacheCreation,
      output,
      userMessages,
      assistantMessages,
    },
    breakdown: {
      model: toRows([...modelMap.entries()]),
      agent: toRows([...agentMap.entries()]),
      day: dayRows,
      skill: toRows([...skillMap.entries()]),
    },
    profileStats,
  };
}

function buildProfileStats(store: Store, nowMs: number): UsageReport["profileStats"] {
  const oneYearAgo = nowMs - 364 * 86_400_000;
  const dayAgg = new Map<string, { count: number; tokens: number }>();
  const providerTokens = new Map<string, number>();
  const modelTokens = new Map<string, number>();
  const agentTokens = new Map<string, number>();
  const weekdayCounts = new Map<number, number>();
  let tokensPastYear = 0;
  let messagesPastYear = 0;

  for (const msg of store.messages) {
    const ms = Date.parse(msg.createdAt);
    if (!Number.isFinite(ms) || ms < oneYearAgo) continue;
    const dayKey = msg.createdAt.slice(0, 10);
    const entry = dayAgg.get(dayKey) ?? { count: 0, tokens: 0 };
    entry.count += 1;
    messagesPastYear += 1;

    const weekday = new Date(ms).getDay();
    weekdayCounts.set(weekday, (weekdayCounts.get(weekday) ?? 0) + 1);

    if (msg.role === "agent" && msg.usage) {
      const tok = (msg.usage.inputTokens ?? 0) + (msg.usage.outputTokens ?? 0);
      entry.tokens += tok;
      tokensPastYear += tok;
      const agent = store.agent(msg.authorId);
      const prov = msg.usage.provider || agent?.provider || "opencode";
      const model = msg.usage.model || agent?.model || "default";
      providerTokens.set(prov, (providerTokens.get(prov) ?? 0) + tok);
      modelTokens.set(model, (modelTokens.get(model) ?? 0) + tok);
      agentTokens.set(msg.authorId, (agentTokens.get(msg.authorId) ?? 0) + tok);
    }
    dayAgg.set(dayKey, entry);
  }

  let peakDayTokens = 0;
  let peakDayDate: string | null = null;
  const maxDayTokens = Math.max(1, ...[...dayAgg.values()].map((d) => d.tokens || d.count * 1000));

  const heatmap: UsageReport["profileStats"]["heatmap"] = [];
  let activeDaysPastYear = 0;
  let longestStreakDays = 0;
  let longestStart = "";
  let longestEnd = "";
  let runLen = 0;
  let runStart = "";

  for (let i = 364; i >= 0; i -= 1) {
    const date = new Date(nowMs - i * 86_400_000).toISOString().slice(0, 10);
    const agg = dayAgg.get(date) ?? { count: 0, tokens: 0 };
    if (agg.tokens > peakDayTokens) {
      peakDayTokens = agg.tokens;
      peakDayDate = date;
    }
    const active = agg.count > 0;
    if (active) {
      activeDaysPastYear += 1;
      if (runLen === 0) runStart = date;
      runLen += 1;
      if (runLen > longestStreakDays) {
        longestStreakDays = runLen;
        longestStart = runStart;
        longestEnd = date;
      }
    } else {
      runLen = 0;
    }
    const score = agg.tokens || agg.count * 1000;
    const ratio = score / maxDayTokens;
    const level: 0 | 1 | 2 | 3 | 4 = !active ? 0 : ratio > 0.75 ? 4 : ratio > 0.45 ? 3 : ratio > 0.2 ? 2 : 1;
    heatmap.push({ date, count: agg.count, tokens: agg.tokens, level });
  }

  let currentStreakDays = 0;
  for (let i = heatmap.length - 1; i >= 0; i -= 1) {
    if (heatmap[i]!.count > 0) currentStreakDays += 1;
    else if (i < heatmap.length - 1) break;
  }

  const topProv = [...providerTokens.entries()].sort((a, b) => b[1] - a[1])[0];
  const topModel = [...modelTokens.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const weekdayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const topWeekday = [...weekdayCounts.entries()].sort((a, b) => b[1] - a[1])[0];

  const mostActiveTeammates = [...agentTokens.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([agentId, tokens]) => {
      const a = store.agent(agentId);
      return {
        agentId,
        name: a?.name ?? "Agent",
        avatar: a?.avatar ?? "🤖",
        color: a?.color ?? "#8b5cf6",
        tokens,
      };
    });

  return {
    tokensPastYear,
    peakDayTokens,
    peakDayDate,
    messagesPastYear,
    currentStreakDays,
    longestStreakDays,
    longestStreakRange: longestStreakDays > 0 ? `${longestStart} – ${longestEnd}` : null,
    activeDaysPastYear,
    heatmap,
    mostUsedProvider: topProv
      ? {
          provider: providerDisplayName(topProv[0]),
          sharePct: tokensPastYear > 0 ? (topProv[1] / tokensPastYear) * 100 : 100,
        }
      : null,
    topModel,
    busiestDay: topWeekday ? weekdayNames[topWeekday[0]] ?? null : null,
    mostActiveTeammates,
  };
}
