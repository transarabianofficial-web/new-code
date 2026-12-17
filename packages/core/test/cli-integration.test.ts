import assert from "node:assert/strict";
import http from "node:http";
import { test } from "node:test";
import type { Agent, ProviderAccount, ProviderId } from "@opencrew/contracts";
import { BUILTIN_MODELS, defaultModelForProvider, modelsForProvider as catalogModelsForProvider, PROVIDERS, providerDescriptor } from "@opencrew/contracts";
import { CLI_INSTALL_SPECS, detectCli, findInstalledCli } from "../src/install";
import { AccountPool, modelsForProvider as listProviderModels } from "../src/accounts";
import type { Store } from "../src/store";
import { adapterFor, isCliProvider } from "../src/providers";
import { listGeminiModels } from "../src/providers/gemini";
import type { RunContext } from "../src/providers/types";

// Live CLI checks are opportunistic; HTTP adapter behavior is tested against a local mock.

test("detects installed supported CLIs and parses versions via their adapters", async () => {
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
  }
});

test("Gemini model listing includes curated and open-weight Gemma choices", async () => {
  const models = await listGeminiModels();
  assert.ok(models.some((m) => m.id === "auto"));
  assert.ok(models.some((m) => m.id === "gemini-2.5-pro"));
  assert.ok(models.some((m) => m.id === "gemma-3-27b-it" && m.openSource && m.free));
});

test("catalog spans free/open-weight hosted and local models plus paid first-party APIs", () => {
  assert.ok(PROVIDERS.length >= 15, `expected broad provider coverage, got ${PROVIDERS.length}`);
  assert.ok(BUILTIN_MODELS.length >= 40, `expected broad model coverage, got ${BUILTIN_MODELS.length}`);

  const hostedFree = catalogModelsForProvider("openrouter");
  assert.ok(hostedFree.length >= 8 && hostedFree.every((m) => m.free && m.openSource));
  assert.ok(hostedFree.some((m) => m.id === "deepseek/deepseek-r1:free"));
  assert.ok(catalogModelsForProvider("nvidia").some((m) => m.openSource));
  assert.ok(catalogModelsForProvider("ollama").length >= 6 && catalogModelsForProvider("ollama").every((m) => m.free && m.openSource));
  assert.ok(catalogModelsForProvider("lmstudio").every((m) => m.free && m.openSource));
  assert.ok(catalogModelsForProvider("openai").some((m) => m.id === "gpt-4.1-mini" && m.free !== true));
  assert.ok(catalogModelsForProvider("anthropic-api").some((m) => m.id.includes("claude-sonnet")));
  assert.ok(catalogModelsForProvider("gemini-api").some((m) => m.id === "gemini-4-hydrogen" && m.free));
  assert.equal(defaultModelForProvider("gemini-api"), "gemini-4-hydrogen");
  const groqModel = catalogModelsForProvider("groq").find((m) => m.id === "openai/gpt-oss-20b");
  assert.equal(groqModel?.free, false);
  assert.equal(groqModel?.openSource, true);
  assert.equal(defaultModelForProvider("groq"), "openai/gpt-oss-20b");
  assert.equal(providerDescriptor("groq").apiBaseUrl, "https://api.groq.com/openai/v1");
  assert.equal(providerDescriptor("groq").apiKeyEnv, "GROQ_API_KEY");

  for (const provider of ["openrouter", "nvidia", "groq", "deepseek", "glm", "openai", "anthropic-api", "gemini-api", "ollama", "lmstudio", "openai-compatible"] as ProviderId[]) {
    const descriptor = providerDescriptor(provider);
    assert.ok(descriptor.transport === "openai-http" || descriptor.transport === "anthropic-http", provider);
    assert.equal(adapterFor(provider).id, provider);
    assert.equal(isCliProvider(provider), false);
  }
});

test("local Ollama and other OpenAI-compatible servers connect by account URL without an API key", async () => {
  const authorization: string[] = [];
  const server = http.createServer((req, res) => {
    if (req.method === "GET" && req.url === "/v1/models") {
      authorization.push(String(req.headers.authorization ?? ""));
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "mock/local-coder" }] }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  const endpoint = `http://127.0.0.1:${port}/v1`;
  const accounts: ProviderAccount[] = [
    {
      id: "ollama-local-account", provider: "ollama", label: "Local Ollama", kind: "none",
      baseUrl: endpoint, priority: 0, status: "unknown", createdAt: new Date().toISOString(),
    },
    {
      id: "custom-local-account", provider: "openai-compatible", label: "Local OpenAI-compatible server", kind: "api-key",
      baseUrl: endpoint, priority: 0, status: "unknown", createdAt: new Date().toISOString(),
    },
  ];
  const fakeStore = {
    accounts,
    upsertAccount: (updated: ProviderAccount) => {
      const existing = accounts.find((account) => account.id === updated.id);
      if (existing) Object.assign(existing, updated);
      else accounts.push(updated);
      return updated;
    },
  } as unknown as Store;
  const previousOpenAiApiKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "global-openai-key-must-not-leak";

  try {
    const ollamaModels = await listProviderModels("ollama", accounts[0]);
    assert.ok(ollamaModels.some((model) => model.id === "mock/local-coder" && model.free && model.openSource));
    const customModels = await listProviderModels("openai-compatible", accounts[1]);
    assert.ok(customModels.some((model) => model.id === "mock/local-coder"));

    await new AccountPool(fakeStore).refreshStatuses();
    assert.equal(accounts[0]?.status, "connected");
    assert.equal(accounts[1]?.status, "connected");
    assert.ok(authorization.length >= 4 && authorization.every((header) => header === ""));
  } finally {
    if (previousOpenAiApiKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previousOpenAiApiKey;
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("Groq hosted API discovers models with its provider account key", async () => {
  const authorization: string[] = [];
  const server = http.createServer((req, res) => {
    if (req.method === "GET" && req.url === "/v1/models") {
      authorization.push(String(req.headers.authorization ?? ""));
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: [
        { id: "openai/gpt-oss-20b" },
        { id: "groq/chat-test-model" },
        { id: "whisper-large-v3" },
        { id: "canopylabs/orpheus-v1-english" },
        { id: "meta-llama/llama-prompt-guard-2-22m" },
      ] }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  const account: ProviderAccount = {
    id: "groq-test-account",
    provider: "groq",
    label: "Groq test account",
    kind: "api-key",
    apiKey: "test-only-groq-key",
    baseUrl: `http://127.0.0.1:${port}/v1`,
    priority: 0,
    status: "connected",
    createdAt: new Date().toISOString(),
  };
  try {
    const models = await listProviderModels("groq", account);
    assert.ok(models.some((model) => model.id === "groq/chat-test-model"));
    assert.ok(!models.some((model) => /whisper|orpheus|prompt.?guard/i.test(model.id)));
    assert.deepEqual(authorization, ["Bearer test-only-groq-key"]);

    const status = await adapterFor("groq", { account }).detect();
    assert.equal(status.installed, true);
    assert.deepEqual(authorization, ["Bearer test-only-groq-key", "Bearer test-only-groq-key"]);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("native OpenAI-compatible adapter discovers models and streams a completion with its account key", async () => {
  let authOnModels = "";
  let authOnCompletion = "";
  let completionBody: Record<string, unknown> | undefined;
  const server = http.createServer((req, res) => {
    if (req.method === "GET" && req.url === "/v1/models") {
      authOnModels = String(req.headers.authorization ?? "");
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "mock/local-coder" }] }));
      return;
    }
    if (req.method === "POST" && req.url === "/v1/chat/completions") {
      authOnCompletion = String(req.headers.authorization ?? "");
      let body = "";
      req.on("data", (chunk) => { body += String(chunk); });
      req.on("end", () => {
        completionBody = JSON.parse(body) as Record<string, unknown>;
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.end([
          `data: ${JSON.stringify({ choices: [{ delta: { content: "Native " } }] })}`,
          "",
          `data: ${JSON.stringify({ choices: [{ delta: { content: "adapter works" } }], usage: { prompt_tokens: 18, completion_tokens: 4 } })}`,
          "",
          "data: [DONE]",
          "",
        ].join("\n"));
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  const account: ProviderAccount = {
    id: "mock-compatible-account",
    provider: "openai-compatible",
    label: "Local mock endpoint",
    kind: "api-key",
    apiKey: "test-only-key",
    baseUrl: `http://127.0.0.1:${port}/v1`,
    priority: 0,
    status: "connected",
    createdAt: new Date().toISOString(),
  };
  try {
    const listed = await listProviderModels("openai-compatible", account);
    assert.ok(listed.some((model) => model.id === "mock/local-coder"));
    assert.equal(authOnModels, "Bearer test-only-key");

    let streamed = "";
    let usageInput = 0;
    const agent = {
      id: "mock-agent", name: "Mock", role: "Tester", provider: "openai-compatible", model: "mock/local-coder",
      instructions: "Be concise.", extraArgs: [], env: {}, autoApprove: false,
    } as Agent;
    const context = {
      agent,
      prompt: "Say hello",
      cwd: process.cwd(),
      instructionFile: "AGENTS.md",
      env: {},
      mcpServers: [],
      signal: new AbortController().signal,
      onStep: () => undefined,
      onText: (value: string) => { streamed = value; },
      onUsage: (usage) => { usageInput = usage.inputTokens; },
      onSessionId: () => undefined,
      onLog: () => undefined,
    } as RunContext;
    const result = await adapterFor("openai-compatible", { account }).run(context);
    assert.equal(result.text, "Native adapter works");
    assert.equal(streamed, result.text);
    assert.equal(result.usage?.inputTokens, 18);
    assert.equal(usageInput, 18);
    assert.equal(authOnCompletion, "Bearer test-only-key");
    assert.equal(completionBody?.model, "mock/local-coder");
    assert.deepEqual(completionBody?.messages, [
      { role: "system", content: "Be concise." },
      { role: "user", content: "Say hello" },
    ]);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("adapters exist for every installable CLI", () => {
  for (const spec of CLI_INSTALL_SPECS) assert.equal(adapterFor(spec.provider).id, spec.provider);
  for (const spec of CLI_INSTALL_SPECS) assert.equal(isCliProvider(spec.provider), true);
});
