import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Agent, AgentTask, Message, RunResult } from "@opencrew/contracts";
import {
  AgentRuntime,
  filterOnlineCatalog,
  importSkillsFromUrl,
  parseQualityVerdict,
  Store,
  TeamOrchestrator,
} from "../src/index.js";

test("parseQualityVerdict extracts PASS, NEEDS_FIX, SCORE, ISSUES, and FIXES", () => {
  const fail = parseQualityVerdict(
    [
      "VERDICT: NEEDS_FIX",
      "SCORE: 54/100",
      "ISSUES:",
      "- Missing regression test for edge case",
      "- SQL total does not tie out",
      "FIXES:",
      "- Add test case and rerun DuckDB check",
    ].join("\n"),
  );
  assert.equal(fail.verdict, "needs-fix");
  assert.equal(fail.score, 54);
  assert.equal(fail.issues.length, 2);
  assert.equal(fail.fixes.length, 1);

  const pass = parseQualityVerdict("VERDICT: PASS\nSCORE: 94\nISSUES: NONE\nFIXES: NONE\nAll checks passed cleanly.");
  assert.equal(pass.verdict, "pass");
  assert.equal(pass.score, 94);
  assert.equal(pass.issues.length, 0);

  const crashed = parseQualityVerdict("Error: binary missing", true);
  assert.equal(crashed.verdict, "needs-fix");
  assert.ok(crashed.score <= 35);
});

test("TeamOrchestrator provisions 4 prebuilt domain teams, AI principle SKILL.md files, MCP presets, and team workspace context", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-teams-seed-"));
  const prevDataDir = process.env.OPENCREW_DATA_DIR;
  process.env.OPENCREW_DATA_DIR = dir;
  try {
    const store = new Store(join(dir, "db.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "ws") });
    assert.ok(store.settings.pinnedNavItems.includes("teams"));
    assert.ok(!store.settings.pinnedNavItems.includes("composio"));

    const runtime = new AgentRuntime(store);
    const teams = new TeamOrchestrator(store, runtime);
    const provisioned = await teams.ensurePrebuiltTeams();

    assert.equal(provisioned.length, 4);
    assert.deepEqual(
      provisioned.map((t) => t.domain).sort(),
      ["accounting", "data-analysis", "graphic-design", "software-engineering"],
    );
    assert.equal(store.agents.length, 16);

    // Every AI principle & domain skill has a live SKILL.md file attachment
    const ctxSkill = store.skill("skill_ai_context");
    assert.ok(ctxSkill?.files?.length, "skill_ai_context has SKILL.md file");
    assert.ok(existsSync(ctxSkill!.files![0]!.path), "SKILL.md exists on disk");

    // Prebuilt MCP servers registered (GitHub, GitLab, DuckDB, DBHub, Beancount, Figma, Blender)
    for (const mcpId of ["mcp_github", "mcp_gitlab", "mcp_duckdb", "mcp_dbhub", "mcp_beancount", "mcp_figma_ctx", "mcp_blender"]) {
      assert.ok(store.mcpServer(mcpId), `MCP ${mcpId} registered`);
    }

    // Team workspaces include AI Engineering Principles & Role inside AGENTS.md & CLAUDE.md
    const archLead = store.agent("agent_se_arch_lead")!;
    const ws = runtime.workspaceFor(archLead);
    const agentsMd = readFileSync(join(ws, "AGENTS.md"), "utf8");
    const claudeMd = readFileSync(join(ws, "CLAUDE.md"), "utf8");
    assert.match(agentsMd, /Agent Teams & AI Engineering Principles/);
    assert.match(agentsMd, /Software Engineering Team/);
    assert.match(claudeMd, /Integrated Connectors: github, gitlab, linear/);
  } finally {
    if (prevDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = prevDataDir;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("TeamOrchestrator executes Context -> Orchestrate -> Create -> Trial & Error -> Validate -> Recheck -> Quality Gate recovery loop", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-teams-loop-"));
  const prevDataDir = process.env.OPENCREW_DATA_DIR;
  process.env.OPENCREW_DATA_DIR = dir;
  try {
    const store = new Store(join(dir, "db.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "ws") });

    class MockTeamRuntime extends AgentRuntime {
      builderTrials = 0;
      validatorRounds = 0;

      override async executeTurn(
        agent: Agent,
        task: AgentTask,
        reply: Message,
        workspace: string,
      ): Promise<RunResult> {
        if (task.prompt.includes("[TEAM_PHASE: ORCHESTRATE")) {
          return {
            text: "Plan: Implement double-entry ledger adjustment and tie out trial balance.",
            exitCode: 0,
            stoppedEarly: false,
          };
        }
        if (task.prompt.includes("[TEAM_PHASE: CREATE")) {
          this.builderTrials += 1;
          return {
            text: "Drafted initial journal entry v1 (missing credit adjustment).",
            exitCode: 0,
            stoppedEarly: false,
          };
        }
        if (task.prompt.includes("[TEAM_PHASE: TRIAL-ERROR")) {
          this.builderTrials += 1;
          assert.match(task.prompt, /Missing balancing accrual posting/);
          return {
            text: "Fixed journal entry v2 with balancing accrual posting and verified bean-check === 0.",
            exitCode: 0,
            stoppedEarly: false,
          };
        }
        if (task.prompt.includes("[TEAM_PHASE: VALIDATE")) {
          this.validatorRounds += 1;
          if (this.validatorRounds === 1) {
            return {
              text: "VERDICT: NEEDS_FIX\nSCORE: 52\nISSUES:\n- Missing balancing accrual posting\nFIXES:\n- Add balancing accrual credit line and recheck.",
              exitCode: 0,
              stoppedEarly: false,
            };
          }
          return {
            text: "VERDICT: PASS\nSCORE: 96\nISSUES: NONE\nFIXES: NONE\nBalanced strictly to zero.",
            exitCode: 0,
            stoppedEarly: false,
          };
        }
        if (task.prompt.includes("[TEAM_PHASE: QUALITY_GATE")) {
          return {
            text: "VERDICT: PASS\nSCORE: 98\nISSUES: NONE\nFIXES: NONE\nCFO close gate approved.",
            exitCode: 0,
            stoppedEarly: false,
          };
        }
        return { text: `Ack from ${agent.name} in ${workspace}`, exitCode: 0, stoppedEarly: false };
      }
    }

    const runtime = new MockTeamRuntime(store);
    const teams = new TeamOrchestrator(store, runtime);
    await teams.ensurePrebuiltTeams();

    const run = teams.startRun("team_accounting", "Close Q4 revenue accrual ledger", { maxRounds: 4 });
    // Wait for async loop completion
    for (let i = 0; i < 60; i += 1) {
      const latest = store.teamRun(run.id);
      if (latest && latest.status !== "running") break;
      await new Promise((r) => setTimeout(r, 30));
    }

    const finished = store.teamRun(run.id)!;
    assert.equal(finished.status, "passed");
    assert.equal(finished.currentRound, 2);
    assert.ok((finished.qualityScore ?? 0) >= 95);
    assert.equal(finished.lessonsLearned.length, 1);
    assert.ok(finished.entries.some((e) => e.phase === "orchestrate"));
    assert.ok(finished.entries.some((e) => e.phase === "create"));
    assert.ok(finished.entries.some((e) => e.phase === "trial-error"));
    assert.ok(finished.entries.some((e) => e.phase === "validate"));
    assert.ok(finished.entries.some((e) => e.phase === "quality-gate"));

    // Verify shared CONTEXT.md was written inside teammate workspace
    const leadWs = runtime.workspaceFor(store.agent("agent_acc_controller")!);
    assert.ok(existsSync(join(leadWs, ".team-runs", run.id, "CONTEXT.md")));

    // Verify no-progress circuit breaker halts early instead of spinning forever
    class StuckRuntime extends AgentRuntime {
      override async executeTurn(agent: Agent, task: AgentTask): Promise<RunResult> {
        if (task.prompt.includes("[TEAM_PHASE: VALIDATE")) {
          return {
            text: "VERDICT: NEEDS_FIX\nSCORE: 45\nISSUES:\n- Identical unresolved defect\nFIXES:\n- Fix defect",
            exitCode: 0,
            stoppedEarly: false,
          };
        }
        return { text: `${agent.name} attempt`, exitCode: 0, stoppedEarly: false };
      }
    }
    const stuckRt = new StuckRuntime(store);
    const stuckTeams = new TeamOrchestrator(store, stuckRt);
    const stuckRun = stuckTeams.startRun("team_software_eng", "Attempt impossible fix", { maxRounds: 5 });
    for (let i = 0; i < 60; i += 1) {
      const latest = store.teamRun(stuckRun.id);
      if (latest && latest.status !== "running") break;
      await new Promise((r) => setTimeout(r, 30));
    }
    const halted = store.teamRun(stuckRun.id)!;
    assert.equal(halted.status, "needs-attention");
    assert.equal(halted.currentRound, 2, "Halted on Round 2 due to no-progress circuit breaker instead of burning all 5 rounds");

    // Custom team + add/remove existing agent + installResource
    const customAgent = await runtime.createAgent({ name: "Custom Scout", role: "Data Scout" });
    const customTeam = await teams.createTeam({
      name: "Growth Pod",
      domain: "custom",
      agentIds: [customAgent.id],
    });
    assert.equal(customTeam.members.length, 1);
    await teams.installResource({ teamId: customTeam.id, resourceId: "res_mcp_duckdb" });
    assert.equal(store.mcpServer("mcp_duckdb")?.enabled, true);
    assert.ok(store.agent(customAgent.id)?.mcpServers.includes("mcp_duckdb"));
  } finally {
    if (prevDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = prevDataDir;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("filterOnlineCatalog & live GitHub SKILL.md importer fetch real verified online skill files", async () => {
  const acctItems = filterOnlineCatalog("beancount", "accounting");
  assert.ok(acctItems.some((i) => i.sourceUrl.includes("beancount-io")));

  const dir = mkdtempSync(join(tmpdir(), "opencrew-online-skill-"));
  const prevDataDir = process.env.OPENCREW_DATA_DIR;
  process.env.OPENCREW_DATA_DIR = dir;
  try {
    const imported = await importSkillsFromUrl({
      url: "https://github.com/obra/superpowers/blob/main/skills/test-driven-development/SKILL.md",
      category: "engineering",
    });
    assert.equal(imported.skills.length, 1);
    const skill = imported.skills[0]!;
    assert.match(skill.name.toLowerCase(), /test-driven-development/);
    assert.ok(skill.files?.[0]?.path && existsSync(skill.files[0].path));
    assert.ok(skill.tags?.includes("online-import"));
  } finally {
    if (prevDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = prevDataDir;
    rmSync(dir, { recursive: true, force: true });
  }
});
