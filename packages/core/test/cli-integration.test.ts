import { test } from "node:test";
import assert from "node:assert/strict";
import type { Agent } from "@opencrew/contracts";
import { CLI_INSTALL_SPECS, detectCli, findInstalledCli } from "../src/install";
import { modelsForProvider } from "../src/accounts";
import { adapterFor } from "../src/providers";
import { buildOpenCodeConfig } from "../src/providers/opencode";
import { listGeminiModels } from "../src/providers/gemini";

// These tests validate that OpenCrew can drive the real CLIs installed on this machine
// and integrate free + open-source models across CLIs.

test("detects installed CLIs and parses versions via adapters", async () => {
  for (const spec of CLI_INSTALL_SPECS) {
    const path = findInstalledCli(spec.binary);
    if (!path) {
      console.log(`skip ${spec.binary} (not installed)`);
      continue;
    }
    const detected = await detectCli(spec.binary);
    assert.equal(detected.installed, true);
    assert.ok(detected.version, `${spec.binary} version`);

    const adapterDetected = await adapterFor(spec.provider).detect();
    assert.equal(adapterDetected.installed, true);
    assert.ok(adapterDetected.version, `${spec.provider} adapter version`);
    console.log(`${spec.binary}: ${adapterDetected.version} at ${detected.path}`);
  }
});

test("opencode exposes free and open-source models via its own catalog", async () => {
  const path = findInstalledCli("opencode");
  if (!path) return;
  const { listOpenCodeModels } = await import("../src/providers/opencode");
  const models = await listOpenCodeModels();
  const free = models.filter((m) => m.free);
  assert.ok(free.length >= 10, `expected >= 10 free models, got ${free.length}`);
  assert.ok(models.every((m) => m.free === true), "expected opencode catalog to contain strictly free models");
  assert.ok(!models.some((m) => m.id.startsWith("github-copilot/")), "paid github-copilot models must not appear");
  assert.ok(models.some((m) => m.id.includes("glm")), "expected GLM models in opencode catalog");
  assert.ok(models.some((m) => m.id === "opencode/big-pickle"));
  assert.ok(models.some((m) => m.id === "opencode/deepseek-v4.1-flash-free" || m.id === "opencode/deepseek-v4-flash-free"));
  assert.ok(models.some((m) => m.id.startsWith("ollama/") && m.openSource));
  assert.ok(models.some((m) => m.id.startsWith("openrouter/") && m.free && m.openSource));
});

test("gemini lists live models and local open-weight gemma options", async () => {
  const models = await listGeminiModels();
  assert.ok(models.some((m) => m.id === "auto"));
  assert.ok(models.some((m) => m.id === "gemini-2.5-pro"));
  assert.ok(models.some((m) => m.id === "gemma-3-27b-it" && m.openSource && m.free));
});

test("free and open-source models are integrated across CLI and runtime providers", async () => {
  const openrouterModels = await modelsForProvider("openrouter");
  assert.ok(openrouterModels.length >= 8 && openrouterModels.every((m) => m.free && m.openSource));

  const ollamaModels = await modelsForProvider("ollama");
  assert.ok(ollamaModels.length >= 6 && ollamaModels.every((m) => m.free && m.openSource));

  const qwenModels = await modelsForProvider("qwen");
  assert.ok(qwenModels.some((m) => m.id === "qwen3-coder-plus" && m.free && m.openSource));

  const codexModels = await modelsForProvider("codex");
  assert.ok(codexModels.some((m) => m.id.startsWith("ollama/") && m.openSource));

  const claudeModels = await modelsForProvider("claude");
  assert.ok(claudeModels.some((m) => m.id.startsWith("ollama/") && m.openSource));
});

test("buildOpenCodeConfig configures ollama and openrouter OSS providers when selected", () => {
  const baseAgent: Agent = {
    id: "agent_test",
    name: "Test",
    role: "Engineer",
    avatar: "🤖",
    color: "#3b82f6",
    provider: "opencode",
    model: "ollama/qwen3:8b",
    instructions: "",
    workspacePath: "/tmp",
    instructionFile: "AGENTS.md",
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

  const ollamaConfig = buildOpenCodeConfig({
    agent: baseAgent,
    prompt: "hi",
    cwd: "/tmp",
    instructionFile: "AGENTS.md",
    env: {},
    mcpServers: [],
    signal: new AbortController().signal,
    onStep: () => undefined,
    onText: () => undefined,
    onUsage: () => undefined,
    onSessionId: () => undefined,
    onLog: () => undefined,
  }) as { provider?: Record<string, unknown> };
  assert.ok(ollamaConfig.provider?.ollama);

  const openrouterConfig = buildOpenCodeConfig({
    agent: { ...baseAgent, model: "openrouter/deepseek/deepseek-r1:free" },
    prompt: "hi",
    cwd: "/tmp",
    instructionFile: "AGENTS.md",
    env: { OPENROUTER_API_KEY: "or-test-key" },
    mcpServers: [],
    signal: new AbortController().signal,
    onStep: () => undefined,
    onText: () => undefined,
    onUsage: () => undefined,
    onSessionId: () => undefined,
    onLog: () => undefined,
  }) as { provider?: Record<string, unknown> };
  assert.ok(openrouterConfig.provider?.openrouter);
});

test("adapters exist for every installable CLI", () => {
  for (const spec of CLI_INSTALL_SPECS) {
    const adapter = adapterFor(spec.provider);
    assert.equal(adapter.id, spec.provider);
  }
});
