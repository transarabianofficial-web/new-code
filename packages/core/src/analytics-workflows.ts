import type { Skill, TeamOnlineResource } from "@opencrew/contracts";

export const ANALYTICS_SKILL_ID = "skill_analytics_semantic_dashboard";
export const ANALYTICS_SKILL: Skill = {
  id: ANALYTICS_SKILL_ID, name: "Reusable Metrics and Dashboard Design",
  description: "Define reusable metrics, map dashboard filters to intended cards, and verify analytics against source data and permissions.",
  category: "research", topic: "data-analytics", tags: ["analytics", "data-analysis", "metrics", "dashboards", "business-intelligence"],
  targets: ["agents", "claude", "gemini"], builtin: true,
  instructions: [
    "# Reusable Metrics and Dashboard Design",
    "Clarify the business question, audience and access requirements. Inspect data sources, grain, join cardinality and freshness before analysis; do not assume database access.",
    "Define each reusable metric with its source, aggregation, dimensions, time zone, unit, denominator where applicable, exclusions and owner. Document null and zero-denominator behavior and reconcile results to source data.",
    "Build focused questions and visualizations; map each dashboard filter or parameter to every intended card and field, with explicit scope and defaults. Check date boundaries, time zones and empty results, and avoid misleading scales.",
    "Before sharing, check underlying data access and sharing permissions separately; test filters, representative users and charts, and state what was actually verified. If mcp_local_office is available, office_audit_dashboard_spec can check a supplied design for missing declarations and broken references; it does not query data or verify security.",
    "Never claim a Metabase instance, connection, working dashboard or verified result exists without evidence. Follow current product documentation and licensing where relevant.",
  ].join("\n"),
  createdAt: "2026-12-02T00:00:00.000Z", updatedAt: "2026-12-02T00:00:00.000Z",
};
export const ANALYTICS_RESOURCE: TeamOnlineResource = {
  id: "res_docs_metabase", title: "Metabase Analytics Documentation", kind: "skill-repo",
  sourceUrl: "https://github.com/metabase/metabase", license: "AGPL-3.0 / Metabase Commercial License (see repository)",
  description: "Reference for metrics, models, dashboard filters and permissions; OpenCrew does not bundle or connect Metabase.",
  category: "data", skillId: ANALYTICS_SKILL_ID, tags: ["metabase", "analytics", "dashboards", "metrics"],
};

type Finding = { code: string; path: string; message: string };
const ID = /^[A-Za-z0-9_-]{1,64}$/;
function object(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${path} must be an object`);
  return value as Record<string, unknown>;
}
function array(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value) || value.length > 100) throw new Error(`${path} must be an array of at most 100 items`);
  return value;
}
function identifier(value: unknown, path: string): string {
  if (typeof value !== "string" || !ID.test(value)) throw new Error(`${path} must be an identifier (letters, digits, underscore or hyphen; max 64)`);
  return value;
}
function text(value: unknown, path: string): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string" || value.length > 500) throw new Error(`${path} must be text of at most 500 characters`);
  return value.trim();
}

/** Checks only supplied declarations. It performs no queries, permission checks, or dashboard operations. */
export function auditDashboardSpec(input: unknown) {
  const spec = object(input, "spec");
  const metrics = array(spec.metrics, "metrics");
  const cards = array(spec.cards, "cards");
  const filters = array(spec.filters, "filters");
  const findings: Finding[] = [];
  const warn = (code: string, path: string, message: string) => findings.push({ code, path, message });
  const metricIds = new Set<string>();
  const cardIds = new Set<string>();
  const filterIds = new Set<string>();
  for (let i = 0; i < metrics.length; i++) {
    const path = `metrics[${i}]`; const m = object(metrics[i], path);
    const id = identifier(m.id, `${path}.id`);
    if (metricIds.has(id)) warn("DUPLICATE_METRIC", `${path}.id`, "Metric identifier is duplicated.");
    metricIds.add(id);
    for (const [field, message] of [["name", "Name"], ["source", "Data source"], ["formula", "Formula"], ["grain", "Grain"], ["unit", "Unit"], ["owner", "Owner"]] as const) {
      if (!text(m[field], `${path}.${field}`)) warn("METRIC_FIELD_MISSING", `${path}.${field}`, `${message} is not specified.`);
    }
    if (m.kind !== undefined && !["count", "sum", "ratio", "other"].includes(String(m.kind))) throw new Error(`${path}.kind is invalid`);
    if (m.kind === "ratio" && !text(m.denominator, `${path}.denominator`)) warn("RATIO_DENOMINATOR_MISSING", `${path}.denominator`, "Document the denominator and zero-denominator behavior.");
    else text(m.denominator, `${path}.denominator`);
    if (!text(m.timezone, `${path}.timezone`)) warn("TIMEZONE_UNSPECIFIED", `${path}.timezone`, "Specify a time zone if this metric depends on dates.");
  }
  for (let i = 0; i < cards.length; i++) {
    const path = `cards[${i}]`; const card = object(cards[i], path); const id = identifier(card.id, `${path}.id`);
    if (cardIds.has(id)) warn("DUPLICATE_CARD", `${path}.id`, "Card identifier is duplicated.");
    cardIds.add(id);
    if (card.metricId !== undefined && !metricIds.has(identifier(card.metricId, `${path}.metricId`))) warn("UNKNOWN_METRIC", `${path}.metricId`, "Card references an unknown metric.");
  }
  for (let i = 0; i < filters.length; i++) {
    const path = `filters[${i}]`; const filter = object(filters[i], path); const id = identifier(filter.id, `${path}.id`);
    if (filterIds.has(id)) warn("DUPLICATE_FILTER", `${path}.id`, "Filter identifier is duplicated.");
    filterIds.add(id);
    const expected = array(filter.expectedCardIds, `${path}.expectedCardIds`);
    const connections = array(filter.connections, `${path}.connections`);
    if (!expected.length) warn("FILTER_SCOPE_EMPTY", `${path}.expectedCardIds`, "Declare which cards the filter is intended to affect.");
    const linked = new Set<string>();
    for (let j = 0; j < connections.length; j++) {
      const cp = `${path}.connections[${j}]`; const connection = object(connections[j], cp);
      const cardId = identifier(connection.cardId, `${cp}.cardId`);
      if (linked.has(cardId)) warn("DUPLICATE_CONNECTION", `${cp}.cardId`, "Filter has multiple connections for this card; review the intended mappings.");
      linked.add(cardId);
      if (!cardIds.has(cardId)) warn("UNKNOWN_CARD", `${cp}.cardId`, "Connection references an unknown card.");
      if (!text(connection.field, `${cp}.field`)) warn("FILTER_FIELD_MISSING", `${cp}.field`, "Specify the card field or parameter to connect.");
    }
    for (let j = 0; j < expected.length; j++) {
      const cardId = identifier(expected[j], `${path}.expectedCardIds[${j}]`);
      if (!cardIds.has(cardId)) warn("UNKNOWN_CARD", `${path}.expectedCardIds[${j}]`, "Filter scope references an unknown card.");
      else if (!linked.has(cardId)) warn("FILTER_NOT_CONNECTED", `${path}.expectedCardIds[${j}]`, "An intended card has no declared connection for this filter.");
    }
  }
  return { findings, counts: { metrics: metrics.length, cards: cards.length, filters: filters.length }, limitations: "Checks supplied metadata only. No data, SQL, visualizations, filter behavior, permissions or Metabase connection were verified. No findings does not establish correctness or security." };
}
