import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import {
  AgentRuntime,
  analyzeErrorsLineByLine,
  auditMemoryAndRules,
  evaluateShipApproval,
  generateSdlcArtifact,
  planParallelWorktrees,
  PLAYBOOK_PATTERNS,
  runVerifiedCodeReview,
  Store,
  workflowFromTemplate,
} from "@opencrew/core";

test("4-stage verified code review finds real line-by-line issues, filters false positives, and enforces REVIEW.md Nit cap", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-ship-review-"));
  try {
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(
      join(dir, "REVIEW.md"),
      [
        "# REVIEW.md",
        "## Cap the nits",
        "Report at most 1 nits per review.",
        "## Do not report",
        "- Generated helpers in `src/ignored.ts`",
      ].join("\n"),
    );
    writeFileSync(
      join(dir, "src", "leaky.ts"),
      [
        "import { resolve } from 'node:path';",
        "export function runUnsafe(userInput: string, x: number, baseDir: string, rel: string) {",
        "  if (x === NaN) return null;",
        "  try {",
        "    const out = resolve(baseDir, rel);",
        "    return eval(userInput) ?? out;",
        "  } catch {}",
        "}",
        "// TODO: refactor helper 1",
        "// TODO: refactor helper 2",
      ].join("\n"),
    );
    writeFileSync(
      join(dir, "src", "safe.ts"),
      [
        "import { resolve, sep } from 'node:path';",
        "export function safePath(baseDir: string, rel: string) {",
        "  const candidate = resolve(baseDir, rel);",
        "  if (!candidate.startsWith(baseDir + sep)) throw new Error('bad');",
        "  return candidate;",
        "}",
      ].join("\n"),
    );
    writeFileSync(
      join(dir, "src", "ignored.ts"),
      "export const bad = eval('1+1');\n",
    );

    const review = await runVerifiedCodeReview({
      rootDir: dir,
      level: "standard",
      files: ["src/leaky.ts", "src/safe.ts", "src/ignored.ts"],
    });

    assert.equal(review.filesReviewed.includes("src/ignored.ts"), false);
    assert.ok(review.counts.important >= 2, `Expected >=2 Important findings, got ${review.counts.important}`);
    assert.ok(review.findings.some((f) => f.file === "src/leaky.ts" && f.line === 3 && /NaN/i.test(f.title)));
    assert.ok(review.findings.some((f) => f.file === "src/leaky.ts" && f.line === 6 && /eval/i.test(f.title)));
    assert.ok(review.findings.some((f) => f.file === "src/leaky.ts" && f.line === 7 && /catch/i.test(f.title)));
    // Safe path guard in src/safe.ts should be filtered out by stage-2 adversarial verifier
    assert.equal(
      review.findings.some((f) => f.file === "src/safe.ts" && /traversal/i.test(f.title)),
      false,
    );
    // Max 1 Nit enforced by REVIEW.md
    assert.ok(review.counts.nit <= 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("analyzeErrorsLineByLine parses TypeScript and runtime traces with exact line+-4 windows and locked-test steps", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-err-analyze-"));
  try {
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(
      join(dir, "src", "calc.ts"),
      [
        "export function divide(a: number, b: number) {",
        "  if (b === 0) {",
        "    throw new Error('Zero divisor');",
        "  }",
        "  return a / b;",
        "}",
      ].join("\n"),
    );

    const report = await analyzeErrorsLineByLine({
      rootDir: dir,
      errorOutput: [
        "src/calc.ts(3,11): error TS2345: Argument of type 'string' is not assignable to parameter of type 'number'.",
        `Error: Zero divisor\n    at divide (${join(dir, "src", "calc.ts")}:2:3)`,
      ].join("\n"),
    });

    assert.equal(report.locations.length, 2);
    assert.equal(report.locations[0]?.file, "src/calc.ts");
    assert.equal(report.locations[0]?.line, 3);
    assert.ok(report.locations[0]?.contextLines.some((c) => c.lineNumber === 3 && c.isErrorLine));
    assert.ok(report.nextSteps.some((step) => /failing test/i.test(step)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("SDLC artifacts, PR Steward observe/enforce policy, and disjoint worktree planner work cleanly", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-sdlc-"));
  try {
    const intent = await generateSdlcArtifact({
      rootDir: dir,
      kind: "intent",
      title: "Harden Auth Session Refresh",
      summary: "Rotate refresh tokens with replay detection.",
      affectedPaths: ["src/auth.ts", "test/auth.test.ts"],
      constraints: ["Never touch .env or weaken existing tests"],
    });
    assert.equal(existsSync(intent.filePath), true);
    assert.match(readFileSync(intent.filePath, "utf8"), /Rotate refresh tokens/);

    const plan = await generateSdlcArtifact({
      rootDir: dir,
      kind: "plan",
      title: "Harden Auth Session Refresh",
      summary: "Implementation plan",
      affectedPaths: ["src/auth.ts"],
    });
    assert.equal(existsSync(plan.filePath), true);

    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(join(dir, "src", "bad.ts"), "export const v = (n: number) => n === NaN;\n");

    const policyObserve = await evaluateShipApproval({
      rootDir: dir,
      mode: "observe",
      reviewLevel: "quick",
    });
    assert.equal(policyObserve.mode, "observe");
    assert.equal(policyObserve.decision, "requires_human_signoff");
    assert.equal(policyObserve.scope, "local-only");
    assert.equal(policyObserve.remotePrUpdated, false);
    assert.match(policyObserve.stewardCommentMarkdown, /Local assessment only: no GitHub status\/check/);
    assert.doesNotMatch(policyObserve.changeReviewGuidance, /git checkout --/);

    const policyEnforce = await evaluateShipApproval({
      rootDir: dir,
      mode: "enforce",
      reviewLevel: "quick",
    });
    assert.equal(policyEnforce.decision, "changes_requested");

    const worktreePlan = planParallelWorktrees([
      { id: "t1", title: "Implement endpoint", files: ["src/api.ts", "src/auth.ts"] },
      { id: "t2", title: "Build UI", files: ["src/auth.ts", "src/App.tsx"] },
      { id: "t3", title: "Write Docs", files: ["docs/auth.md"] },
    ]);
    assert.equal(worktreePlan.collisionsPrevented, 1);
    assert.equal(worktreePlan.worktreeLanes.length, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Ship readiness results never claim remote approval or emit destructive undo commands", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-ship-scope-"));
  try {
    execFileSync("git", ["init", "-q"], { cwd: dir });
    execFileSync("git", ["-c", "user.name=OpenCrew Test", "-c", "user.email=opencrew-test@example.invalid", "commit", "--allow-empty", "-m", "baseline"], { cwd: dir });
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(join(dir, "src", "changed.ts"), "export const result = 1;\n");
    execFileSync("git", ["add", "src/changed.ts"], { cwd: dir });

    const assessment = await evaluateShipApproval({ rootDir: dir, mode: "observe", reviewLevel: "quick" });
    assert.equal(assessment.scope, "local-only");
    assert.equal(assessment.remotePrUpdated, false);
    assert.ok(assessment.changedFiles.includes("src/changed.ts"));
    assert.match(assessment.changeReviewGuidance, /Review only—not an undo command/);
    assert.match(assessment.changeReviewGuidance, /git diff HEAD --/);
    assert.match(assessment.changeReviewGuidance, /untracked files need separate review/);
    assert.doesNotMatch(assessment.changeReviewGuidance, /git checkout --|git reset --hard/);
    assert.match(assessment.stewardCommentMarkdown, /Local assessment only/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("AgentRuntime layers .opencrew/rules/, concise AGENTS.md, REVIEW.md, and <=200-line MEMORY.md; audit catches bloat", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-layered-mem-"));
  try {
    const store = new Store(join(dir, "db.json"));
    await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "ws") });
    const runtime = new AgentRuntime(store);

    const eng = await runtime.createAgent({
      name: "ShipDev",
      role: "Senior Backend Engineer",
      provider: "openrouter",
      model: "deepseek/deepseek-r1:free",
    });

    // Insert 230 memories so MEMORY.md must truncate safely <= 200 lines / 25 KB while preserving topics/*.md
    for (let i = 1; i <= 230; i += 1) {
      store.upsertMemory({
        id: `mem_${i}`,
        agentId: eng.id,
        topic: `Lesson ${i}`,
        summary: `Always validate API boundary #${i} before shipping production PRs.`,
        memoryType: i % 2 === 0 ? "feedback" : "project",
        pinned: i <= 5,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: `2026-12-01T00:00:${String(i % 60).padStart(2, "0")}.000Z`,
      });
    }
    await runtime.ensureWorkspace(eng);

    const ws = runtime.workspaceFor(eng);
    assert.equal(existsSync(join(ws, "REVIEW.md")), true);
    assert.equal(existsSync(join(ws, ".opencrew", "rules", "verification-and-quality.md")), true);
    assert.equal(existsSync(join(ws, ".opencrew", "rules", "memory-and-context.md")), true);
    assert.equal(existsSync(join(ws, ".opencrew", "rules", "code-review-and-tests.md")), true);
    assert.equal(existsSync(join(ws, ".opencrew", "skills", "code-ship-pr-steward-ship", "SKILL.md")), true);
    assert.equal(existsSync(join(ws, ".opencrew", "memory", "MEMORY.md")), true);

    const agentsMdLines = readFileSync(join(ws, "AGENTS.md"), "utf8").split(/\r?\n/).length;
    assert.ok(agentsMdLines <= 200, `AGENTS.md exceeded 200 lines (${agentsMdLines})`);

    const memIndex = readFileSync(join(ws, ".opencrew", "memory", "MEMORY.md"), "utf8");
    const lineCount = memIndex.split(/\r?\n/).length;
    assert.ok(lineCount <= 200, `MEMORY.md exceeded 200 lines (${lineCount})`);
    assert.ok(Buffer.byteLength(memIndex, "utf8") <= 25_600, "MEMORY.md exceeded 25KB");
    assert.match(memIndex, /archived topic files live in/);

    const cleanAudit = await auditMemoryAndRules(ws);
    assert.equal(cleanAudit.passed, true, `Expected clean audit, got ${JSON.stringify(cleanAudit.issues)}`);

    // Introduce bloat + unquoted bracket glob and verify auditMemoryAndRules flags both
    writeFileSync(join(ws, "AGENTS.md"), Array.from({ length: 240 }, (_, idx) => `Line ${idx + 1}`).join("\n"));
    writeFileSync(join(ws, ".opencrew", "rules", "bad-glob.md"), "---\npaths:\n  - src/[id]/route.ts\n---\nRule\n");
    const dirtyAudit = await auditMemoryAndRules(ws);
    assert.ok(dirtyAudit.issues.some((iss) => iss.file === "AGENTS.md" && /line-limit/i.test(iss.rule)));
    assert.ok(dirtyAudit.issues.some((iss) => /bad-glob\.md/.test(iss.file) && /rule-glob-bracket/i.test(iss.rule)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Store catalogRevision 16 upgrades legacy v14 agents with cross-cutting & Ship skills and mcp_code_ship", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-rev16-"));
  try {
    const dbPath = join(dir, "db.json");
    writeFileSync(
      dbPath,
      JSON.stringify({
        agents: [
          {
            id: "legacy_coder",
            name: "LegacyCoder",
            role: "Full-Stack Engineer",
            avatar: "/avatars/agent.png",
            color: "#3b82f6",
            provider: "openrouter",
            model: "deepseek/deepseek-r1:free",
            providerMode: "any",
            instructions: "Write clean TypeScript via Claude Ship (/ship)",
            workspacePath: join(dir, "ws", "legacy_coder"),
            instructionFile: "AGENTS.md",
            extraArgs: [],
            env: {},
            fallback: null,
            skills: ["skill_code_review"],
            mcpServers: ["mcp_browser"],
            autoApprove: true,
            status: "idle",
            pinned: false,
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
          {
            id: "legacy_marketer",
            name: "LegacyMarketer",
            role: "Social Strategist",
            avatar: "/avatars/agent.png",
            color: "#ec4899",
            provider: "openrouter",
            model: "deepseek/deepseek-r1:free",
            providerMode: "any",
            instructions: "Plan posts",
            workspacePath: join(dir, "ws", "legacy_marketer"),
            instructionFile: "AGENTS.md",
            extraArgs: [],
            env: {},
            fallback: null,
            skills: ["skill_higgsfield_social"],
            mcpServers: ["mcp_browser"],
            autoApprove: true,
            status: "idle",
            pinned: false,
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ],
        meta: { catalogRevision: 14, teamsProvisioned: true },
      }),
    );

    const store = new Store(dbPath);
    await store.ready;

    assert.ok(store.catalogRevision >= 16);
    const coder = store.agent("legacy_coder")!;
    assert.ok(coder.skills.includes("skill_cross_memory_rules"));
    assert.ok(coder.skills.includes("skill_cross_outcome_verify"));
    assert.ok(coder.skills.includes("skill_ship_lifecycle"));
    assert.ok(coder.skills.includes("skill_ship_line_by_line_review"));
    assert.ok(coder.mcpServers.includes("mcp_code_ship"));
    assert.equal(/Claude/i.test(coder.instructions), false);
    assert.ok(/Code Ship/.test(coder.instructions));

    const marketer = store.agent("legacy_marketer")!;
    assert.ok(marketer.skills.includes("skill_cross_memory_rules"));
    assert.ok(marketer.skills.includes("skill_cross_outcome_verify"));
    assert.equal(marketer.skills.includes("skill_ship_lifecycle"), false);
    assert.ok(store.mcpServer("mcp_code_ship"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Workflow templates include ship-pr-loop and bug-triage-fix, and PLAYBOOK_PATTERNS covers all domains", () => {
  const shipWf = workflowFromTemplate("ship-pr-loop");
  assert.equal(shipWf.steps.length, 4);
  assert.equal(shipWf.steps[3]?.kind, "approval");

  const bugWf = workflowFromTemplate("bug-triage-fix");
  assert.equal(bugWf.steps.length, 3);

  assert.ok(PLAYBOOK_PATTERNS.length >= 10);
  for (const domain of ["software-engineering", "data-analysis", "accounting", "graphic-design", "social-media-marketing"]) {
    assert.ok(PLAYBOOK_PATTERNS.some((p) => p.domain === domain), `Missing playbook for ${domain}`);
  }
});

test("mcp_code_ship stdio server exposes all 6 ship_* tools and executes verified review & audit", async () => {
  const repoRoot = resolve(process.cwd());
  const shipMcpEntry = join(repoRoot, "apps", "server", "src", "ship-review-mcp.ts");
  const transport = new StdioClientTransport({
    command: "node",
    args: ["--import", "tsx", shipMcpEntry],
    cwd: repoRoot,
  });
  const client = new Client({ name: "opencrew-test-client", version: "0.1.0" });
  const tmpDir = mkdtempSync(join(tmpdir(), "opencrew-mcp-ship-"));
  try {
    mkdirSync(join(tmpDir, "src"), { recursive: true });
    writeFileSync(join(tmpDir, "src", "bug.ts"), "export function x(v: number) { return v === NaN; }\n");
    writeFileSync(join(tmpDir, "AGENTS.md"), "# Agent\nRun tests before shipping.\n");

    await client.connect(transport);
    const listed = await client.listTools();
    const names = listed.tools.map((t) => t.name);
    for (const expected of [
      "ship_review_line_by_line",
      "ship_analyze_errors_and_fix_plan",
      "ship_generate_sdlc_artifact",
      "ship_pr_steward_evaluate",
      "ship_memory_rules_audit",
      "ship_worktree_plan",
    ]) {
      assert.ok(names.includes(expected), `Missing MCP tool ${expected}`);
    }

    const revRes = await client.callTool({
      name: "ship_review_line_by_line",
      arguments: { rootDir: tmpDir, level: "quick", files: ["src/bug.ts"] },
    });
    const revJson = JSON.parse((revRes.content as Array<{ text: string }>)[0]!.text);
    assert.ok(revJson.counts.important >= 1);

    const auditRes = await client.callTool({
      name: "ship_memory_rules_audit",
      arguments: { rootDir: tmpDir },
    });
    const auditJson = JSON.parse((auditRes.content as Array<{ text: string }>)[0]!.text);
    assert.equal(auditJson.passed, true);

    const wtRes = await client.callTool({
      name: "ship_worktree_plan",
      arguments: {
        tasks: [
          { id: "lane-a", title: "Task A", files: ["a.ts"] },
          { id: "lane-b", title: "Task B", files: ["b.ts"] },
        ],
      },
    });
    const wtJson = JSON.parse((wtRes.content as Array<{ text: string }>)[0]!.text);
    assert.equal(wtJson.collisionsPrevented, 0);
    assert.equal(wtJson.worktreeLanes.length, 2);
  } finally {
    await client.close().catch(() => undefined);
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
