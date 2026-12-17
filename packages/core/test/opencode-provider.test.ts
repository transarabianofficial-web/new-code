import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { tmpdir } from "node:os";
import { test } from "node:test";
import type { Agent, McpServer } from "@opencrew/contracts";
import {
  DEFAULT_SETTINGS,
  contextWindowForModel,
  defaultModelForProvider,
  modelsForProvider as catalogModelsForProvider,
  PROVIDERS,
  providerDescriptor,
} from "@opencrew/contracts";
import { CLI_INSTALL_SPECS } from "../src/install";
import { openCodeAuthPath, openCodeLoggedIn } from "../src/providers/opencode";
import { providerSupportsNativeMcp } from "../src/sofa";
import {
  adapterFor,
  buildOpenCodeConfig,
  closeAllOpenCodeAcpConnections,
  getOpenCodeTargetAssetName,
  isCliProvider,
  OPENCODE_PINNED_VERSION,
  OPENCODE_RELEASE_MANIFEST,
  provisionedOpenCodePath,
  toAcpMcpServers,
} from "../src/providers";
import type { RunContext } from "../src/providers/types";

test("OpenCode is the default while OpenRouter and NVIDIA remain additional free-model API providers", () => {
  assert.equal(DEFAULT_SETTINGS.defaultProvider, "opencode");
  assert.equal(DEFAULT_SETTINGS.defaultModel, "opencode/big-pickle");
  assert.equal(defaultModelForProvider("opencode"), DEFAULT_SETTINGS.defaultModel);
  assert.equal(contextWindowForModel("opencode", "opencode/big-pickle"), 200_000);

  const opencode = providerDescriptor("opencode");
  assert.equal(opencode.name, "OpenCode");
  assert.equal(opencode.transport, "cli-json");
  assert.equal(opencode.authKind, "none");
  assert.ok(PROVIDERS.some((provider) => provider.id === "opencode"));
  assert.ok(catalogModelsForProvider("opencode").length >= 10);
  assert.ok(catalogModelsForProvider("opencode").some((model) => model.id === "opencode/big-pickle" && model.free));
  assert.ok(catalogModelsForProvider("opencode").every((model) => model.free === true), "the OpenCode catalog must remain free-only");
  assert.equal(adapterFor("opencode").id, "opencode");
  assert.equal(isCliProvider("opencode"), true);
  assert.equal(providerSupportsNativeMcp("opencode"), true);
  assert.ok(CLI_INSTALL_SPECS.some((spec) => spec.provider === "opencode"));

  for (const provider of ["openrouter", "nvidia"] as const) {
    const descriptor = providerDescriptor(provider);
    assert.equal(descriptor.transport, "openai-http");
    assert.equal(descriptor.authKind, "api-key");
    assert.ok(PROVIDERS.some((entry) => entry.id === provider));
    assert.ok(catalogModelsForProvider(provider).some((model) => model.free), `${provider} should keep free API models available`);
  }
  assert.equal(defaultModelForProvider("openrouter"), "deepseek/deepseek-r1:free");
  assert.equal(defaultModelForProvider("nvidia"), "meta/llama-3.3-70b-instruct");
});

test("OpenCode account discovery reads auth.json as a boolean without returning credentials", async () => {
  const root = await mkdtemp(join(tmpdir(), "opencrew-opencode-account-"));
  const previousHome = process.env.HOME;
  const previousUserProfile = process.env.USERPROFILE;
  try {
    process.env.HOME = root;
    process.env.USERPROFILE = root;
    const authPath = openCodeAuthPath();
    await mkdir(join(root, ".local", "share", "opencode"), { recursive: true, mode: 0o700 });
    await writeFile(authPath, JSON.stringify({ openai: { type: "oauth", access: "fixture-secret" } }), { mode: 0o600 });
    assert.equal(await openCodeLoggedIn(), true);
    await writeFile(authPath, "{}", { mode: 0o600 });
    assert.equal(await openCodeLoggedIn(), false);
    await writeFile(authPath, "not-json", { mode: 0o600 });
    assert.equal(await openCodeLoggedIn(), false);
  } finally {
    if (previousHome === undefined) delete process.env.HOME;
    else process.env.HOME = previousHome;
    if (previousUserProfile === undefined) delete process.env.USERPROFILE;
    else process.env.USERPROFILE = previousUserProfile;
    await rm(root, { recursive: true, force: true });
  }
});

test("OpenCode config bridges hosted/local models and removes control credentials from MCP payloads", () => {
  const agent = {
    id: "agent_opencode_config_test",
    name: "OpenCode Config Test",
    provider: "opencode",
    model: "ollama/qwen3:8b",
    mcpServers: ["mcp_browser", "mcp_sofa"],
  } as Agent;
  const browser: McpServer = {
    id: "mcp_browser",
    name: "Browser",
    transport: "stdio",
    command: "node",
    args: ["browser-mcp.js"],
    env: {
      OPENCREW_BROWSER_TOKEN: "browser-master-secret",
      OPENCREW_CONTROL_TOKEN_SCOPED: "scoped-secret",
      BROWSER_ENDPOINT: "http://127.0.0.1:4777",
    },
    enabled: true,
  };
  const sofa: McpServer = {
    id: "mcp_sofa",
    name: "SOFA",
    transport: "http",
    args: [],
    url: "https://agents.stackoverflow.com/mcp",
    headers: { Authorization: "Bearer sofa-runtime-secret", "X-Client": "OpenCrew" },
    env: {},
    enabled: true,
  };
  const context = {
    agent,
    prompt: "Hello",
    cwd: "/tmp",
    instructionFile: "AGENTS.md",
    env: {
      OLLAMA_URL: "http://127.0.0.1:11434/v1",
      SOFA_API_KEY: "sofa-runtime-secret",
      OPENROUTER_API_KEY: "openrouter-runtime-secret",
    },
    mcpServers: [browser, sofa],
    signal: new AbortController().signal,
    onStep: () => undefined,
    onText: () => undefined,
    onUsage: () => undefined,
    onSessionId: () => undefined,
    onLog: () => undefined,
  } as RunContext;

  const config = buildOpenCodeConfig(context, [browser, sofa]) as {
    provider?: Record<string, unknown>;
    permissions?: Array<{ action: string; resource: string; effect: string }>;
    mcp?: Record<string, { environment?: Record<string, string>; headers?: Record<string, string> }>;
  };
  assert.deepEqual(config.permissions, [{ action: "*", resource: "*", effect: "ask" }]);
  assert.ok(config.provider?.ollama);
  const openrouterConfig = config.provider?.openrouter as { options?: { apiKey?: string } } | undefined;
  assert.equal(openrouterConfig?.options?.apiKey, "{env:OPENROUTER_API_KEY}");
  assert.equal(JSON.stringify(config).includes("openrouter-runtime-secret"), false);
  assert.equal(config.mcp?.Browser?.environment?.BROWSER_ENDPOINT, "http://127.0.0.1:4777");
  assert.equal(config.mcp?.Browser?.environment?.OPENCREW_BROWSER_TOKEN, undefined);
  assert.equal(config.mcp?.Browser?.environment?.OPENCREW_CONTROL_TOKEN_SCOPED, undefined);
  assert.equal(config.mcp?.SOFA?.headers?.Authorization, "Bearer {env:SOFA_API_KEY}");
  assert.equal(JSON.stringify(config).includes("sofa-runtime-secret"), false);

  const acp = toAcpMcpServers([browser, sofa]);
  assert.equal(JSON.stringify(acp).includes("browser-master-secret"), false);
  assert.equal(JSON.stringify(acp).includes("scoped-secret"), false);
  assert.equal(JSON.stringify(acp).includes("sofa-runtime-secret"), false);
  assert.equal(JSON.stringify(acp).includes("{env:SOFA_API_KEY}"), true);
});

test("OpenCode release metadata and persistent ACP bridge honor approval and private config boundaries", async () => {
  assert.equal(OPENCODE_PINNED_VERSION, "v2.4.4");
  assert.ok(OPENCODE_RELEASE_MANIFEST["linux-x64"]?.digest.startsWith("sha256:"));
  assert.equal(getOpenCodeTargetAssetName({ platform: "darwin", arch: "arm64", musl: false }), "opencode-darwin-arm64.zip");
  assert.equal(getOpenCodeTargetAssetName({ platform: "linux", arch: "x64", musl: false }), "opencode-linux-x64.tar.gz");
  assert.equal(getOpenCodeTargetAssetName({ platform: "linux", arch: "x64", musl: true }), "opencode-linux-x64-musl.tar.gz");
  assert.equal(getOpenCodeTargetAssetName({ platform: "win32", arch: "x64", musl: false }), "opencode-windows-x64.zip");
  assert.match(provisionedOpenCodePath("/tmp/opencode-provider-test"), /runtimes[\\/]opencode[\\/]v2\.4\.4[\\/]opencode/);

  const root = await mkdtemp(join(tmpdir(), "opencrew-opencode-acp-"));
  const siblingRoot = `${root}-sibling`;
  const binDir = join(root, "bin");
  const dataDir = join(root, "data");
  const captureFile = join(root, "child-env.json");
  const fsResultsFile = join(root, "fs-results.json");
  const escapedSecret = join(siblingRoot, "secret.txt");
  const fakeBinary = join(binDir, "opencode");
  await mkdir(binDir, { recursive: true });
  await mkdir(siblingRoot, { recursive: true });
  await writeFile(escapedSecret, "outside-secret", "utf8");
  await symlink(escapedSecret, join(root, "outside-link.txt"), "file");
  await writeFile(fakeBinary, `#!/usr/bin/env node
const readline = require("node:readline");
const fs = require("node:fs");
const args = process.argv.slice(2);
if (args.includes("--version")) { console.log("2.4.4-test"); process.exit(0); }
if (args[0] === "acp") {
  fs.writeFileSync(process.env.OPENCODE_TEST_CAPTURE, JSON.stringify({ browser: process.env.OPENCREW_BROWSER_TOKEN, scoped: process.env.OPENCREW_CONTROL_TOKEN_SCOPED, openrouter: process.env.OPENROUTER_API_KEY }));
  const rl = readline.createInterface({ input: process.stdin });
  let pendingPromptId;
  const fsResults = {};
  const send = (value) => process.stdout.write(JSON.stringify(value) + "\\n");
  rl.on("line", (line) => {
    const msg = JSON.parse(line);
    if (msg.method === "initialize") {
      send({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: 1, agentCapabilities: { loadSession: true }, agentInfo: { name: "OpenCode", version: "2.4.4-test" } } });
    } else if (msg.method === "session/new") {
      send({ jsonrpc: "2.0", id: msg.id, result: { sessionId: "ses_opencode_test", configOptions: [{ id: "model", options: [{ value: "opencode/big-pickle", name: "Big Pickle" }] }] } });
    } else if (msg.method === "session/set_config_option") {
      send({ jsonrpc: "2.0", id: msg.id, result: {} });
    } else if (msg.method === "session/prompt") {
      pendingPromptId = msg.id;
      send({ jsonrpc: "2.0", id: "read-prefix", method: "fs/read_text_file", params: { path: process.env.OPENCODE_TEST_PREFIX_READ } });
      send({ jsonrpc: "2.0", id: "read-symlink", method: "fs/read_text_file", params: { path: "outside-link.txt" } });
      send({ jsonrpc: "2.0", id: "write-prefix", method: "fs/write_text_file", params: { path: process.env.OPENCODE_TEST_PREFIX_WRITE, content: "prefix escape" } });
      send({ jsonrpc: "2.0", id: "write-symlink", method: "fs/write_text_file", params: { path: "outside-link.txt", content: "symlink escape" } });
    } else if (["read-prefix", "read-symlink", "write-prefix", "write-symlink"].includes(msg.id)) {
      fsResults[msg.id] = msg.result;
      if (Object.keys(fsResults).length === 4) {
        fs.writeFileSync(process.env.OPENCODE_TEST_FS_RESULTS, JSON.stringify(fsResults));
        send({ jsonrpc: "2.0", method: "session/request_permission", id: 700, params: {
          sessionId: "ses_opencode_test",
          options: [{ optionId: "allow-once", kind: "allow_once" }],
          toolCall: { title: "Run a reviewed command", rawInput: { command: "echo safe" } }
        } });
      }
    } else if (msg.id === 700) {
      const outcome = msg.result?.outcome?.outcome ?? "none";
      send({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "ses_opencode_test", update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "ACP approved: " + outcome } } } });
      send({ jsonrpc: "2.0", id: pendingPromptId, result: { stopReason: "end_turn", usage: { inputTokens: 42, outputTokens: 12, cachedReadTokens: 3 } } });
    }
  });
}
`, "utf8");
  await chmod(fakeBinary, 0o755);

  const previousPath = process.env.PATH;
  process.env.PATH = `${binDir}${process.platform === "win32" ? ";" : ":"}${previousPath ?? ""}`;
  try {
    const browser: McpServer = {
      id: "mcp_browser",
      name: "Browser",
      transport: "stdio",
      command: process.execPath,
      args: ["browser-mcp.js"],
      env: { OPENCREW_BROWSER_TOKEN: "browser-master-secret", OPENCREW_CONTROL_TOKEN_SCOPED: "scoped-secret" },
      enabled: true,
    };
    const sofa: McpServer = {
      id: "mcp_sofa",
      name: "SOFA",
      transport: "http",
      args: [],
      url: "https://agents.stackoverflow.com/mcp",
      headers: { Authorization: "Bearer sofa-runtime-secret" },
      env: {},
      enabled: true,
    };
    const agent = {
      id: "agent_opencode_acp_test",
      name: "OpenCode ACP Test",
      role: "Engineer",
      avatar: "🤖",
      color: "#2563eb",
      provider: "opencode",
      model: "opencode/big-pickle",
      instructions: "",
      workspacePath: root,
      instructionFile: "AGENTS.md",
      extraArgs: [],
      env: {},
      skills: [],
      mcpServers: ["mcp_browser", "mcp_sofa"],
      autoApprove: false,
      autoContinue: false,
      status: "idle",
      pinned: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } as Agent;
    let streamed = "";
    let permissionRequest: unknown;
    const context = {
      agent,
      prompt: "Check the workspace",
      cwd: root,
      instructionFile: "AGENTS.md",
      env: {
        OPENCREW_DATA_DIR: dataDir,
        OPENCODE_TEST_CAPTURE: captureFile,
        OPENCODE_TEST_FS_RESULTS: fsResultsFile,
        OPENCODE_TEST_PREFIX_READ: relative(root, escapedSecret),
        OPENCODE_TEST_PREFIX_WRITE: relative(root, join(siblingRoot, "written.txt")),
        OPENCREW_BROWSER_TOKEN: "control-env-secret",
        OPENCREW_CONTROL_TOKEN_SCOPED: "scoped-env-secret",
        SOFA_API_KEY: "sofa-runtime-secret",
        OPENROUTER_API_KEY: "openrouter-runtime-secret",
      },
      mcpServers: [browser, sofa],
      signal: new AbortController().signal,
      onStep: () => undefined,
      onText: (text: string) => { streamed = text; },
      onUsage: () => undefined,
      onSessionId: () => undefined,
      onLog: () => undefined,
      onPermission: async (request: unknown) => {
        permissionRequest = request;
        return { outcome: "selected" as const, optionId: "allow-once" };
      },
    } as RunContext;
    const result = await adapterFor("opencode").run(context);
    assert.equal(result.text, "ACP approved: selected");
    assert.equal(streamed, result.text);
    assert.equal(result.sessionId, "ses_opencode_test");
    assert.deepEqual(permissionRequest, {
      options: [{ optionId: "allow-once", kind: "allow_once" }],
      toolCall: { title: "Run a reviewed command", rawInput: { command: "echo safe" } },
      signal: context.signal,
    });

    const childEnv = JSON.parse(await readFile(captureFile, "utf8")) as { browser?: string; scoped?: string; openrouter?: string };
    assert.equal(childEnv.browser, undefined);
    assert.equal(childEnv.scoped, undefined);
    assert.equal(childEnv.openrouter, "openrouter-runtime-secret");
    const fsResults = JSON.parse(await readFile(fsResultsFile, "utf8")) as Record<string, unknown>;
    assert.deepEqual(fsResults["read-prefix"], { content: "" });
    assert.deepEqual(fsResults["read-symlink"], { content: "" });
    assert.deepEqual(fsResults["write-prefix"], {});
    assert.deepEqual(fsResults["write-symlink"], {});
    assert.equal(await readFile(escapedSecret, "utf8"), "outside-secret");
    await assert.rejects(readFile(join(siblingRoot, "written.txt")), { code: "ENOENT" });
    // The isolated profile includes a stable SHA-256 suffix; locate it rather than
    // assuming an implementation-specific digest value.
    const profileRoot = join(dataDir, "provider-config", "opencode");
    const profiles = await readdir(profileRoot);
    assert.equal(profiles.length, 1);
    const actualConfigPath = join(profileRoot, profiles[0]!, "opencode.json");
    const configText = await readFile(actualConfigPath, "utf8");
    assert.equal(configText.includes("browser-master-secret"), false);
    assert.equal(configText.includes("scoped-secret"), false);
    assert.equal(configText.includes("sofa-runtime-secret"), false);
    assert.equal(configText.includes("openrouter-runtime-secret"), false);
    assert.match(configText, /Bearer \{env:SOFA_API_KEY\}/);
    assert.match(configText, /\{env:OPENROUTER_API_KEY\}/);
    assert.equal((await stat(actualConfigPath)).mode & 0o777, 0o600);
    assert.equal((await stat(join(profileRoot, profiles[0]!))).mode & 0o777, 0o700);
  } finally {
    closeAllOpenCodeAcpConnections();
    process.env.PATH = previousPath;
    await rm(root, { recursive: true, force: true });
    await rm(siblingRoot, { recursive: true, force: true });
  }
});
