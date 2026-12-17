import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import {
  AgentRuntime,
  evaluateSpecKitConvergence,
  normalizeSpecKitSlug,
  PREBUILT_TEAM_BLUEPRINTS,
  scaffoldSpecKitArtifact,
  SPEC_KIT_RESOURCE,
  SPEC_KIT_SKILL_IDS,
  SPEC_KIT_SKILLS,
  Store,
  TeamOrchestrator,
} from "../src/index";

test("SPEC_KIT_SKILLS cleanly distills 6 Spec Kit workflows with valid engineering topics and zero prompt injection", () => {
  assert.equal(SPEC_KIT_SKILLS.length, 6);
  assert.deepEqual(SPEC_KIT_SKILL_IDS, [
    "skill_speckit_constitution_specify",
    "skill_speckit_clarify_plan",
    "skill_speckit_tasks_checklist_analyze",
    "skill_speckit_implement_converge",
    "skill_speckit_bugfix",
    "skill_speckit_idea_assess",
  ]);
  for (const skill of SPEC_KIT_SKILLS) {
    assert.equal(skill.builtin, true);
    assert.equal(skill.topic, "engineering");
    assert.ok(!skill.instructions.includes("<!--"), `${skill.id} contains no HTML comment injection vectors`);
    assert.ok(!/curl\s+.*\|\s*(?:ba)?sh/i.test(skill.instructions), `${skill.id} contains no pipe-to-shell install`);
  }
  assert.equal(SPEC_KIT_RESOURCE.license, "MIT");
  assert.equal(SPEC_KIT_RESOURCE.sourceUrl, "https://github.com/github/spec-kit");
});

test("scaffoldSpecKitArtifact and evaluateSpecKitConvergence enforce slug safety, redaction, and lifecycle gates", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-speckit-scaffold-"));
  const fakeOpenAiKey = ["sk-proj-", "1234567890abcdef1234567890abcdef"].join("");
  try {
    assert.equal(normalizeSpecKitSlug("../Evil_Slug/Path!!"), "evil-slugpath");

    const constitution = await scaffoldSpecKitArtifact({
      rootDir: dir,
      kind: "constitution",
      title: "OpenCrew Core",
      summary: "All services must preserve root containment and reproducible verification",
    });
    assert.equal(constitution.written, true);
    assert.ok(existsSync(join(dir, ".specify", "memory", "constitution.md")));

    const spec = await scaffoldSpecKitArtifact({
      rootDir: dir,
      kind: "specify",
      slug: "offline-sync",
      title: "Offline Sync",
      summary: `Queue writes with ${fakeOpenAiKey} redacted safely`,
      constraints: ["Never bypass local persistence validation"],
    });
    assert.ok(spec.filePath.includes(join("specs", "001-offline-sync", "spec.md")));
    const specText = readFileSync(spec.filePath, "utf8");
    assert.ok(!specText.includes(fakeOpenAiKey), "secrets are redacted in spec.md");
    assert.ok(specText.includes("FR-001") && specText.includes("FR-002"));

    await scaffoldSpecKitArtifact({
      rootDir: dir,
      kind: "plan",
      slug: "offline-sync",
      title: "Offline Sync",
      summary: "Local queue + background sync worker",
    });
    const tasks = await scaffoldSpecKitArtifact({
      rootDir: dir,
      kind: "tasks",
      slug: "offline-sync",
      title: "Offline Sync",
      summary: "Tasks",
    });
    const chk = await scaffoldSpecKitArtifact({
      rootDir: dir,
      kind: "checklist",
      slug: "offline-sync",
      title: "Offline Sync",
      summary: "Checklist",
      domain: "ux",
    });

    const before = await evaluateSpecKitConvergence({ rootDir: dir, featureDir: "specs/001-offline-sync" });
    assert.equal(before.constitutionPresent, true);
    assert.equal(before.verdict, "BLOCKED");
    assert.equal(before.checklistStats.uncheckedItems, 3);
    assert.equal(before.taskStats.remaining, 5);

    // Satisfy checklist + tasks and re-verify read-only convergence
    writeFileSync(chk.filePath, readFileSync(chk.filePath, "utf8").replaceAll("- [ ]", "- [x]"), "utf8");
    writeFileSync(tasks.filePath, readFileSync(tasks.filePath, "utf8").replaceAll("- [ ]", "- [x]"), "utf8");

    const after = await evaluateSpecKitConvergence({ rootDir: dir, featureDir: "specs/001-offline-sync" });
    assert.equal(after.converged, true);
    assert.equal(after.verdict, "CONVERGED");

    const bug = await scaffoldSpecKitArtifact({
      rootDir: dir,
      kind: "bug-assess",
      slug: "timeout-retry",
      title: "Timeout Retry Bug",
      summary: "Retry loop stalls on 504 gateway response",
    });
    assert.ok(existsSync(bug.filePath) && bug.filePath.includes(join(".specify", "bugs", "timeout-retry", "assessment.md")));

    const intake = await scaffoldSpecKitArtifact({
      rootDir: dir,
      kind: "assess-intake",
      slug: "voice-brief",
      title: "Voice Brief",
      summary: "Summarize morning activity in 60 seconds",
    });
    assert.ok(existsSync(intake.filePath) && intake.filePath.includes(join(".specify", "assessments", "voice-brief", "intake.md")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Store catalogRevision 27 equips ALL standalone, newly created, and team agents with Spec Kit skills", async () => {
  const dir = mkdtempSync(join(tmpdir(), "opencrew-speckit-store-"));
  const prevDataDir = process.env.OPENCREW_DATA_DIR;
  process.env.OPENCREW_DATA_DIR = dir;
  try {
    const dbPath = join(dir, "db.json");
    writeFileSync(
      dbPath,
      JSON.stringify({
        agents: [
          {
            id: "legacy_solo",
            name: "LegacySolo",
            role: "Operations Analyst",
            avatar: "/avatars/agent.png",
            color: "#38bdf8",
            provider: "openrouter",
            model: "deepseek/deepseek-r1:free",
            providerMode: "any",
            instructions: "Help the team ship work.",
            workspacePath: join(dir, "ws", "legacy_solo"),
            instructionFile: "AGENTS.md",
            extraArgs: [],
            env: {},
            fallback: null,
            skills: ["skill_browser"],
            mcpServers: ["mcp_browser"],
            autoApprove: true,
            status: "idle",
            pinned: false,
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        ],
        meta: { catalogRevision: 26, teamsProvisioned: false },
      }),
    );

    const store = new Store(dbPath);
    await store.ready;
    store.updateSettings({ workspacesRoot: join(dir, "ws") });

    const runtime = new AgentRuntime(store);
    const teams = new TeamOrchestrator(store, runtime);
    await teams.ensurePrebuiltTeams();

    assert.ok(store.catalogRevision >= 27);
    const solo = store.agent("legacy_solo")!;
    for (const sid of SPEC_KIT_SKILL_IDS) {
      assert.ok(solo.skills.includes(sid), `legacy solo agent received ${sid}`);
      assert.ok(store.skill(sid), `skill ${sid} exists in store`);
    }

    const newlyCreated = await runtime.createAgent({
      name: "NewCustomAgent",
      role: "Product Strategist",
    });
    for (const sid of SPEC_KIT_SKILL_IDS) {
      assert.ok(newlyCreated.skills.includes(sid), `newly created agent received ${sid}`);
    }

    for (const bp of PREBUILT_TEAM_BLUEPRINTS) {
      for (const m of bp.members) {
        const ag = store.agent(m.agentId);
        assert.ok(ag, `prebuilt team member ${m.agentId} exists`);
        for (const sid of SPEC_KIT_SKILL_IDS) {
          assert.ok(ag!.skills.includes(sid), `${m.agentId} has ${sid}`);
        }
      }
    }

    const seTeam = store.team("team_software_eng")!;
    assert.ok(seTeam.resources.some((r) => r.id === SPEC_KIT_RESOURCE.id));
  } finally {
    if (prevDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = prevDataDir;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("mcp_code_ship stdio server exposes Spec Kit scaffold & convergence tools", async () => {
  const repoRoot = resolve(process.cwd());
  const shipMcpEntry = join(repoRoot, "apps", "server", "src", "ship-review-mcp.ts");
  const transport = new StdioClientTransport({
    command: "node",
    args: ["--import", "tsx", shipMcpEntry],
    cwd: repoRoot,
  });
  const client = new Client({ name: "opencrew-speckit-mcp-test", version: "0.1.0" });
  const tmpDir = mkdtempSync(join(tmpdir(), "opencrew-speckit-mcp-"));
  try {
    mkdirSync(tmpDir, { recursive: true });
    await client.connect(transport);
    const listed = await client.listTools();
    const names = listed.tools.map((t) => t.name);
    assert.ok(names.includes("ship_speckit_scaffold"));
    assert.ok(names.includes("ship_speckit_convergence"));

    const scaffoldRes = await client.callTool({
      name: "ship_speckit_scaffold",
      arguments: {
        rootDir: tmpDir,
        kind: "specify",
        slug: "billing-alerts",
        title: "Billing Alerts",
        summary: "Alert workspace owners at 80% budget spend",
      },
    });
    const scaffoldJson = JSON.parse((scaffoldRes.content as Array<{ text: string }>)[0]!.text);
    assert.equal(scaffoldJson.written, true);
    assert.ok(scaffoldJson.filePath.includes("001-billing-alerts"));

    const convRes = await client.callTool({
      name: "ship_speckit_convergence",
      arguments: { rootDir: tmpDir, featureDir: "specs/001-billing-alerts" },
    });
    const convJson = JSON.parse((convRes.content as Array<{ text: string }>)[0]!.text);
    assert.equal(convJson.verdict, "BLOCKED");
    assert.ok(convJson.missingArtifacts.includes("plan.md"));
  } finally {
    await client.close().catch(() => undefined);
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
