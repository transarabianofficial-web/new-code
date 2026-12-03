import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AccountPool, AgentRuntime, buildUsageReport, listLibraryFiles, Store, workflowFromTemplate } from "@opencrew/core";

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
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("workflowFromTemplate covers all OPEN1 templates", () => {
  for (const tpl of ["morning-brief", "answer-issues", "weekly-report", "price-watch", "post-with-picture", "blank", "review-and-ship"] as const) {
    const wf = workflowFromTemplate(tpl);
    assert.ok(wf.name.length > 0);
    assert.ok(wf.steps.length >= 1);
  }
});
