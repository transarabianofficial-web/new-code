import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { AgentRuntime, ANALYTICS_SKILL_ID, auditDashboardSpec, PREBUILT_TEAM_BLUEPRINTS, Store } from "@opencrew/core";

const valid = {
  metrics: [{ id: "conversion", name: "Conversion", source: "events", formula: "converted / visits", grain: "day", unit: "ratio", owner: "analyst", timezone: "UTC", kind: "ratio", denominator: "visits; null when zero" }],
  cards: [{ id: "trend", metricId: "conversion" }, { id: "by_region", metricId: "conversion" }],
  filters: [{ id: "dates", expectedCardIds: ["trend", "by_region"], connections: [{ cardId: "trend", field: "event_date" }, { cardId: "by_region", field: "event_date" }] }],
};

test("dashboard metadata audit checks metric declarations and filter wiring without claiming validation", () => {
  const good = auditDashboardSpec(valid);
  assert.deepEqual(good.findings, []);
  assert.match(good.limitations, /No data, SQL/);
  const broken = auditDashboardSpec({
    metrics: [{ id: "conversion", kind: "ratio" }],
    cards: [{ id: "trend", metricId: "missing" }, { id: "other" }],
    filters: [{ id: "dates", expectedCardIds: ["trend", "other"], connections: [{ cardId: "trend", field: "" }] }],
  });
  for (const code of ["METRIC_FIELD_MISSING", "RATIO_DENOMINATOR_MISSING", "TIMEZONE_UNSPECIFIED", "UNKNOWN_METRIC", "FILTER_FIELD_MISSING", "FILTER_NOT_CONNECTED"]) assert.ok(broken.findings.some(f => f.code === code), code);
  assert.ok(broken.findings.some(f => f.path === "filters[0].expectedCardIds[1]"));
});

test("dashboard audit rejects malformed or oversized inputs and detects unknown and duplicate IDs", () => {
  assert.throws(() => auditDashboardSpec({ metrics: [], cards: [], filters: [{ id: "x", expectedCardIds: "bad", connections: [] }] }), /array/);
  assert.throws(() => auditDashboardSpec({ metrics: Array(101).fill({ id: "x" }), cards: [], filters: [] }), /100/);
  assert.throws(() => auditDashboardSpec({ metrics: [{ id: "../x" }], cards: [], filters: [] }), /identifier/);
  const result = auditDashboardSpec({ metrics: [{ id: "x" }, { id: "x" }], cards: [{ id: "a" }, { id: "a" }], filters: [{ id: "f", expectedCardIds: ["missing"], connections: [{ cardId: "missing", field: "d" }] }] });
  for (const code of ["DUPLICATE_METRIC", "DUPLICATE_CARD", "UNKNOWN_CARD"]) assert.ok(result.findings.some(f => f.code === code));
});

test("analytics skill is migrated and available to new and data-team agents", async () => {
  const dir = mkdtempSync(join(tmpdir(), "analytics-skill-"));
  try {
    const db = join(dir, "db.json");
    writeFileSync(db, JSON.stringify({ agents: [{ id: "legacy", name: "Legacy", role: "Analyst", avatar: "avatar", color: "#000", provider: "openrouter", model: "default", instructions: "", workspacePath: join(dir, "ws/legacy"), instructionFile: "AGENTS.md", extraArgs: [], env: {}, skills: [], mcpServers: [], autoApprove: false, status: "idle", pinned: false, createdAt: "2026-01-01", updatedAt: "2026-01-01" }], meta: { catalogRevision: 29, teamsProvisioned: false } }));
    const store = new Store(db); await store.ready;
    assert.ok(store.agent("legacy")?.skills.includes(ANALYTICS_SKILL_ID));
    assert.ok(store.skill(ANALYTICS_SKILL_ID)); assert.ok(store.catalogRevision >= 30);
    store.updateSettings({ workspacesRoot: join(dir, "ws") });
    const agent = await new AgentRuntime(store).createAgent({ name: "Researcher", role: "Data Analyst" });
    assert.ok(agent.skills.includes(ANALYTICS_SKILL_ID));
    const team = PREBUILT_TEAM_BLUEPRINTS.find(t => t.id === "team_data_analysis")!;
    assert.ok(team.members.every(m => m.skills.includes(ANALYTICS_SKILL_ID)));
    assert.ok(team.resourceIds.includes("res_docs_metabase"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("local office MCP exposes dashboard audit and executes it", async () => {
  const root = resolve(process.cwd());
  const client = new Client({ name: "analytics-test", version: "1" });
  const transport = new StdioClientTransport({ command: process.execPath, args: ["--import", "tsx", join(root, "apps/server/src/office-mcp.ts")], cwd: root });
  try {
    await client.connect(transport);
    assert.ok((await client.listTools()).tools.some(t => t.name === "office_audit_dashboard_spec"));
    const result = await client.callTool({ name: "office_audit_dashboard_spec", arguments: valid });
    const data = JSON.parse((result.content as Array<{ text: string }>)[0]!.text);
    assert.deepEqual(data.findings, []); assert.match(data.limitations, /No data/);
  } finally { await client.close(); }
});
