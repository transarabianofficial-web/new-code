import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { AgentRuntime, CurriculumUpdateChecker, curriculumCatalog, LEARNING_SKILL_ID, PREBUILT_TEAM_BLUEPRINTS, Store } from "@opencrew/core";

const sha = "a".repeat(40);
const response = () => new Response(JSON.stringify([{ sha, commit: { committer: { date: "2026-01-01T00:00:00Z" } } }]), { status: 200 });

test("update checks cache for a day, deduplicate, and retain but mark stale data on errors", async () => {
  let time = Date.parse("2026-12-01T00:00:00Z");
  let calls = 0; let fail = false;
  const fetcher: typeof fetch = async (url, options) => {
    calls++;
    assert.equal(url, "https://api.github.com/repos/freeCodeCamp/freeCodeCamp/commits?path=curriculum&per_page=1");
    assert.equal(options?.redirect, "error");
    return fail ? new Response("rate limited", { status: 403 }) : response();
  };
  const checker = new CurriculumUpdateChecker(fetcher, () => time);
  const [first, concurrent] = await Promise.all([checker.check(), checker.check()]);
  assert.equal(calls, 1);
  assert.equal(first.latest?.sha, sha);
  assert.deepEqual(first, concurrent);
  await checker.check(); assert.equal(calls, 1);
  time += 24 * 60 * 60 * 1000;
  fail = true;
  const stale = await checker.check();
  assert.equal(calls, 2); assert.equal(stale.stale, true); assert.equal(stale.latest?.sha, sha); assert.ok(stale.error);
  fail = false;
  assert.equal((await checker.check()).stale, false);
  fail = true;
  assert.equal((await checker.check(true)).stale, true);
  assert.equal(checker.status().stale, true);
  fail = false;
  assert.equal((await checker.check()).stale, false);
  assert.equal(calls, 5);
});

test("invalid and oversized responses never become trusted curriculum metadata", async () => {
  for (const body of [JSON.stringify([{ sha: "not-a-sha" }]), "x".repeat(128001)]) {
    const checker = new CurriculumUpdateChecker(async () => new Response(body), () => 0);
    const result = await checker.check();
    assert.equal(result.latest, null); assert.equal(result.stale, true); assert.ok(result.error);
  }
});

test("learning skill is provisioned for existing and new agents and software team", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-learning-"));
  try {
    const db = join(dir, "db.json");
    writeFileSync(db, JSON.stringify({ agents: [{
      id: "legacy", name: "Legacy", role: "Analyst", avatar: "avatar", color: "#000000", provider: "openrouter", model: "default", instructions: "", workspacePath: join(dir, "ws", "legacy"), instructionFile: "AGENTS.md", extraArgs: [], env: {}, skills: [], mcpServers: [], autoApprove: false, status: "idle", pinned: false, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z"
    }], meta: { catalogRevision: 27, teamsProvisioned: false } }));
    const initial = new Store(db); await initial.ready;
    assert.ok(initial.agent("legacy")?.skills.includes(LEARNING_SKILL_ID));
    assert.ok(initial.catalogRevision >= 28);
    const runtime = new AgentRuntime(initial);
    initial.updateSettings({ workspacesRoot: join(dir, "ws") });
    const agent = await runtime.createAgent({ name: "Developer", role: "Engineer" });
    assert.ok(agent.skills.includes(LEARNING_SKILL_ID));
    assert.ok(initial.skill(LEARNING_SKILL_ID));
    const team = PREBUILT_TEAM_BLUEPRINTS.find(t => t.id === "team_software_eng")!;
    assert.ok(team.resourceIds.includes("res_repo_freecodecamp"));
    assert.ok(team.members.every(m => m.skills.includes(LEARNING_SKILL_ID) && m.mcpServers.includes("mcp_code_ship")));
    assert.ok(curriculumCatalog().tracks.some(t => t.id === "backend"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("learning catalog is available through the code ship MCP", async () => {
  const root = resolve(process.cwd());
  const client = new Client({ name: "learning-test", version: "1" });
  const transport = new StdioClientTransport({ command: process.execPath, args: ["--import", "tsx", join(root, "apps/server/src/ship-review-mcp.ts")], cwd: root });
  try {
    await client.connect(transport);
    const names = (await client.listTools()).tools.map(t => t.name);
    assert.ok(names.includes("learning_curriculum_catalog"));
    assert.ok(names.includes("learning_curriculum_updates"));
    const res = await client.callTool({ name: "learning_curriculum_catalog", arguments: {} });
    const data = JSON.parse((res.content as Array<{ text: string }>)[0]!.text);
    assert.ok(data.tracks.some((track: { id: string }) => track.id === "frontend"));
  } finally { await client.close(); }
});
