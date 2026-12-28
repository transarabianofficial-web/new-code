import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as tls from "node:tls";
import { createHash } from "node:crypto";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import type { Agent, ProviderAccount, ProviderId } from "@opencrew/contracts";
import { BUILTIN_MODELS, defaultModelForProvider, modelsForProvider as catalogModels, PROVIDERS } from "@opencrew/contracts";
import { CLI_INSTALL_SPECS, detectCli } from "../src/install";
import { modelsForProvider } from "../src/accounts";
import {
  adapterFor,
  downloadAndVerifyOpenCodeAsset,
  getOpenCodeTargetAssetName,
  isMuslLinux,
  OPENCODE_PINNED_VERSION,
  OPENCODE_RELEASE_MANIFEST,
  provisionOpenCode,
} from "../src/providers";
import { buildOpenCodeConfig, opencodeRouteCredential, parseOpenCodeModelRoute } from "../src/providers/opencode";
import { listGeminiModels } from "../src/providers/gemini";

// These tests validate that OpenCrew can drive the real CLIs installed on this machine
// and integrate free + open-source models across CLIs.

test("detects installed CLIs and rejects present but broken candidates via adapters", async () => {
  for (const spec of CLI_INSTALL_SPECS) {
    const detected = await detectCli(spec.binary);
    if (!detected.path) {
      console.log(`skip ${spec.binary} (not installed)`);
      continue;
    }

    const adapterDetected = await adapterFor(spec.provider).detect();
    if (!detected.installed) {
      assert.equal(detected.version, undefined, `${spec.binary} must not report a version after a failed probe`);
      assert.equal(adapterDetected.installed, false, `${spec.provider} adapter must reject a non-runnable CLI`);
      assert.equal(adapterDetected.version, undefined, `${spec.provider} adapter must not report a version for a broken CLI`);
      console.log(`${spec.binary}: rejected non-runnable candidate at ${detected.path}`);
      continue;
    }

    assert.ok(detected.version, `${spec.binary} version`);
    assert.equal(adapterDetected.installed, true);
    assert.ok(adapterDetected.version, `${spec.provider} adapter version`);
    console.log(`${spec.binary}: ${adapterDetected.version} at ${detected.path}`);
  }
});

test("failed CLI wrappers cannot masquerade as installed OpenCode through the Node runtime version", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-broken-opencode-probe-"));
  const binaryPath = join(dir, process.platform === "win32" ? "opencode.cmd" : "opencode");
  const previousPath = process.env.PATH;
  const previousPathExt = process.env.PATHEXT;
  const previousDataDir = process.env.OPENCREW_DATA_DIR;

  try {
    const brokenWrapper = process.platform === "win32"
      ? ["@echo off", "echo SyntaxError 1>&2", "echo Node.js v22.22.3 1>&2", "exit /b 1"].join("\r\n")
      : ["#!/bin/sh", "echo SyntaxError 1>&2", "echo Node.js v22.22.3 1>&2", "exit 1"].join("\n");
    await writeFile(binaryPath, brokenWrapper, "utf8");
    if (process.platform !== "win32") await chmod(binaryPath, 0o755);
    if (process.platform === "win32" && !previousPathExt?.toUpperCase().includes(".CMD")) {
      process.env.PATHEXT = [previousPathExt, ".CMD"].filter(Boolean).join(";");
    }
    process.env.PATH = [dir, previousPath].filter(Boolean).join(delimiter);
    process.env.OPENCREW_DATA_DIR = join(dir, "data");

    const detected = await detectCli("opencode");
    assert.equal(detected.installed, false);
    assert.equal(detected.version, undefined);
    assert.equal(detected.path, binaryPath);

    const adapterDetected = await adapterFor("opencode").detect();
    assert.equal(adapterDetected.installed, false);
    assert.equal(adapterDetected.version, undefined);

    // Even a zero exit status cannot make Node's runtime version a CLI version when
    // the wrapper only writes it to stderr.
    const stderrOnlyWrapper = process.platform === "win32"
      ? ["@echo off", "echo Node.js v22.22.3 1>&2", "exit /b 0"].join(String.fromCharCode(13, 10))
      : ["#!/bin/sh", "echo Node.js v22.22.3 1>&2", "exit 0"].join(String.fromCharCode(10));
    await writeFile(binaryPath, stderrOnlyWrapper, "utf8");
    if (process.platform !== "win32") await chmod(binaryPath, 0o755);

    const stderrOnlyDetected = await detectCli("opencode");
    assert.equal(stderrOnlyDetected.installed, false);
    assert.equal(stderrOnlyDetected.version, undefined);
    const stderrOnlyAdapter = await adapterFor("opencode").detect();
    assert.equal(stderrOnlyAdapter.installed, false);
    assert.equal(stderrOnlyAdapter.version, undefined);
  } finally {
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
    if (previousPathExt === undefined) delete process.env.PATHEXT;
    else process.env.PATHEXT = previousPathExt;
    if (previousDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = previousDataDir;
    await rm(dir, { recursive: true, force: true });
  }
});

test("OpenCode detection skips a failing PATH wrapper and selects a later runnable CLI", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-opencode-fallback-probe-"));
  const brokenDir = join(dir, "broken");
  const workingDir = join(dir, "working");
  const binaryName = process.platform === "win32" ? "opencode.cmd" : "opencode";
  const brokenPath = join(brokenDir, binaryName);
  const workingPath = join(workingDir, binaryName);
  const previousPath = process.env.PATH;
  const previousPathExt = process.env.PATHEXT;
  const previousDataDir = process.env.OPENCREW_DATA_DIR;

  try {
    await mkdir(brokenDir, { recursive: true });
    await mkdir(workingDir, { recursive: true });
    const brokenWrapper = process.platform === "win32"
      ? ["@echo off", "echo Node.js v22.22.3 1>&2", "exit /b 1"].join("\r\n")
      : ["#!/bin/sh", "echo Node.js v22.22.3 1>&2", "exit 1"].join("\n");
    const workingWrapper = process.platform === "win32"
      ? ["@echo off", "echo OpenCode 2.4.4", "exit /b 0"].join("\r\n")
      : ["#!/bin/sh", "echo OpenCode 2.4.4"].join("\n");
    await writeFile(brokenPath, brokenWrapper, "utf8");
    await writeFile(workingPath, workingWrapper, "utf8");
    if (process.platform !== "win32") {
      await chmod(brokenPath, 0o755);
      await chmod(workingPath, 0o755);
    } else if (!previousPathExt?.toUpperCase().includes(".CMD")) {
      process.env.PATHEXT = [previousPathExt, ".CMD"].filter(Boolean).join(";");
    }
    process.env.PATH = [brokenDir, workingDir, previousPath].filter(Boolean).join(delimiter);
    process.env.OPENCREW_DATA_DIR = join(dir, "data");

    const detected = await detectCli("opencode");
    assert.equal(detected.installed, true);
    assert.equal(detected.version, OPENCODE_PINNED_VERSION.replace(/^v/, ""));
    assert.equal(detected.path, workingPath);

    const adapterDetected = await adapterFor("opencode").detect();
    assert.equal(adapterDetected.installed, true);
    assert.equal(adapterDetected.version, detected.version);
    assert.equal(adapterDetected.path, workingPath);
  } finally {
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
    if (previousPathExt === undefined) delete process.env.PATHEXT;
    else process.env.PATHEXT = previousPathExt;
    if (previousDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = previousDataDir;
    await rm(dir, { recursive: true, force: true });
  }
});

test("OpenCode catalog includes free models and supported ACP provider routes", async () => {
  const { listOpenCodeModels } = await import("../src/providers/opencode");
  const models = await listOpenCodeModels();
  const free = models.filter((m) => m.free);
  assert.ok(free.length >= 10, `expected >= 10 free models, got ${free.length}`);
  assert.ok(!models.some((m) => m.id.startsWith("github-copilot/")), "unconfigured paid providers must not be discovered from the CLI list");
  assert.ok(models.some((m) => m.id === "opencode/big-pickle"));
  assert.ok(models.some((m) => m.id === "opencode/deepseek-v4.1-flash-free" || m.id === "opencode/deepseek-v4-flash-free"));
  assert.ok(models.some((m) => m.id === "deepseek/deepseek-chat"));
  assert.ok(models.some((m) => m.id === "nvidia/meta/llama-3.3-70b-instruct"));
  assert.ok(models.some((m) => m.id === "glm/glm-4-flash"));
  assert.ok(models.some((m) => m.id === "tokenrouter/auto"));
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

test("API-key model providers have account setup and live model discovery", async () => {
  const expected = [
    { provider: "groq" as const, apiKeyEnv: "GROQ_API_KEY", baseUrl: "https://api.groq.com/openai/v1" },
    { provider: "nvidia" as const, apiKeyEnv: "NVIDIA_API_KEY", baseUrl: "https://integrate.api.nvidia.com/v1" },
    { provider: "deepseek" as const, apiKeyEnv: "DEEPSEEK_API_KEY", baseUrl: "https://api.deepseek.com" },
    { provider: "glm" as const, apiKeyEnv: "GLM_API_KEY", baseUrl: "https://open.bigmodel.cn/api/paas/v4" },
    { provider: "tokenrouter" as const, apiKeyEnv: "TOKENROUTER_API_KEY", baseUrl: "https://api.tokenrouter.io/v1" },
    { provider: "cloudflare" as const, apiKeyEnv: "CLOUDFLARE_API_TOKEN", baseUrl: "https://api.cloudflare.com/client/v4/accounts/cf-account-123/ai/v1" },
  ];
  const calls: { url: string; authorization: string | null }[] = [];
  for (const [index, item] of expected.entries()) {
    const descriptor = PROVIDERS.find((provider) => provider.id === item.provider);
    assert.equal(descriptor?.transport, "openai-http");
    assert.equal(descriptor?.apiKeyEnv, item.apiKeyEnv);
    assert.ok(catalogModels(item.provider).some((model) => model.id === defaultModelForProvider(item.provider)));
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

test("OpenCode ACP routes external providers and keeps provider API keys out of config files", () => {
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
  const buildConfig = (model: string, env: NodeJS.ProcessEnv = {}) => buildOpenCodeConfig({
    agent: { ...baseAgent, model },
    prompt: "hi",
    cwd: "/tmp",
    instructionFile: "AGENTS.md",
    env,
    mcpServers: [],
    signal: new AbortController().signal,
    onStep: () => undefined,
    onText: () => undefined,
    onUsage: () => undefined,
    onSessionId: () => undefined,
    onLog: () => undefined,
  }) as { provider?: Record<string, any> };

  const ollamaConfig = buildConfig("ollama/qwen3:8b", { OLLAMA_URL: "http://127.0.0.1:11434/v1" });
  assert.equal(ollamaConfig.provider?.ollama?.options?.baseURL, "http://127.0.0.1:11434/v1");

  const routes = [
    { model: "openrouter/deepseek/deepseek-r1:free", provider: "openrouter", envName: "OPENROUTER_API_KEY", secret: "or-test-key" },
    { model: "deepseek/deepseek-chat", provider: "deepseek", envName: "DEEPSEEK_API_KEY", secret: "ds-test-key" },
    { model: "nvidia/meta/llama-3.3-70b-instruct", provider: "nvidia", envName: "NVIDIA_API_KEY", secret: "nv-test-key" },
    { model: "glm/glm-4-flash", provider: "glm", envName: "GLM_API_KEY", secret: "glm-test-key" },
    { model: "tokenrouter/z-ai/glm-5.3-free", provider: "tokenrouter", envName: "TOKENROUTER_API_KEY", secret: "tr-test-key" },
  ];
  for (const route of routes) {
    const config = buildConfig(route.model, { [route.envName]: route.secret });
    const providerConfig = config.provider?.[route.provider];
    assert.equal(providerConfig?.options?.apiKey, `{env:${route.envName}}`);
    assert.doesNotMatch(JSON.stringify(config), new RegExp(route.secret));
  }

  const nvidia = buildConfig("nvidia/meta/llama-3.3-70b-instruct").provider?.nvidia;
  assert.equal(nvidia?.options?.baseURL, "https://integrate.api.nvidia.com/v1");
  const glm = buildConfig("glm/glm-4-flash").provider?.glm;
  assert.equal(glm?.options?.baseURL, "https://open.bigmodel.cn/api/paas/v4");
  const tokenrouter = buildConfig("tokenrouter/auto", { TOKENROUTER_BASE_URL: "https://router.example/v1" }).provider?.tokenrouter;
  assert.equal(tokenrouter?.options?.baseURL, "https://router.example/v1");

  assert.deepEqual(parseOpenCodeModelRoute("nvidia/deepseek-ai/deepseek-r1"), {
    provider: "nvidia",
    model: "deepseek-ai/deepseek-r1",
  });
  assert.equal(parseOpenCodeModelRoute("opencode/big-pickle"), undefined);
  assert.deepEqual(opencodeRouteCredential("nvidia/meta/llama-3.3-70b-instruct", " nvapi-test-key "), {
    envName: "NVIDIA_API_KEY",
    value: "nvapi-test-key",
  });
  assert.deepEqual(opencodeRouteCredential("deepseek/deepseek-chat", "ds-test-key"), {
    envName: "DEEPSEEK_API_KEY",
    value: "ds-test-key",
  });
  assert.equal(opencodeRouteCredential("glm/glm-4-flash", "••••masked"), undefined);
  assert.equal(opencodeRouteCredential("ollama/qwen3:8b", "unused"), undefined);
});

test("adapters exist for every installable CLI", () => {
  for (const spec of CLI_INSTALL_SPECS) {
    const adapter = adapterFor(spec.provider);
    assert.equal(adapter.id, spec.provider);
  }
});

test("OpenCode release download falls back to curl and still verifies the SHA-256 digest", { skip: process.platform === "win32" }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-opencode-download-"));
  const curlDir = join(dir, "bin");
  const archivePath = join(dir, "opencode-fixture.tar.gz");
  const payload = Buffer.from("fixture OpenCode release archive bytes");
  const expectedDigest = `sha256:${createHash("sha256").update(payload).digest("hex")}`;
  const curlPath = join(curlDir, "curl");
  const previousFetch = globalThis.fetch;
  const previousPath = process.env.PATH;

  try {
    await mkdir(curlDir, { recursive: true });
    await writeFile(curlPath, [
      "#!/usr/bin/env node",
      'const fs = require("node:fs");',
      'const outputIndex = process.argv.indexOf("--output");',
      "if (outputIndex < 0) process.exit(2);",
      `fs.writeFileSync(process.argv[outputIndex + 1], Buffer.from(${JSON.stringify(payload.toString("base64"))}, "base64"));`,
      "",
    ].join("\n"), "utf8");
    await chmod(curlPath, 0o755);
    process.env.PATH = [curlDir, previousPath].filter(Boolean).join(delimiter);
    globalThis.fetch = (async () => {
      const cause = Object.assign(new Error("unable to verify the first certificate"), {
        code: "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
      });
      throw new TypeError("fetch failed", { cause });
    }) as typeof fetch;

    const progress: string[] = [];
    const actualDigest = await downloadAndVerifyOpenCodeAsset({
      name: "opencode-fixture.tar.gz",
      url: "https://github.com/anomalyco/opencode/releases/download/v2.4.4/opencode-fixture.tar.gz",
      digest: expectedDigest,
    }, archivePath, { onProgress: (info) => progress.push(info.message) });

    assert.equal(actualDigest, expectedDigest);
    assert.deepEqual(await readFile(archivePath), payload);
    if (typeof tls.getCACertificates === "function") {
      const activeTrust = new Set(tls.getCACertificates("default"));
      assert.ok(tls.getCACertificates("system").every((certificate) => activeTrust.has(certificate)));
    }
    assert.ok(progress.some((message) => message.includes("retrying with system curl")));
  } finally {
    globalThis.fetch = previousFetch;
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
    await rm(dir, { recursive: true, force: true });
  }
});

test("OpenCode download reports the CDN/proxy action when both secure transports fail", { skip: process.platform === "win32" }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-opencode-network-error-"));
  const curlDir = join(dir, "bin");
  const previousFetch = globalThis.fetch;
  const previousPath = process.env.PATH;

  try {
    await mkdir(curlDir, { recursive: true });
    const curlPath = join(curlDir, "curl");
    await writeFile(curlPath, [
      "#!/usr/bin/env node",
      'console.error("curl: (35) OpenSSL SSL_connect: SSL_ERROR_SYSCALL in connection to release-assets.githubusercontent.com:443");',
      "process.exit(35);",
      "",
    ].join("\n"), "utf8");
    await chmod(curlPath, 0o755);
    process.env.PATH = [curlDir, previousPath].filter(Boolean).join(delimiter);
    globalThis.fetch = (async () => {
      const cause = Object.assign(new Error("unable to verify the first certificate"), {
        code: "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
      });
      throw new TypeError("fetch failed", { cause });
    }) as typeof fetch;

    await assert.rejects(downloadAndVerifyOpenCodeAsset({
      name: "opencode-fixture.tar.gz",
      url: "https://github.com/anomalyco/opencode/releases/download/v2.4.4/opencode-fixture.tar.gz",
      digest: `sha256:${"0".repeat(64)}`,
    }, join(dir, "archive.tar.gz")), /release-assets\.githubusercontent\.com[\s\S]*HTTPS_PROXY/);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
    await rm(dir, { recursive: true, force: true });
  }
});

test("OpenCode release downloader rejects an archive with the wrong SHA-256 digest", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-opencode-digest-"));
  const archivePath = join(dir, "opencode-fixture.tar.gz");
  const payload = Buffer.from("tampered release archive bytes");
  const previousFetch = globalThis.fetch;

  try {
    globalThis.fetch = (async () => new Response(payload)) as typeof fetch;
    await assert.rejects(downloadAndVerifyOpenCodeAsset({
      name: "opencode-fixture.tar.gz",
      url: "https://github.com/anomalyco/opencode/releases/download/v2.4.4/opencode-fixture.tar.gz",
      digest: "sha256:" + "0".repeat(64),
    }, archivePath), /OpenCode SHA-256 mismatch/);
  } finally {
    globalThis.fetch = previousFetch;
    await rm(dir, { recursive: true, force: true });
  }
});

test("pinned v2.4.4 provisioner completes install after Node HTTPS fails and curl fallback succeeds", {
  skip: process.platform !== "linux" || process.arch !== "x64" || isMuslLinux(),
}, async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-opencode-provision-"));
  const fixtureDir = join(dir, "fixture");
  const curlDir = join(dir, "bin");
  const archiveSource = join(dir, "fixture.tar.gz");
  const version = OPENCODE_PINNED_VERSION;
  const assetName = getOpenCodeTargetAssetName({ platform: "linux", arch: "x64", musl: false });
  const originalAsset = OPENCODE_RELEASE_MANIFEST["linux-x64"]!;
  const previousFetch = globalThis.fetch;
  const previousPath = process.env.PATH;

  try {
    await mkdir(fixtureDir, { recursive: true });
    await mkdir(curlDir, { recursive: true });
    const fixtureBinary = join(fixtureDir, "opencode");
    await writeFile(fixtureBinary, `#!/bin/sh\nprintf 'OpenCode ${version.replace(/^v/, "")}\\n'\n`, "utf8");
    await chmod(fixtureBinary, 0o755);
    execFileSync("tar", ["-czf", archiveSource, "-C", fixtureDir, "opencode"], { stdio: "ignore" });
    const archiveBytes = await readFile(archiveSource);
    const digest = `sha256:${createHash("sha256").update(archiveBytes).digest("hex")}`;
    const curlPath = join(curlDir, "curl");
    await writeFile(curlPath, [
      "#!/usr/bin/env node",
      'const fs = require("node:fs");',
      'const outputIndex = process.argv.indexOf("--output");',
      "if (outputIndex < 0) process.exit(2);",
      `fs.writeFileSync(process.argv[outputIndex + 1], Buffer.from(${JSON.stringify(archiveBytes.toString("base64"))}, "base64"));`,
      "",
    ].join("\n"), "utf8");
    await chmod(curlPath, 0o755);

    OPENCODE_RELEASE_MANIFEST["linux-x64"] = {
      ...originalAsset,
      name: assetName,
      url: "https://github.com/anomalyco/opencode/releases/download/v2.4.4/opencode-linux-x64.tar.gz",
      digest,
    };
    process.env.PATH = [curlDir, previousPath].filter(Boolean).join(delimiter);
    globalThis.fetch = (async () => {
      const cause = Object.assign(new Error("unable to verify the first certificate"), {
        code: "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
      });
      throw new TypeError("fetch failed", { cause });
    }) as typeof fetch;

    const progress: string[] = [];
    const result = await provisionOpenCode({
      dataDir: join(dir, "data"),
      version,
      force: true,
      onProgress: (info) => progress.push(info.message),
    });
    assert.equal(result.version, version.replace(/^v/, ""));
    assert.equal(execFileSync(result.binPath, ["--version"], { encoding: "utf8" }).trim(), `OpenCode ${version.replace(/^v/, "")}`);
    assert.ok(progress.some((message) => message.includes("retrying with system curl")));
    assert.ok(progress.some((message) => message.includes("verified & ready")));
  } finally {
    OPENCODE_RELEASE_MANIFEST["linux-x64"] = originalAsset;
    globalThis.fetch = previousFetch;
    if (previousPath === undefined) delete process.env.PATH;
    else process.env.PATH = previousPath;
    await rm(dir, { recursive: true, force: true });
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
    getOpenCodeAcpConnection,
    resolveAcpPermissionOutcome,
  } = await import("../src/providers");

  assert.equal(OPENCODE_PINNED_VERSION, "v2.4.4");
  assert.equal(
    OPENCODE_RELEASE_MANIFEST["linux-x64"]?.digest,
    "sha256:c70a43cb2fbbf9724aaba2c7fa47124f5af434f382083fab01508e08ed51c93c",
  );
  assert.equal(getOpenCodeTargetAssetName({ platform: "darwin", arch: "arm64", musl: false }), "opencode-darwin-arm64.zip");
  assert.equal(getOpenCodeTargetAssetName({ platform: "linux", arch: "x64", musl: false }), "opencode-linux-x64.tar.gz");
  assert.equal(getOpenCodeTargetAssetName({ platform: "linux", arch: "x64", musl: true }), "opencode-linux-x64-musl.tar.gz");
  assert.equal(getOpenCodeTargetAssetName({ platform: "win32", arch: "x64", musl: false }), "opencode-windows-x64.zip");
  assert.match(provisionedOpenCodePath("/tmp/oc-data"), /runtimes[\\/]opencode[\\/]v2\.4\.4[\\/]opencode/);
  assert.deepEqual(resolveAcpPermissionOutcome([
    { optionId: "reject", kind: "reject_once" },
    { optionId: "allow-always", kind: "allow_always" },
    { optionId: "allow-once", kind: "allow_once" },
  ], true), { outcome: "selected", optionId: "allow-once" });
  assert.deepEqual(resolveAcpPermissionOutcome([
    { optionId: "allow", kind: "allow_once" },
    { optionId: "reject-always", kind: "reject_always" },
    { optionId: "reject-once", kind: "reject_once" },
  ], false), { outcome: "selected", optionId: "reject-once" });
  assert.deepEqual(resolveAcpPermissionOutcome([{ optionId: "allow", kind: "allow_once" }], false), { outcome: "cancelled" });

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
const fs = require("node:fs");
const args = process.argv.slice(2);
if (args.includes("--version")) { console.log("2.4.4"); process.exit(0); }
if (args[0] === "acp") {
  const rl = readline.createInterface({ input: process.stdin });
  let selectedModel = "opencode/big-pickle";
  let promptRequestId;
  rl.on("line", (line) => {
    if (!line.trim()) return;
    const msg = JSON.parse(line);
    if (msg.id === 900 && msg.result) {
      const config = JSON.parse(fs.readFileSync(process.env.OPENCODE_CONFIG, "utf8"));
      const configKey = config.provider?.nvidia?.options?.apiKey;
      const keyWasPersisted = JSON.stringify(config).includes(process.env.NVIDIA_API_KEY);
      const reply = "ACP reply via " + selectedModel + " key=" + (process.env.NVIDIA_API_KEY || "missing") + " ref=" + configKey + " secretOnDisk=" + keyWasPersisted + " permission=" + JSON.stringify(msg.result.outcome);
      console.log(JSON.stringify({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "ses_acp_1", update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: reply } } } }));
      console.log(JSON.stringify({ jsonrpc: "2.0", id: promptRequestId, result: { stopReason: "end_turn", usage: { inputTokens: 42, outputTokens: 12, cachedReadTokens: 0 } } }));
    } else if (msg.method === "initialize") {
      console.log(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: 1, agentCapabilities: { loadSession: true }, agentInfo: { name: "OpenCode", version: "2.4.4" } } }));
    } else if (msg.method === "session/new") {
      console.log(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { sessionId: "ses_acp_1", configOptions: [{ id: "model", options: [{ value: "nvidia/meta/llama-3.3-70b-instruct", name: "NVIDIA NIM Llama 3.3 70B" }] }] } }));
    } else if (msg.method === "session/set_config_option") {
      selectedModel = msg.params.value;
      console.log(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: {} }));
    } else if (msg.method === "session/cancel") {
      console.log(JSON.stringify({ jsonrpc: "2.0", id: promptRequestId, result: { stopReason: "cancelled" } }));
    } else if (msg.method === "session/prompt") {
      promptRequestId = msg.id;
      if (msg.params.prompt?.[0]?.text === "cancel-test") {
        console.log(JSON.stringify({ jsonrpc: "2.0", method: "session/update", params: { sessionId: msg.params.sessionId, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "partial before cancel" } } } }));
      } else {
        console.log(JSON.stringify({ jsonrpc: "2.0", id: 900, method: "session/request_permission", params: { sessionId: msg.params.sessionId, options: [{ optionId: "reject-option", kind: "reject_once" }, { optionId: "allow-option", kind: "allow_once" }, { optionId: "allow-always-option", kind: "allow_always" }] } }));
      }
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
  const oldDataDir = process.env.OPENCREW_DATA_DIR;
  const pathDelimiter = process.platform === "win32" ? ";" : ":";
  process.env.PATH = `${binDir}${pathDelimiter}${oldPath ?? ""}`;
  process.env.OPENCREW_DATA_DIR = dir;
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
        model: "nvidia/meta/llama-3.3-70b-instruct",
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
      env: { NVIDIA_API_KEY: "nvapi-acp-test-key" },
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
    const expectedAllowReply = "ACP reply via nvidia/meta/llama-3.3-70b-instruct key=nvapi-acp-test-key ref={env:NVIDIA_API_KEY} secretOnDisk=false permission={\"outcome\":\"selected\",\"optionId\":\"allow-option\"}";
    assert.equal(res.text, expectedAllowReply);
    assert.equal(streamed, expectedAllowReply);
    assert.equal(res.sessionId, "ses_acp_1");
    assert.equal(usageTokens, 42);

    const cancelController = new AbortController();
    let cancelStream = "";
    const cancelled = await adapter.run({
      agent: {
        id: "a_acp",
        name: "Atlas",
        role: "Engineer",
        avatar: "/avatars/atlas.png",
        color: "#2563eb",
        provider: "opencode",
        model: "nvidia/meta/llama-3.3-70b-instruct",
        instructions: "",
        workspacePath: dir,
        skills: [],
        mcpServers: [],
        extraArgs: [],
        autoApprove: true,
        status: "idle",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      prompt: "cancel-test",
      cwd: dir,
      instructionFile: "AGENTS.md",
      env: { NVIDIA_API_KEY: "nvapi-acp-test-key" },
      mcpServers: [],
      signal: cancelController.signal,
      onStep: () => undefined,
      onText: (text) => {
        cancelStream = text;
        cancelController.abort();
      },
      onUsage: () => undefined,
      onSessionId: () => undefined,
      onLog: () => undefined,
    });
    assert.equal(cancelled.text, "partial before cancel");
    assert.equal(cancelStream, "partial before cancel");
    assert.equal(cancelled.stopReason, "cancelled");

    const oldNvidiaApiKey = process.env.NVIDIA_API_KEY;
    delete process.env.NVIDIA_API_KEY;
    try {
      const [{ AgentRuntime }, { Store }] = await Promise.all([
        import("../src/runtime"),
        import("../src/store"),
      ]);
      const store = new Store(join(dir, "runtime-store.json"));
      await store.ready;
      store.upsertAccount({
        id: "acct_nvidia_runtime_test",
        provider: "nvidia",
        label: "NVIDIA test key",
        kind: "api-key",
        apiKey: "nvapi-runtime-test-key",
        priority: 0,
        status: "connected",
        createdAt: new Date().toISOString(),
      });
      const runtime = new AgentRuntime(store);
      const runtimeAgent: Agent = {
        id: "a_acp",
        name: "Atlas",
        role: "Engineer",
        avatar: "/avatars/atlas.png",
        color: "#2563eb",
        provider: "opencode",
        model: "nvidia/meta/llama-3.3-70b-instruct",
        instructions: "",
        workspacePath: dir,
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
      const runtimeTask = {
        id: "task_acp_runtime",
        agentId: runtimeAgent.id,
        conversationId: "conv_acp_runtime",
        title: "ACP runtime credential test",
        prompt: "Ping",
        status: "queued" as const,
        priority: 0,
        createdAt: new Date().toISOString(),
        continuations: 0,
        noProgressTurns: 0,
      };
      const runtimeReply = {
        id: "msg_acp_runtime",
        conversationId: runtimeTask.conversationId,
        role: "agent" as const,
        authorId: runtimeAgent.id,
        authorName: runtimeAgent.name,
        text: "",
        steps: [],
        attachments: [],
        queued: false,
        createdAt: new Date().toISOString(),
        reactions: {},
      };
      const runtimeResult = await runtime.executeTurn(
        runtimeAgent,
        runtimeTask,
        runtimeReply,
        dir,
        undefined,
        new AbortController().signal,
      );
      const expectedDenyReply = "ACP reply via nvidia/meta/llama-3.3-70b-instruct key=nvapi-runtime-test-key ref={env:NVIDIA_API_KEY} secretOnDisk=false permission={\"outcome\":\"selected\",\"optionId\":\"reject-option\"}";
      assert.equal(runtimeResult.text, expectedDenyReply);
      assert.equal(runtimeReply.text, expectedDenyReply);

      const previousConnection = getOpenCodeAcpConnection({
        binary: fakeOc,
        cwd: dir,
        configPath: join(dir, "previous-opencode.json"),
        configHash: "credential-a",
        env: { NVIDIA_API_KEY: "credential-a" },
      });
      await previousConnection.ensureReady();
      assert.equal(previousConnection.alive, true);
      const replacementConnection = getOpenCodeAcpConnection({
        binary: fakeOc,
        cwd: dir,
        configPath: join(dir, "replacement-opencode.json"),
        configHash: "credential-a",
        env: { NVIDIA_API_KEY: "credential-b" },
      });
      assert.notEqual(replacementConnection, previousConnection);
      assert.equal(previousConnection.alive, false, "changing the generated config path retires the prior workspace worker");
      await replacementConnection.ensureReady();
      assert.equal(replacementConnection.alive, true);
    } finally {
      if (oldNvidiaApiKey === undefined) delete process.env.NVIDIA_API_KEY;
      else process.env.NVIDIA_API_KEY = oldNvidiaApiKey;
    }
  } finally {
    closeAllOpenCodeAcpConnections();
    process.env.PATH = oldPath;
    if (oldDataDir === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = oldDataDir;
  }
});
