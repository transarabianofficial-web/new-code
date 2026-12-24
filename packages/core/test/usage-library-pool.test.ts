import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AccountPool, AgentRuntime, buildUsageReport, listLibraryFiles, Store, workflowFromTemplate } from "@opencrew/core";
import { WORKFLOW_TEMPLATES } from "@opencrew/contracts";

test("usage report aggregates providers, daily stacked points, totals, and profile heatmap", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-usage-"));
  try {
    const store = new Store(join(dir, "db.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "ws") });
    const runtime = new AgentRuntime(store);
    const atlas = await runtime.createAgent({ name: "Atlas", provider: "gemini", model: "gemini-2.5-pro" });
    const conv = runtime.ensureDm(atlas.id);

    store.upsertMessage({
      id: "m_u1",
      conversationId: conv.id,
      role: "user",
      authorId: "me",
      authorName: "You",
      text: "Check usage",
      steps: [],
      attachments: [],
      queued: false,
      createdAt: new Date().toISOString(),
      reactions: {},
    });
    store.upsertMessage({
      id: "m_a1",
      conversationId: conv.id,
      role: "agent",
      authorId: atlas.id,
      authorName: atlas.name,
      text: "Done",
      steps: [],
      attachments: [],
      queued: false,
      createdAt: new Date().toISOString(),
      reactions: {},
      usage: { inputTokens: 1200, outputTokens: 300, cachedTokens: 400, costUsd: 0.42, durationMs: 500, model: "gemini-2.5-pro", provider: "gemini" },
    });

    const report = buildUsageReport(store, { days: 30 });
    assert.equal(report.sessionCount, 1);
    assert.equal(report.totals.userMessages, 1);
    assert.equal(report.totals.assistantMessages, 1);
    assert.equal(report.totals.cachedInput, 400);
    assert.equal(report.totals.uncachedInput, 800);
    assert.equal(report.totals.output, 300);
    assert.equal(Math.round(report.totalCostUsd * 100), 42);
    assert.equal(report.providers[0]?.provider, "gemini");
    assert.equal(report.breakdown.agent[0]?.label, "Atlas");
    assert.equal(report.profileStats.heatmap.length, 365);
    assert.equal(report.profileStats.mostActiveTeammates[0]?.name, "Atlas");

    const startedRun = runtime.createAgentMessage(atlas, conv.id, "run_provider_meter_test");
    assert.equal(startedRun.requestProvider, "gemini");
    assert.equal(startedRun.requestModel, "gemini-2.5-pro");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("library indexes agent workspace files into images, documents, spreadsheets, and code", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-lib-"));
  try {
    const store = new Store(join(dir, "db.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "ws") });
    const runtime = new AgentRuntime(store);
    const atlas = await runtime.createAgent({ name: "Atlas" });
    const ws = runtime.workspaceFor(atlas);
    mkdirSync(join(ws, "reports"), { recursive: true });
    writeFileSync(join(ws, "chart.png"), "png");
    writeFileSync(join(ws, "summary.pdf"), "pdf");
    writeFileSync(join(ws, "reports", "metrics.xlsx"), "xlsx");
    writeFileSync(join(ws, "index.ts"), "export const ok = true;");

    const all = await listLibraryFiles(store, runtime);
    assert.equal(all.counts.all, 4);
    assert.equal(all.counts.image, 1);
    assert.equal(all.counts.document, 1);
    assert.equal(all.counts.spreadsheet, 1);
    assert.equal(all.counts.code, 1);
    assert.equal(all.counts.unfoldered, 3);

    const onlySpreadsheets = await listLibraryFiles(store, runtime, { category: "spreadsheet" });
    assert.equal(onlySpreadsheets.files.length, 1);
    assert.equal(onlySpreadsheets.files[0]?.folder, "reports");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("account pool supports fill-first and spread strategies", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-pool-"));
  try {
    const store = new Store(join(dir, "db.json"));
    await store.ready;
    const pool = new AccountPool(store);

    store.upsertAccount({ id: "a1", provider: "claude", label: "First", kind: "api-key", priority: 10, status: "connected", usage: { usedPct: 85 }, createdAt: "2026-01-01T00:00:00Z" });
    store.upsertAccount({ id: "a2", provider: "claude", label: "Second", kind: "api-key", priority: 5, status: "connected", usage: { usedPct: 12 }, createdAt: "2026-01-02T00:00:00Z" });

    store.updateSettings({ accountPoolStrategy: "fill-first" });
    assert.equal(pool.select("claude")?.id, "a1");

    store.updateSettings({ accountPoolStrategy: "spread" });
    assert.equal(pool.select("claude")?.id, "a2");

    store.upsertAccount({ id: "groq-empty", provider: "groq", label: "Unconfigured Groq", kind: "api-key", priority: 10, status: "unknown", createdAt: "2026-01-01T00:00:00Z" });
    assert.equal(pool.select("groq"), undefined, "blank API-key accounts must not shadow configured provider keys");
    store.upsertAccount({ id: "groq-key", provider: "groq", label: "Groq key", kind: "api-key", apiKey: "gsk-test", priority: 0, status: "connected", createdAt: "2026-01-02T00:00:00Z" });
    assert.equal(pool.select("groq")?.id, "groq-key");

    store.upsertAccount({ id: "cf-no-id", provider: "cloudflare", label: "Cloudflare without ID", kind: "api-key", apiKey: "cf-test", priority: 10, status: "connected", createdAt: "2026-01-01T00:00:00Z" });
    assert.equal(pool.select("cloudflare"), undefined, "Cloudflare accounts require their account ID");
    store.upsertAccount({ id: "cf-ready", provider: "cloudflare", label: "Cloudflare ready", kind: "api-key", apiKey: "cf-test", accountId: "account-123", priority: 0, status: "connected", createdAt: "2026-01-02T00:00:00Z" });
    assert.equal(pool.select("cloudflare")?.id, "cf-ready");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("workflowFromTemplate builds linked executable graphs for the current starter catalog", () => {
  assert.ok(WORKFLOW_TEMPLATES.length >= 8);
  for (const template of WORKFLOW_TEMPLATES) {
    const workflow = workflowFromTemplate(template.id);
    assert.equal(workflow.name, template.name);
    assert.equal(workflow.enabled, !template.schedule);
    assert.ok(workflow.steps.length >= 2);
    assert.ok(workflow.steps.some((step) => step.kind === "agent"));
    assert.deepEqual(workflow.steps.map((step) => step.kind), template.steps.map((step) => step.kind));
    for (const [index, step] of workflow.steps.entries()) {
      assert.ok(step.id.length > 0);
      assert.equal(step.next, workflow.steps[index + 1]?.id ?? null);
      if (step.kind === "agent") assert.ok(step.prompt?.trim(), `${template.id} agent nodes need an executable prompt`);
      if (step.kind === "condition") assert.doesNotThrow(() => new RegExp(step.condition ?? "", "i"));
    }
  }
  assert.equal(WORKFLOW_TEMPLATES.some((template) => /morning brief|weekly report|price watch|post with a picture/i.test(template.name)), false);
});
