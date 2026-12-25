import { test } from "node:test";
import assert from "node:assert/strict";
import type { Agent, ProviderAccount, ProviderId } from "@opencrew/contracts";
import { BUILTIN_MODELS, defaultModelForProvider, modelsForProvider as catalogModels, PROVIDERS } from "@opencrew/contracts";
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

test("Groq, NVIDIA NIM, and Cloudflare Workers AI have token/account setup and live model discovery", async () => {
  const expected = [
    { provider: "groq" as const, apiKeyEnv: "GROQ_API_KEY", baseUrl: "https://api.groq.com/openai/v1" },
    { provider: "nvidia" as const, apiKeyEnv: "NVIDIA_API_KEY", baseUrl: "https://integrate.api.nvidia.com/v1" },
    { provider: "cloudflare" as const, apiKeyEnv: "CLOUDFLARE_API_TOKEN", baseUrl: "https://api.cloudflare.com/client/v4/accounts/cf-account-123/ai/v1" },
  ];
  const calls: { url: string; authorization: string | null }[] = [];
  for (const [index, item] of expected.entries()) {
    const descriptor = PROVIDERS.find((provider) => provider.id === item.provider);
    assert.equal(descriptor?.transport, "openai-http");
    assert.equal(descriptor?.apiKeyEnv, item.apiKeyEnv);
    assert.equal(defaultModelForProvider(item.provider), catalogModels(item.provider)[0]?.id);
    assert.ok(BUILTIN_MODELS.some((model) => model.provider === item.provider));

    const account: ProviderAccount = {
      id: `acct-${item.provider}`,
      provider: item.provider,
      label: item.provider,
      kind: "api-key",
      apiKey: `test-token-${item.provider}`,
      ...(item.provider === "cloudflare" ? { accountId: "cf-account-123" } : {}),
      priority: 0,
      status: "connected",
      createdAt: new Date(0).toISOString(),
    };
    const models = await modelsForProvider(item.provider, account, async (input, init) => {
      calls.push({ url: String(input), authorization: new Headers(init?.headers).get("authorization") });
      return new Response(JSON.stringify({ data: [{ id: `live-${item.provider}-${index}` }] }), { status: 200 });
    });
    assert.ok(models.some((model) => model.id === `live-${item.provider}-${index}`));
  }

  assert.deepEqual(calls, expected.map((item) => ({
    url: `${item.baseUrl}/models`,
    authorization: `Bearer test-token-${item.provider}`,
  })));
  assert.equal(PROVIDERS.find((provider) => provider.id === "cloudflare")?.accountIdRequired, true);
  assert.equal(PROVIDERS.find((provider) => provider.id === "cloudflare")?.accountIdEnv, "CLOUDFLARE_ACCOUNT_ID");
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

test("OpenCode runtime manifest, ACP MCP payload, and persistent opencode acp bridge work end-to-end", async () => {
  const { mkdtemp, writeFile, chmod, mkdir } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const {
    OPENCODE_PINNED_VERSION,
    OPENCODE_RELEASE_MANIFEST,
    getOpenCodeTargetAssetName,
    provisionedOpenCodePath,
    toAcpMcpServers,
    closeAllOpenCodeAcpConnections,
  } = await import("../src/providers");

  assert.equal(OPENCODE_PINNED_VERSION, "v2.4.4");
  assert.ok(OPENCODE_RELEASE_MANIFEST["linux-x64"]?.digest.startsWith("sha256:"));
  assert.equal(getOpenCodeTargetAssetName({ platform: "darwin", arch: "arm64", musl: false }), "opencode-darwin-arm64.zip");
  assert.equal(getOpenCodeTargetAssetName({ platform: "linux", arch: "x64", musl: false }), "opencode-linux-x64.tar.gz");
  assert.equal(getOpenCodeTargetAssetName({ platform: "linux", arch: "x64", musl: true }), "opencode-linux-x64-musl.tar.gz");
  assert.equal(getOpenCodeTargetAssetName({ platform: "win32", arch: "x64", musl: false }), "opencode-windows-x64.zip");
  assert.match(provisionedOpenCodePath("/tmp/oc-data"), /runtimes[\\/]opencode[\\/]v2\.4\.4[\\/]opencode/);

  const acpMcps = toAcpMcpServers([
    {
      id: "mcp_composio",
      name: "Composio Apps",
      transport: "http",
      args: [],
      url: "https://connect.composio.dev/mcp",
      headers: { "x-consumer-api-key": "ck_test_123" },
      env: {},
      enabled: true,
    },
  ]);
  assert.deepEqual(acpMcps, [
    {
      type: "http",
      name: "Composio Apps",
      url: "https://connect.composio.dev/mcp",
      headers: [{ name: "x-consumer-api-key", value: "ck_test_123" }],
    },
  ]);

  const dir = await mkdtemp(join(tmpdir(), "opencrew-oc-acp-"));
  const binDir = join(dir, "bin");
  await mkdir(binDir, { recursive: true });
  const fakeOc = join(binDir, process.platform === "win32" ? "opencode.js" : "opencode");
  await writeFile(
    fakeOc,
    `#!/usr/bin/env node
const readline = require("node:readline");
const args = process.argv.slice(2);
if (args.includes("--version")) { console.log("2.4.4"); process.exit(0); }
if (args[0] === "acp") {
  const rl = readline.createInterface({ input: process.stdin });
  let selectedModel = "opencode/big-pickle";
  rl.on("line", (line) => {
    if (!line.trim()) return;
    const msg = JSON.parse(line);
    if (msg.method === "initialize") {
      console.log(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: 1, agentCapabilities: { loadSession: true }, agentInfo: { name: "OpenCode", version: "2.4.4" } } }));
    } else if (msg.method === "session/new") {
      console.log(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { sessionId: "ses_acp_1", configOptions: [{ id: "model", options: [{ value: "opencode/glm-5.3-flash-free", name: "OpenCode/GLM-5.3-Flash Free" }] }] } }));
    } else if (msg.method === "session/set_config_option") {
      selectedModel = msg.params.value;
      console.log(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: {} }));
    } else if (msg.method === "session/prompt") {
      console.log(JSON.stringify({ jsonrpc: "2.0", method: "session/update", params: { sessionId: msg.params.sessionId, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "ACP reply via " + selectedModel } } } }));
      console.log(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { stopReason: "end_turn", usage: { inputTokens: 42, outputTokens: 12, cachedReadTokens: 0 } } }));
    }
  });
}
`,
    "utf8",
  );
  if (process.platform === "win32") {
    await writeFile(join(binDir, "opencode.cmd"), '@echo off\r\nnode "%~dp0opencode.js" %*\r\n', "utf8");
  } else {
    await chmod(fakeOc, 0o755);
  }

  const oldPath = process.env.PATH;
  const pathDelimiter = process.platform === "win32" ? ";" : ":";
  process.env.PATH = `${binDir}${pathDelimiter}${oldPath ?? ""}`;
  try {
    let streamed = "";
    let usageTokens = 0;
    const adapter = adapterFor("opencode");
    const res = await adapter.run({
      agent: {
        id: "a_acp",
        name: "Atlas",
        role: "Engineer",
        avatar: "/avatars/atlas.png",
        color: "#2563eb",
        provider: "opencode",
        model: "opencode/glm-5.3-flash-free",
        instructions: "",
        workspacePath: dir,
        skills: [],
        mcpServers: ["mcp_composio"],
        extraArgs: [],
        autoApprove: true,
        autoContinue: false,
        status: "idle",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      prompt: "Ping",
      cwd: dir,
      instructionFile: "AGENTS.md",
      env: {},
      mcpServers: [
        {
          id: "mcp_composio",
          name: "Composio Apps",
          transport: "http",
          args: [],
          url: "https://connect.composio.dev/mcp",
          headers: { "x-consumer-api-key": "ck_test_123" },
          env: {},
          enabled: true,
        },
      ],
      signal: new AbortController().signal,
      onStep: () => undefined,
      onText: (t) => {
        streamed = t;
      },
      onUsage: (u) => {
        usageTokens = u.inputTokens;
      },
      onSessionId: () => undefined,
      onLog: () => undefined,
    });
    assert.equal(res.text, "ACP reply via opencode/glm-5.3-flash-free");
    assert.equal(streamed, "ACP reply via opencode/glm-5.3-flash-free");
    assert.equal(res.sessionId, "ses_acp_1");
    assert.equal(usageTokens, 42);
  } finally {
    closeAllOpenCodeAcpConnections();
    process.env.PATH = oldPath;
  }
});
