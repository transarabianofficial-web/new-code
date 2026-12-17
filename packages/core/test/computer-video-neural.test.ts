import assert from "node:assert/strict";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  buildSkillFromRecordedSteps,
  classifySkillTopic,
  compileSkillEngineering,
  ComputerUseService,
  formatCompactSkillMarkdown,
  learnSkillFromVideoParallel,
  learnSkillsFromLocalKnowledge,
  SkillNeuralEngine,
  Store,
  VmService,
} from "@opencrew/core";

test("ComputerUseService supports per-agent screen, point inspection, live actions & isolated VM command capture", async () => {
  const dir = mkdtempSync(join(os.tmpdir(), "opencrew-cu-"));
  const store = new Store(join(dir, "opencrew.json"));
  await store.ready;
  store.updateSettings({ workspacesRoot: join(dir, "workspaces") });
  try {
    const agent = store.upsertAgent({
      id: "agent_cu_1",
      name: "Nova",
      role: "Automation Specialist",
      avatar: "/avatars/nova.png",
      color: "#6c5ce7",
      provider: "openrouter",
      model: "deepseek/deepseek-r1:free",
      providerMode: "any",
      instructions: "Automate desktop tasks cleanly.",
      workspacePath: join(dir, "workspaces", "nova"),
      instructionFile: "AGENTS.md",
      extraArgs: [],
      env: {},
      fallback: null,
      skills: [],
      mcpServers: ["mcp_vm"],
      autoApprove: true,
      status: "idle",
      pinned: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const vm = new VmService(store);
    await vm.init();
    const cu = new ComputerUseService(store, vm);

    const st = await cu.status(agent.id);
    assert.equal(st.agentId, agent.id);
    assert.ok(["virtual-desktop", "native-os", "agent-s", "ui-tars"].includes(st.mode));

    const frame0 = await cu.captureFrame(agent.id);
    assert.ok(frame0.dataUrl.startsWith("data:image/"));
    assert.ok(frame0.windows.length >= 4);

    const hit = await cu.inspectPoint(agent.id, { x: 420, y: 150 });
    assert.equal(hit.windowId, "win_terminal");

    const previousAgentSUrl = process.env.OPENCREW_AGENT_S_URL;
    const originalEvaluate = store.firewall.evaluateToolCall.bind(store.firewall);
    let desktopFirewallChecked = false;
    let screenFirewallChecked = false;
    let observedBridgeOrigin: string | undefined;
    let screenDenied = false;
    process.env.OPENCREW_AGENT_S_URL = "http://user:secret@127.0.0.1:1/bridge?token=secret";
    store.firewall.evaluateToolCall = (input) => {
      if (input.toolName === "computer_screen") {
        screenFirewallChecked = true;
        if (screenDenied) return { allowed: false, action: "deny", reason: "screen test denial", dlpMatches: [], promptInjectionScore: 0, auditId: "test" };
      }
      if (input.toolName === "desktop_gui_action") {
        desktopFirewallChecked = true;
        observedBridgeOrigin = (input.arguments as { bridgeOrigin?: string }).bridgeOrigin;
        return { allowed: false, action: "deny", reason: "test denial", dlpMatches: [], promptInjectionScore: 0, auditId: "test" };
      }
      return originalEvaluate(input);
    };
    try {
      screenDenied = true;
      await assert.rejects(cu.captureFrame(agent.id), /Desktop frame capture blocked/);
      assert.equal(screenFirewallChecked, true, "native screen capture must be checked before reading a screenshot");
      screenDenied = false;
      await assert.rejects(cu.performAction(agent.id, { action: "click", x: 120, y: 110 }), /Desktop GUI action blocked/);
      assert.equal(desktopFirewallChecked, true, "native desktop actions must be checked before dispatch");
      assert.equal(observedBridgeOrigin, "http://127.0.0.1:1", "firewall arguments include the sanitized Agent-S egress origin");
    } finally {
      store.firewall.evaluateToolCall = originalEvaluate;
      if (previousAgentSUrl === undefined) delete process.env.OPENCREW_AGENT_S_URL;
      else process.env.OPENCREW_AGENT_S_URL = previousAgentSUrl;
    }

    const cmdAction = await cu.performAction(agent.id, {
      action: "command",
      command: "echo desktop-live-ok",
    });
    assert.equal(cmdAction.recordedStep.kind, "command");
    assert.match(cmdAction.recordedStep.title, /desktop-live-ok/);
    assert.ok(cmdAction.frame.dataUrl.startsWith("data:image/"));

    const clickAction = await cu.performAction(agent.id, {
      action: "click",
      x: 120,
      y: 110,
    });
    assert.ok(["click", "file"].includes(clickAction.recordedStep.kind));

    const built = buildSkillFromRecordedSteps({
      name: "Desktop Echo Workflow",
      source: "computer-use",
      steps: [clickAction.recordedStep, cmdAction.recordedStep],
    });
    assert.equal(built.learningSource, "computer-use");
    assert.equal(built.topic, "computer-use");
    assert.ok(built.engineeringSpec?.stages.length === 5);
    assert.ok((built.tokenMetrics?.savingsPct ?? 0) > 0);
    await vm.stopAll();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("learnSkillFromVideoParallel fuses parallel vision, subtitle & voice streams and learnSkillsFromLocalKnowledge distills local files", async () => {
  const dir = mkdtempSync(join(os.tmpdir(), "opencrew-vid-"));
  try {
    const srtSample = [
      "1",
      "00:00:02,000 --> 00:00:07,000",
      "Open https://localhost:3000/dashboard in browser",
      "",
      "2",
      "00:00:10,000 --> 00:00:15,000",
      "Click Export CSV button and wait for download",
    ].join("\n");

    const voiceSample = [
      "[00:03] Navigate to the analytics dashboard page",
      "[00:11] Run `npm run verify:csv` to validate the exported file",
    ].join("\n");

    const report = await learnSkillFromVideoParallel({
      name: "Analytics CSV Export Course",
      description: "Learn dashboard export & CSV verification from course video",
      subtitleText: srtSample,
      transcriptText: voiceSample,
    });

    assert.ok(report.streams.visionCount >= 1);
    assert.equal(report.streams.subtitleCount, 2);
    assert.equal(report.streams.voiceCount, 2);
    assert.equal(report.skill.learningSource, "video");
    assert.equal(report.skill.topic, "video-learning");
    assert.deepEqual(report.skill.engineeringSpec?.stages, ["context", "prompt", "loop", "orchestrator", "harness"]);
    assert.ok((report.skill.learnedSteps?.length ?? 0) >= 2);
    assert.ok((report.skill.tokenMetrics?.l0StubTokens ?? 999) < 60);

    // Local knowledge file ingestion
    const guideFile = join(dir, "deploy-playbook.md");
    writeFileSync(
      guideFile,
      "# Zero-Downtime Deploy\n\nAlways run preflight health checks, tag release artifact, and verify /api/health returns 200.\n",
      "utf8",
    );
    const localOut = await learnSkillsFromLocalKnowledge({ paths: [guideFile] });
    assert.equal(localOut.processedFiles.length, 1);
    assert.equal(localOut.skills.length, 1);
    assert.ok(localOut.skills[0]?.engineeringSpec);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("SkillNeuralEngine trains online across runs, prunes redundant steps, reduces tokens & keeps fixed <= 64KB footprint", async () => {
  const dir = mkdtempSync(join(os.tmpdir(), "opencrew-nn-"));
  try {
    const nn = new SkillNeuralEngine(dir);
    await nn.ensureLoaded();

    const rawSkill = compileSkillEngineering(
      buildSkillFromRecordedSteps({
        name: "Deploy Check",
        source: "local",
        steps: [
          { id: "1", order: 1, kind: "command", title: "Run lint", text: "npm run lint", at: new Date().toISOString() },
          { id: "2", order: 2, kind: "scroll", title: "Scroll terminal", detail: "deltaY=100", at: new Date().toISOString() },
          { id: "3", order: 3, kind: "note", title: "Minor note", at: new Date().toISOString() },
          { id: "4", order: 4, kind: "command", title: "Run build", text: "npm run build", at: new Date().toISOString() },
        ],
      }),
    );

    // Train 200 iterations online (should never expand weight store on disk)
    for (let i = 0; i < 200; i++) {
      await nn.trainStep({
        text: `deploy check lint build ${i}`,
        targetReward: i % 5 === 0 ? 0.4 : 0.9,
        targetTopic: "engineering",
        targetTier: 0,
      });
    }

    const bytesAfter200 = statSync(nn.weightFile).size;
    assert.ok(bytesAfter200 > 1000 && bytesAfter200 <= 65_536, `Expected fixed <= 64KB weight file, got ${bytesAfter200}`);

    // Simulate outcome updates & dead soft-step pruning
    let polished = rawSkill;
    for (let k = 0; k < 5; k++) {
      polished = await nn.recordSkillOutcome(polished, {
        success: true,
        tokensUsed: 190,
        durationMs: 900,
        stepOutcomes: [
          { order: 1, ok: true },
          { order: 2, ok: false },
          { order: 3, ok: false },
          { order: 4, ok: true },
        ],
      });
    }

    assert.equal(polished.neuralMetrics?.executions, 5);
    assert.ok((polished.neuralMetrics?.qScore ?? 0) > 0.7);
    assert.ok((polished.neuralMetrics?.prunedStepCount ?? 0) >= 1, "Soft failing steps should prune automatically");
    assert.equal(classifySkillTopic(polished), "engineering");

    const compactMd = formatCompactSkillMarkdown(polished);
    assert.match(compactMd, /q_score:/);
    assert.match(compactMd, /HARNESS:/);

    const ranked = nn.rankSkillsForPrompt("run lint and build deployment check", [polished], 3);
    assert.equal(ranked.length, 1);
    assert.ok(ranked[0]!.score > 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
