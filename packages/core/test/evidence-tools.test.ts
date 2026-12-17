import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { AgentRuntime, compareBenchmarkOutputs, EVIDENCE_MCP_ID, findSourceEvidence, Store } from "@opencrew/core";

test("evidence maps exact selected source passages with stable source hashes and positions", () => {
  const text = "Title\n" + "x".repeat(1500) + " needle appears here\nIgnored";
  const found = findSourceEvidence("needle", [{ id: "doc", text }]);
  assert.equal(found.length, 1);
  const hit = found[0]!;
  assert.equal(hit.line, 2); assert.ok(hit.quote.includes("needle"));
  assert.equal(text.split("\n")[1]!.slice(hit.column - 1, hit.column - 1 + hit.quote.length), hit.quote);
  assert.match(hit.sha256, /^[a-f0-9]{64}$/);
  assert.equal(findSourceEvidence("absent", [{ id: "doc", text }]).length, 0);
  assert.throws(() => findSourceEvidence("x", [{ id: "a", text: "x" }, { id: "a", text: "x" }]));
  assert.throws(() => findSourceEvidence("needle", [{ id: "a", text: "x".repeat(20_001) }]));
});

test("benchmark compares every case and does not count missing or forbidden outputs as success", () => {
  const cases = [{ id: "one", required: ["approved"], forbidden: ["deployed"] }, { id: "two", required: ["tests passed"] }];
  const result = compareBenchmarkOutputs(cases, [
    { system: "ours", answers: [{ caseId: "one", text: "Approved, not deployed" }, { caseId: "two", text: "Tests passed" }] },
    { system: "other", answers: [{ caseId: "one", text: "approved" }] },
  ]);
  assert.equal(result[0]?.passed, 1); assert.equal(result[1]?.passed, 1);
  assert.equal(result[1]?.results[1]?.submitted, false);
  assert.throws(() => compareBenchmarkOutputs([{ id: "x", required: [] }], [{ system: "s", answers: [] }]));
  assert.throws(() => compareBenchmarkOutputs(cases, [{ system: "s", answers: [{ caseId: "unknown", text: "x" }] }]));
  assert.throws(() => compareBenchmarkOutputs(cases, [{ system: "s", answers: [] }, { system: "s", answers: [] }]));
});

test("evidence MCP is provisioned to legacy and newly created agents", async () => {
  const dir = mkdtempSync(join(tmpdir(), "evidence-store-"));
  try {
    const file = join(dir, "db.json");
    writeFileSync(file, JSON.stringify({ meta: { catalogRevision: 30 }, agents: [{ id: "old", name: "Old", role: "Researcher", skills: [], mcpServers: [], instructions: "", workspacePath: "", instructionFile: "AGENTS.md", env: {}, extraArgs: [], provider: "openrouter", model: "default", autoApprove: false, status: "idle", pinned: false }] }));
    const store = new Store(file); await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "workspaces") });
    assert.ok(store.agent("old")?.mcpServers.includes(EVIDENCE_MCP_ID));
    assert.ok(store.mcpServer(EVIDENCE_MCP_ID)?.enabled);
    const fresh = await new AgentRuntime(store).createAgent({ name: "New", role: "Researcher" });
    assert.ok(fresh.mcpServers.includes(EVIDENCE_MCP_ID));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("evidence MCP exposes search and comparison tools and reports malformed input", async () => {
  const client = new Client({ name: "test", version: "1" });
  const transport = new StdioClientTransport({ command: process.execPath, args: ["--import", "tsx", resolve("apps/server/src/evidence-mcp.ts")], cwd: resolve(".") });
  try {
    await client.connect(transport);
    assert.deepEqual((await client.listTools()).tools.map((t) => t.name), ["evidence_find_sources", "evidence_compare_outputs"]);
    const result = await client.callTool({ name: "evidence_find_sources", arguments: { query: "needle", sources: [{ id: "a", text: "line\nneedle" }] } });
    assert.match((result.content as { text: string }[])[0]!.text, /needle/);
    const bad = await client.callTool({ name: "evidence_compare_outputs", arguments: { cases: [], submissions: [] } });
    assert.equal(bad.isError, true);
  } finally { await client.close(); }
});
