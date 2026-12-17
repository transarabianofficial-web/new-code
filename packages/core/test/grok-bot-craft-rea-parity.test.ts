import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Agent, Message, Workflow } from "@opencrew/contracts";
import {
  BOT_MARKETPLACE_TEMPLATES,
  buildSharedLedgerMarkdown,
  CRAFT_REA_MCP_ID,
  craftReaMcpConfig,
  designBotWithArchitect,
  detectTargetType,
  evaluateRebuildParity,
  exportAgentAsSafeTemplate,
  importExternalMemoryBlob,
  listMarketplaceTemplates,
  makeUniqueEmailAlias,
  rambleToStructuredSpec,
  runCraftInspection,
  runFleetHealthAudit,
  Store,
  WorkflowEngine,
} from "../src";
import { writeGeminiSettings, writeQwenSettings } from "../src/providers/mcp-config";
import { registerProtectedBrowserOrigin, unregisterProtectedBrowserOrigin } from "../src/browser/security";

const tempDirs: string[] = [];

function makeTempDir(prefix = "opencrew-parity-"): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Crew Marketplace ships 22+ templates with anti-jobs, approval policies, and starter routines", () => {
  assert.ok(BOT_MARKETPLACE_TEMPLATES.length >= 22);
  const eng = listMarketplaceTemplates("engineering");
  assert.ok(eng.length >= 4);
  for (const tpl of BOT_MARKETPLACE_TEMPLATES) {
    assert.ok(tpl.antiJobs.length >= 1, `Template ${tpl.id} missing antiJobs`);
    assert.equal(tpl.approvalPolicy.requireForSend, true);
    assert.equal(tpl.approvalPolicy.requireForSpend, true);
  }
});

test("Dr. Eggbot Architect designs bounded bot & exportAgentAsSafeTemplate strips secrets", () => {
  const blueprint = designBotWithArchitect({
    description: "Watch my GitHub PRs every morning, verify tests, and draft review notes without merging.",
    name: "PR Sentinel",
    neverDo: ["Never merge without approval"],
  });
  assert.equal(blueprint.name, "PR Sentinel");
  assert.ok(blueprint.antiJobs.some((a) => /Never merge/i.test(a)));
  assert.equal(blueprint.approvalPolicy.requireForPublish, true);

  const fakeOpenAiKey = ["sk-proj-", "VerySecretToken1234567890abcdef"].join("");
  const fakeGitHubToken = ["ghp_", "superSecretTokenValue99887766"].join("");
  const mockAgent: Agent = {
    id: "ag_secret_test",
    name: "PR Sentinel",
    role: "Code Reviewer",
    avatar: "/avatars/codex.png",
    color: "#0ea5e9",
    provider: "claude",
    model: "claude-sonnet-4-6",
    instructions: `Review diffs using key ${fakeOpenAiKey} and never merge.`,
    workspacePath: "/tmp/ws-test",
    instructionFile: "CLAUDE.md",
    extraArgs: [],
    env: { GITHUB_TOKEN: fakeGitHubToken },
    skills: ["skill_code_review"],
    mcpServers: ["mcp_browser"],
    autoApprove: false,
    antiJobs: ["Never merge without approval"],
    status: "idle",
    pinned: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const exported = exportAgentAsSafeTemplate({
    agent: mockAgent,
    skills: [],
    workflows: [],
  });
  const serialized = JSON.stringify(exported);
  assert.equal(serialized.includes(fakeOpenAiKey), false);
  assert.equal(serialized.includes(fakeGitHubToken), false);
  assert.ok(exported.template.antiJobs.includes("Never merge without approval"));
});

test("External memory import, Ramble-to-Spec, Shared Brain Ledger & unique aliases work deterministically", () => {
  const blob = [
    "[Profile] Name: Alex, CTO in Colombo UTC+5:30",
    "[Voice] Ultra direct, bullet points, zero marketing hype",
    "[Business] OpenCrew local-first AI agent platform",
    "[Rules] Always ask before sending external email or spending > $0",
    "[Projects] Craft & REA Studio + Marketplace launch",
    "[Corrections] Stop pasting full stack traces into chat",
  ].join("\n");

  const sections = importExternalMemoryBlob(blob, "ChatGPT");
  assert.ok(sections.length >= 5);
  assert.ok(sections.some((s) => s.section === "profile"));
  assert.ok(sections.some((s) => s.section === "rules"));

  const ledger = buildSharedLedgerMarkdown(
    sections.map((s, idx) => ({
      ...s,
      id: `b_${idx}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })),
  );
  assert.ok(ledger.includes("# Shared Brain"));
  assert.ok(ledger.includes("Stop pasting full stack traces"));

  const rambled =
    "hey uh basically I want to build an endpoint monitor that checks my API every hour and like don't spam me if everything is fine just send a short summary when broken and never restart prod automatically";
  const spec = rambleToStructuredSpec(rambled);
  assert.ok(spec.structuredText.includes("Goal:"));
  assert.ok(spec.constraints.length >= 1);

  const used = new Set(["scout-bot@crew.local"]);
  const alias1 = makeUniqueEmailAlias("Scout Bot", used);
  assert.notEqual(alias1, "scout-bot@crew.local");
  assert.ok(alias1.endsWith("@crew.local"));
});

test("Dr. Eggbot Fleet Healthcheck flags high-frequency usage hogs, missing quiet gates & friction", () => {
  const agent: Agent = {
    id: "ag_hog",
    name: "Noisy Scout",
    role: "Monitor",
    avatar: "/avatars/scout.png",
    color: "#22c55e",
    provider: "claude",
    model: "claude-sonnet-4-6",
    instructions: "Check site. ".repeat(350),
    workspacePath: "/tmp/ws-hog",
    instructionFile: "CLAUDE.md",
    extraArgs: [],
    env: {},
    skills: [],
    mcpServers: [],
    autoApprove: true,
    status: "idle",
    pinned: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const noisyWorkflow: Workflow = {
    id: "wf_noisy",
    name: "15m Poll",
    description: "Polls every 15 mins",
    icon: "⚡",
    schedule: "@every 15m",
    watchPath: "inbox.txt",
    quietWhenEmpty: false,
    steps: [{ id: "s1", kind: "agent", title: "Check", agentId: agent.id, prompt: "Check", next: null }],
    enabled: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const messages: Message[] = [
    {
      id: "m1",
      conversationId: "c1",
      role: "user",
      authorId: "me",
      authorName: "User",
      text: "stop doing giant raw log dumps in chat please",
      steps: [],
      attachments: [],
      queued: false,
      createdAt: new Date().toISOString(),
      reactions: {},
    },
    {
      id: "m2",
      conversationId: "c1",
      role: "user",
      authorId: "me",
      authorName: "User",
      text: "no, not what i meant — use a pointer instead",
      steps: [],
      attachments: [],
      queued: false,
      createdAt: new Date().toISOString(),
      reactions: {},
    },
  ];

  const report = runFleetHealthAudit({ agents: [agent], workflows: [noisyWorkflow], messages });
  assert.ok(report.potentialWeeklyTokensSaved > 0);
  assert.ok(report.findings.some((f) => f.kind === "usage-hog"));
  assert.ok(report.findings.some((f) => f.kind === "quiet-routine-opportunity"));
  assert.ok(report.findings.some((f) => f.kind === "anti-job-gap"));
  assert.ok(report.findings.some((f) => f.kind === "friction-correction"));
});

test("Craft & REA Studio inspects live local HTTP target & binary/archive in Clean-Room & Deep modes + parity check", async () => {
  const dir = makeTempDir();
  const ws = join(dir, "ws");
  mkdirSync(ws, { recursive: true });

  assert.equal(detectTargetType("https://example.com"), "web");
  assert.equal(detectTargetType("/app/resources/app.asar"), "electron");
  assert.equal(detectTargetType("./data/store.sqlite"), "database");
  assert.equal(detectTargetType("./dist/bundle.zip"), "archive");
  assert.equal(detectTargetType("./bin/app.wasm"), "binary");

  // Local test binary with ELF magic header + printable ASCII endpoints
  const binPath = join(dir, "sample.elf");
  const header = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00]);
  const stringsBuf = Buffer.from("\0https://api.example.org/v1/health\0/api/items\0", "utf8");
  writeFileSync(binPath, Buffer.concat([header, stringsBuf]));

  const binProject = await runCraftInspection({
    project: {
      id: "craft_bin",
      title: "Sample ELF",
      target: binPath,
      targetType: "binary",
      mode: "deep",
      stage: "study",
      agentId: "ag_1",
      workspaceDir: join(ws, "craft-rea"),
      question: "Identify binary format and strings",
      evidence: [],
      unknowns: [],
      limitations: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    agentWorkspace: ws,
  });

  assert.ok(binProject.evidence.some((e) => e.kind === "binary-header" && /ELF/.test(e.title)));
  assert.ok(binProject.evidence.some((e) => e.kind === "strings" && e.summary.includes("URL")));
  assert.ok(existsSync(join(binProject.workspaceDir, "EVIDENCE.md")));

  // A workspace file and inspection records do not establish parity or readiness.
  writeFileSync(join(binProject.workspaceDir, "rebuilt.ts"), "export const clean = true;\n", "utf8");
  const parity = await evaluateRebuildParity({ project: binProject });
  assert.equal(parity.parityScore, undefined);
  assert.equal(parity.stage, "check");
  assert.match(parity.evidence.at(-1)?.summary ?? "", /No comparison with the target was performed/);
  assert.ok(parity.evidence.some((e) => e.kind === "parity-check"));

  // Ensure Gemini & Qwen settings scrub OPENCREW_BROWSER_TOKEN for mcp_craft_rea
  const craftMcp = craftReaMcpConfig({
    url: "http://127.0.0.1:4096",
    token: "super-secret-browser-token-999",
    dataDir: dir,
  });
  assert.equal(craftMcp.id, CRAFT_REA_MCP_ID);
  await writeGeminiSettings([craftMcp], ws);
  await writeQwenSettings([craftMcp], ws);
  const geminiJson = readFileSync(join(ws, ".gemini", "settings.json"), "utf8");
  const qwenJson = readFileSync(join(ws, ".qwen", "settings.json"), "utf8");
  assert.equal(geminiJson.includes("super-secret-browser-token-999"), false);
  assert.equal(qwenJson.includes("super-secret-browser-token-999"), false);

  // Spin up loopback HTTP server to verify rebuild parity check against live server
  let sensitiveHits = 0;
  const srv = createServer((req, res) => {
    if (req.url === "/redirect") { res.writeHead(302, { location: "/sensitive" }); res.end(); return; }
    if (req.url === "/sensitive") sensitiveHits++;
    if (req.url === "/big") { res.writeHead(200, { "content-length": String(3 * 1024 * 1024) }); res.end(); return; }
    res.writeHead(200, { "content-type": "text/html" });
    res.end("<html><title>Rebuild</title><body><h1>Hello Craft</h1></body></html>");
  });
  await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", () => resolve()));
  const addr = srv.address();
  assert.ok(addr && typeof addr === "object");
  try {
    const liveParity = await evaluateRebuildParity({
      project: parity,
      previewUrl: `http://127.0.0.1:${addr.port}`,
    });
    assert.equal(liveParity.parityScore, undefined);
    assert.equal(liveParity.stage, "check");
    assert.match(liveParity.evidence.at(-1)?.summary ?? "", /HTTP 200/);
    const redirected = await evaluateRebuildParity({ project: parity, previewUrl: `http://127.0.0.1:${addr.port}/redirect` });
    assert.equal(sensitiveHits, 0);
    assert.match(redirected.evidence.at(-1)?.summary ?? "", /redirects are not followed/);
    const tooLarge = await evaluateRebuildParity({ project: parity, previewUrl: `http://localhost:${addr.port}/big` });
    assert.match(tooLarge.evidence.at(-1)?.summary ?? "", /size limit/);
    const metadata = await evaluateRebuildParity({ project: parity, previewUrl: "http://169.254.169.254/latest/meta-data" });
    assert.match(metadata.evidence.at(-1)?.summary ?? "", /private|reserved|blocked/i);
    const origin = `http://127.0.0.1:${addr.port}`;
    registerProtectedBrowserOrigin(origin);
    try {
      const protectedCheck = await evaluateRebuildParity({ project: parity, previewUrl: `${origin}/sensitive` });
      assert.match(protectedCheck.evidence.at(-1)?.summary ?? "", /control plane/);
      assert.equal(sensitiveHits, 0);
    } finally { unregisterProtectedBrowserOrigin(origin); }

  } finally {
    srv.close();
  }
});

test("Craft isolates same-title projects and preserves earlier evidence snapshots", async () => {
  const dir = makeTempDir();
  const workspace = join(dir, "workspace");
  const base = {
    id: "craft_test", title: "Shared title", target: "A product concept", targetType: "idea" as const,
    mode: "clean-room" as const, stage: "study" as const, agentId: "agent_test", workspaceDir: workspace,
    question: "Explore", evidence: [], unknowns: [], limitations: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
  const [first, second] = await Promise.all([
    runCraftInspection({ project: base, agentWorkspace: workspace }),
    runCraftInspection({ project: { ...base, id: "craft_other" }, agentWorkspace: workspace }),
  ]);
  assert.notEqual(first.workspaceDir, second.workspaceDir);
  assert.equal(first.evidenceLedgerPath, join(first.workspaceDir, "EVIDENCE.md"));
  assert.ok(existsSync(second.evidenceLedgerPath!));
  const originalJson = readFileSync(join(first.workspaceDir, "EVIDENCE.json"), "utf8");
  writeFileSync(first.evidenceLedgerPath!, "User edited evidence");
  const checked = await evaluateRebuildParity({ project: first });
  assert.notEqual(checked.evidenceLedgerPath, first.evidenceLedgerPath);
  assert.equal(readFileSync(first.evidenceLedgerPath!, "utf8"), "User edited evidence");
  assert.equal(readFileSync(join(first.workspaceDir, "EVIDENCE.json"), "utf8"), originalJson);
  assert.ok(existsSync(checked.evidenceLedgerPath!));
  const checkedAgain = await evaluateRebuildParity({ project: checked });
  assert.notEqual(checkedAgain.evidenceLedgerPath, checked.evidenceLedgerPath);
  assert.ok(existsSync(checked.evidenceLedgerPath!));
  const legacy = await evaluateRebuildParity({ project: { ...first, evidenceLedgerPath: undefined } });
  assert.notEqual(legacy.evidenceLedgerPath, first.evidenceLedgerPath);
  assert.equal(readFileSync(first.evidenceLedgerPath!, "utf8"), "User edited evidence");

  const escapedWorkspace = join(dir, "escaped-workspace");
  const outside = join(dir, "outside");
  mkdirSync(escapedWorkspace); mkdirSync(outside);
  symlinkSync(outside, join(escapedWorkspace, "craft-rea"));
  await assert.rejects(() => runCraftInspection({ project: base, agentWorkspace: escapedWorkspace }), /escapes/i);
});

test("WorkflowEngine Quiet-When-Empty skips unchanged file-watch at 0 frontier tokens and wakes on change", async () => {
  const dir = makeTempDir();
  const dbPath = join(dir, "opencrew.json");
  const store = new Store(dbPath);
  await store.load();

  const ws = join(dir, "ws-agent");
  mkdirSync(ws, { recursive: true });
  const watchedFile = join(ws, "inbox.txt");
  writeFileSync(watchedFile, "initial payload", "utf8");

  const ag: Agent = {
    id: "ag_wf",
    name: "Watcher",
    role: "Monitor",
    avatar: "/avatars/scout.png",
    color: "#22c55e",
    provider: "openrouter",
    model: "deepseek/deepseek-r1:free",
    instructions: "Watch inbox.txt",
    workspacePath: ws,
    instructionFile: "AGENTS.md",
    extraArgs: [],
    env: {},
    skills: [],
    mcpServers: [],
    autoApprove: false,
    status: "idle",
    pinned: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  store.upsertAgent(ag);

  let agentDispatches = 0;
  const fakeRuntime = {
    workspaceFor: () => ws,
    ensureDm: (agentId: string) => ({
      id: `conv_${agentId}`,
      kind: "dm",
      title: "Watcher DM",
      agentIds: [agentId],
      memberIds: ["me"],
      unread: 0,
      sortIndex: 0,
      createdAt: new Date().toISOString(),
    }),
    enqueueTask: async (taskInput: { title: string }) => {
      agentDispatches += 1;
      const replyId = `reply_${agentDispatches}`;
      store.upsertMessage({ id: replyId, conversationId: "conv", role: "agent", authorId: ag.id, authorName: ag.name, text: "Task completed", steps: [], attachments: [], queued: false, createdAt: new Date().toISOString(), reactions: {} });
      const task = { id: `task_${agentDispatches}`, title: taskInput.title, agentId: ag.id, conversationId: "conv", prompt: "", resultMessageId: replyId, status: "done" as const, priority: 0, createdAt: new Date().toISOString(), continuations: 0, noProgressTurns: 0 };
      store.upsertTask(task);
      return task;
    },
  } as unknown as ConstructorParameters<typeof WorkflowEngine>[1];

  const engine = new WorkflowEngine(store, fakeRuntime);
  const wf = store.upsertWorkflow({
    id: "wf_watch",
    name: "Inbox File Watch",
    description: "Quiet until inbox.txt changes",
    icon: "⚡",
    triggerKind: "file-watch",
    watchPath: "inbox.txt",
    quietWhenEmpty: true,
    steps: [{ id: "st_1", kind: "agent", title: "Handle change", agentId: ag.id, prompt: "Read inbox.txt", next: null }],
    enabled: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  // Baseline scheduled check primes SHA-256 quietly at 0 frontier tokens
  const run1 = await engine.run(wf.id, { fromScheduler: true });
  assert.equal(run1.quietSkipped, true);
  assert.equal(agentDispatches, 0);

  // Second scheduled check sees identical SHA-256 -> skips cleanly at 0 frontier tokens
  const run2 = await engine.run(wf.id, { fromScheduler: true });
  assert.equal(run2.quietSkipped, true);
  assert.equal(agentDispatches, 0);
  assert.equal(store.workflow(wf.id)?.quietSkipsCount, 2);
  assert.equal(store.workflow(wf.id)?.estimatedTokensSaved ?? 0, 0);

  // Mutate file -> third scheduled check detects SHA-256 delta, wakes & dispatches!
  writeFileSync(watchedFile, "updated payload v2", "utf8");
  const run3 = await engine.run(wf.id, { fromScheduler: true });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(run3.quietSkipped, undefined);
  assert.equal(store.workflowRun(run3.id)?.status, "done");
  assert.equal(agentDispatches, 1);

  // Regenerate secret + webhook trigger
  const secWf = engine.regenerateSecret(wf.id);
  assert.ok(secWf.webhookSecret?.startsWith("ocwh_"));
  const hookRun = await engine.triggerWebhook(wf.id, { event: "new_ticket" });
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(hookRun.triggerPayloadSummary?.includes("new_ticket"));
  assert.equal(agentDispatches, 2);

  // Exercise the actual scheduler path: the hash must not be consumed twice.
  for (const other of store.workflows) if (other.id !== wf.id) other.enabled = false;
  writeFileSync(watchedFile, "updated payload v3", "utf8");
  await engine.tick();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(agentDispatches, 3);
  const scheduledRun = store.workflowRuns.filter(r => r.workflowId === wf.id).at(-1)!;
  assert.equal(scheduledRun.quietSkipped, undefined);
  assert.match(scheduledRun.triggerPayloadSummary ?? "", /File changed/);
  await engine.tick();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(agentDispatches, 3);

  // No local chat activity is not evidence that an external scheduled job is empty.
  const external = store.upsertWorkflow({ ...wf, id: "wf_external", triggerKind: "schedule", watchPath: undefined,
    schedule: "@every 1h", lastRunAt: new Date().toISOString(), quietWhenEmpty: true });
  const externalRun = await engine.run(external.id, { fromScheduler: true });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(externalRun.quietSkipped, undefined);
  assert.equal(agentDispatches, 4);
});

test("marketplace and designer portraits exist in shipped animated avatar set", () => {
  const supported = new Set(["atlas", "scout", "gem", "forge", "nova", "cipher"].map(name => `/avatars/${name}.png`));
  const portraits = [
    ...BOT_MARKETPLACE_TEMPLATES.map(t => t.avatar),
    ...["build a project", "analyze an excel sheet", "research on web", "reverse a binary", "draft email", "organize plans"].map(description => designBotWithArchitect({ description }).avatar),
  ];
  for (const avatar of portraits) {
    assert.ok(supported.has(avatar), `Unsupported eye rig: ${avatar}`);
    assert.ok(existsSync(join(process.cwd(), "apps/web/public", avatar)), `Missing portrait ${avatar}`);
  }
});

test("file-watch failures are bounded, visible, deduplicated, and do not erase the baseline", async () => {
  const dir = makeTempDir();
  const ws = join(dir, "ws");
  mkdirSync(ws, { recursive: true });
  const watched = join(ws, "watch.txt");
  writeFileSync(watched, "original");
  const store = new Store(join(dir, "db.json")); await store.ready;
  const agent: Agent = {
    id: "watch-agent", name: "Watch", role: "Watch", avatar: "🤖", color: "#333", provider: "openrouter", model: "test",
    instructions: "", workspacePath: ws, instructionFile: "AGENTS.md", extraArgs: [], env: {}, skills: [], mcpServers: [],
    autoApprove: false, status: "idle", pinned: false, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
  store.upsertAgent(agent);
  let calls = 0;
  const runtime = { workspaceFor: () => ws, ensureDm: () => ({ id: "conv" }), enqueueTask: async () => { calls++; throw new Error("unexpected task"); } } as unknown as ConstructorParameters<typeof WorkflowEngine>[1];
  const engine = new WorkflowEngine(store, runtime);
  const wf = store.upsertWorkflow({ id: "bounded-watch", name: "Bounded", description: "", icon: "", triggerKind: "file-watch", watchPath: "watch.txt", quietWhenEmpty: true, steps: [{ id: "done", kind: "condition", title: "End", agentId: agent.id, next: null }], enabled: true, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
  for (const other of store.workflows) if (other.id !== wf.id) other.enabled = false;
  const baseline = await engine.run(wf.id, { fromScheduler: true });
  assert.equal(baseline.quietSkipped, true);
  rmSync(watched);
  const missing = await engine.run(wf.id, { fromScheduler: true });
  assert.equal(missing.status, "failed");
  assert.equal(missing.quietSkipped, undefined);
  assert.match(missing.log[0]?.output ?? "", /could not be checked/);
  assert.equal(wf.quietSkipsCount, 1);
  await engine.tick(); await engine.tick();
  const tickFailures = store.workflowRuns.filter(r => r.workflowId === wf.id && r.status === "failed");
  assert.equal(tickFailures.length, 2, "one explicit failure and one deduplicated scheduler failure");
  writeFileSync(watched, "changed after outage");
  await engine.tick();
  await new Promise(resolve => setImmediate(resolve));
  const recovered = store.workflowRuns.filter(r => r.workflowId === wf.id).at(-1)!;
  assert.match(recovered.triggerPayloadSummary ?? "", /File changed/);
  assert.equal(recovered.status, "done");
  assert.equal(calls, 0);

  const { truncateSync } = await import("node:fs");
  truncateSync(watched, 16 * 1024 * 1024 + 1);
  const oversized = await engine.run(wf.id, { fromScheduler: true });
  assert.equal(oversized.status, "failed");
  assert.match(oversized.log[0]?.output ?? "", /16 MiB/);
  wf.watchPath = ".";
  const directory = await engine.run(wf.id, { fromScheduler: true });
  assert.equal(directory.status, "failed");
  assert.match(directory.log[0]?.output ?? "", /regular file/);
  if (process.platform === "linux" || process.platform === "darwin") {
    const { execFileSync } = await import("node:child_process");
    execFileSync("mkfifo", [join(ws, "pipe")]);
    wf.watchPath = "pipe";
    const fifo = await engine.run(wf.id, { fromScheduler: true });
    assert.equal(fifo.status, "failed");
    assert.match(fifo.log[0]?.output ?? "", /regular file/);
  }
  const outside = join(dir, "outside"); writeFileSync(outside, "secret");
  symlinkSync(outside, join(ws, "outside-link"));
  wf.watchPath = "outside-link";
  assert.equal((await engine.run(wf.id, { fromScheduler: true })).status, "failed");
  writeFileSync(join(ws, "new-watch"), "different source");
  wf.watchPath = "new-watch";
  const newBaseline = await engine.run(wf.id, { fromScheduler: true });
  assert.equal(newBaseline.quietSkipped, true, "a different watch source is baselined rather than treated as a change");
});
