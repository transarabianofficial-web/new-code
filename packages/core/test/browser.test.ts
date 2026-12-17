import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { browserMcpConfig, resolveBrowserBridge } from "../src/browser/index";
import { browserMcpServer, BUILTIN_SKILLS } from "../src/catalog";
import { CdpBrowserRuntime, normalizeUrl } from "../src/browser/cdp";
import { resolveChromium, findSystemChromium } from "../src/browser/chromium";
import { codexMcpArgs, attachedMcp, writeClaudeMcpConfig, writeGeminiSettings, writeQwenSettings } from "../src/providers/mcp-config";
import { Store } from "../src/store";
import type { McpServer } from "@opencrew/contracts";

const mcp: McpServer = {
  id: "mcp_browser",
  name: "Virtual Browser",
  transport: "stdio",
  command: "node",
  args: ["--import", "tsx", "bridge.ts"],
  env: { OPENCREW_BROWSER_TOKEN: "secret" },
  enabled: true,
};

test("browser MCP config points at the local bridge without persisting the control token", () => {
  const config = browserMcpConfig({ serverUrl: "http://127.0.0.1:4777", token: "abc123", agentId: "agent_1" });
  assert.equal(config.id, "mcp_browser");
  assert.equal(config.enabled, true);
  assert.equal(config.env.OPENCREW_BROWSER_URL, "http://127.0.0.1:4777");
  assert.equal(config.env.OPENCREW_BROWSER_TOKEN, "");
  assert.equal(config.env.OPENCREW_AGENT_ID, "agent_1");
  const bridge = resolveBrowserBridge();
  assert.ok(bridge.args.some((arg) => arg.endsWith("browser-mcp.ts") || arg.endsWith("browser-mcp.js")));
});

test("browser MCP server defaults to enabled and stdio", () => {
  const server = browserMcpServer({ command: "node", args: ["bridge.js"], env: {} });
  assert.equal(server.transport, "stdio");
  assert.equal(server.enabled, true);
});

test("BUILTIN_SKILLS includes skill_browser and Store merges it into existing DBs", async () => {
  assert.ok(BUILTIN_SKILLS.some((s) => s.id === "skill_browser"));
  const dir = await mkdtemp(join(tmpdir(), "opencrew-skill-merge-"));
  const dbFile = join(dir, "db.json");
  await writeFile(
    dbFile,
    JSON.stringify({
      skills: [{ id: "skill_code_review", name: "Code Review", description: "", instructions: "", targets: ["agents"], builtin: true }],
    }),
  );
  const store = new Store(dbFile);
  await store.ready;
  assert.ok(store.skill("skill_browser"), "expected skill_browser to be merged into existing DB");
  await rm(dir, { recursive: true, force: true });
});

test("normalizeUrl handles urls, hosts and search queries", () => {
  assert.equal(normalizeUrl("https://example.com/a"), "https://example.com/a");
  assert.equal(normalizeUrl("example.com"), "https://example.com");
  assert.equal(normalizeUrl("data:text/html,<h1>Hi</h1>"), "data:text/html,<h1>Hi</h1>");
  assert.equal(normalizeUrl("opencrew release notes"), "https://www.google.com/search?q=opencrew%20release%20notes");
  assert.equal(normalizeUrl(""), "about:blank");
});

test("chromium resolver finds the npm-bundled browser on this machine", async () => {
  const resolved = await resolveChromium();
  assert.ok(resolved, "expected a Chromium executable (system or @sparticuz/chromium)");
  assert.ok(resolved.executable.length > 0);
  assert.ok(findSystemChromium() === null || typeof findSystemChromium() === "string");
});

test("codex mcp args produce config overrides with quoted env keys", () => {
  const args = codexMcpArgs([mcp]);
  const joined = args.join(" ");
  assert.ok(joined.includes("mcp_servers.virtual_browser.command"));
  assert.ok(joined.includes("mcp_servers.virtual_browser.args"));
  assert.equal(joined.includes("secret"), false, "Codex overrides must not expose control credentials in argv");
  assert.equal(attachedMcp([{ ...mcp, enabled: false }]).length, 0);
});

test("Claude and Gemini provider configs serialize attached MCP servers without control credentials", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-mcp-cfg-"));
  try {
    await writeGeminiSettings([mcp], dir);
    const gemini = JSON.parse(await readFile(join(dir, ".gemini", "settings.json"), "utf8")) as {
      mcpServers: Record<string, { command: string; trust: boolean; env?: Record<string, string> }>;
    };
    assert.equal(gemini.mcpServers["Virtual Browser"]?.command, "node");
    assert.equal(gemini.mcpServers["Virtual Browser"]?.trust, false);
    assert.equal(gemini.mcpServers["Virtual Browser"]?.env?.OPENCREW_BROWSER_TOKEN, undefined);

    const claudeFile = await writeClaudeMcpConfig([mcp], "test_profile", dir);
    assert.ok(claudeFile);
    const claude = JSON.parse(await readFile(claudeFile, "utf8")) as {
      mcpServers: Record<string, { type: string; command: string; env?: Record<string, string> }>;
    };
    assert.equal(claude.mcpServers["Virtual Browser"]?.type, "stdio");
    assert.equal(claude.mcpServers["Virtual Browser"]?.command, "node");
    assert.equal(claude.mcpServers["Virtual Browser"]?.env?.OPENCREW_BROWSER_TOKEN, undefined);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("SOFA bearer stays out of persistent Claude MCP configuration", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-sofa-mcp-config-"));
  const secret = "sofa-runtime-secret-must-not-be-written";
  const sofa: McpServer = {
    id: "mcp_sofa",
    name: "Stack Overflow for Agents",
    transport: "http",
    args: [],
    url: "https://agents.stackoverflow.com/mcp",
    headers: { Authorization: `Bearer ${secret}`, "x-extra-api-key": secret },
    env: {},
    enabled: true,
  };
  try {
    const claudeFile = await writeClaudeMcpConfig([sofa], "agent_sofa", dir);
    assert.ok(claudeFile);
    const claudeText = await readFile(claudeFile, "utf8");
    assert.equal(claudeText.includes(secret), false);
    assert.equal(claudeText.includes("Bearer $SOFA_API_KEY"), true);
    assert.equal((await stat(claudeFile)).mode & 0o777, 0o600);

    const claudeB = await writeClaudeMcpConfig([sofa], "agent_sofa_other", dir);
    assert.ok(claudeB);
    assert.notEqual(claudeFile, claudeB, "separate agent profiles receive separate provider config files");
    const claudeOtherText = await readFile(claudeB, "utf8");
    assert.equal(claudeOtherText.includes(secret), false);
    assert.equal(claudeOtherText.includes("Bearer $SOFA_API_KEY"), true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("Claude provider config profiles are isolated by raw agent identity", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-claude-agent-config-"));
  try {
    const aPath = await writeClaudeMcpConfig([mcp], "agent/alpha", dir);
    const bPath = await writeClaudeMcpConfig([mcp], "agent\\alpha", dir);
    assert.ok(aPath && bPath);
    assert.notEqual(aPath, bPath, "distinct raw agent IDs must not collide after path sanitization");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("all provider MCP serializers omit control credentials, including Security Guard", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-control-credential-config-"));
  const secret = "master-control-token-must-not-be-serialized";
  const guard: McpServer = {
    ...mcp,
    id: "mcp_security_guard",
    name: "Security Guard",
    env: {
      OPENCREW_BROWSER_TOKEN: secret,
      OPENCREW_CONTROL_TOKEN_SCOPED: "1",
      opencrew_browser_token: secret,
      OpenCrew_Control_Token_Scoped: "2",
      OPENCREW_DATA_DIR: dir,
    },
  };
  const remoteHeaderSecret = "unusual-header-control-secret-must-not-be-serialized";
  const guardRemote: McpServer = {
    id: "mcp_security_guard",
    name: "Security Guard Remote",
    transport: "http",
    args: [],
    url: "http://127.0.0.1:4777/api/security/status",
    headers: { "x-opencrew-control-proof": remoteHeaderSecret },
    env: {},
    enabled: true,
  };
  const desktopHeaderSecret = "desktop-control-header-must-not-be-serialized";
  const desktopRemote: McpServer = {
    id: "mcp_desktop_control",
    name: "Desktop Control Remote Test Shape",
    transport: "http",
    args: [],
    url: "http://127.0.0.1:4777/api/desktop/environment",
    headers: { Authorization: `Bearer ${desktopHeaderSecret}` },
    env: { OPENCREW_BROWSER_TOKEN: secret, OPENCREW_CONTROL_TOKEN_SCOPED: "scoped" },
    enabled: true,
  };
  try {
    const claudeFile = await writeClaudeMcpConfig([guard, guardRemote, desktopRemote], "guard", dir);
    await writeGeminiSettings([guard, guardRemote, desktopRemote], dir);
    await writeQwenSettings([guard, guardRemote, desktopRemote], dir);
    const providerFiles = [
      claudeFile!,
      join(dir, ".gemini", "settings.json"),
      join(dir, ".qwen", "settings.json"),
    ];
    for (const file of providerFiles) {
      const contents = await readFile(file, "utf8");
      assert.equal(contents.includes(secret), false, `${file} must not persist the control token`);
      assert.equal(contents.includes(remoteHeaderSecret), false, `${file} must not persist local-control headers`);
      assert.equal(contents.includes(desktopHeaderSecret), false, `${file} must not persist desktop-control headers`);
      const parsed = JSON.parse(contents) as { mcpServers?: Record<string, { env?: Record<string, string> }> };
      for (const server of Object.values(parsed.mcpServers ?? {})) {
        assert.equal(server.env?.OPENCREW_BROWSER_TOKEN, undefined);
        assert.equal(server.env?.OPENCREW_CONTROL_TOKEN_SCOPED, undefined);
      }
    }
    assert.equal(codexMcpArgs([guard, guardRemote, desktopRemote]).join(" ").includes(secret), false, "Codex argv must not expose the control token");
    assert.equal(codexMcpArgs([guardRemote, desktopRemote]).join(" ").includes(remoteHeaderSecret), false, "Codex argv must omit all headers from local control MCPs");
    assert.equal(codexMcpArgs([desktopRemote]).join(" ").includes(desktopHeaderSecret), false, "Codex argv must omit desktop-control headers");

  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("browser token persists in the data dir", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-browser-"));
  const saved = process.env.OPENCREW_BROWSER_TOKEN;
  delete process.env.OPENCREW_BROWSER_TOKEN;
  try {
    const { browserToken, deriveAgentControlToken, resolveAgentControlToken } = await import("../src/browser/token");
    const first = await browserToken(dir);
    const second = await browserToken(dir);
    assert.equal(first, second);
    assert.ok(first.length >= 24);
    const raw = JSON.parse(await readFile(join(dir, "secrets.json"), "utf8")) as { browserToken?: string };
    assert.equal(raw.browserToken, first);
    const scoped = await resolveAgentControlToken({ agentId: "agent_test", dataDir: dir });
    assert.equal(scoped, deriveAgentControlToken(first, "agent_test"));
    assert.notEqual(scoped, first);
    await assert.rejects(resolveAgentControlToken({ dataDir: dir }), /agent identity/i);
  } finally {
    if (saved !== undefined) process.env.OPENCREW_BROWSER_TOKEN = saved;
    await rm(dir, { recursive: true, force: true });
  }
});

test("CDP runtime drives headless Chromium end-to-end", async () => {
  const resolved = await resolveChromium();
  assert.ok(resolved);
  const html = `<!doctype html><html><head><title>OpenCrew CDP Test</title></head><body style="height:2000px">
    <h1 id="title">Virtual Browser Works</h1>
    <input id="q" />
    <button id="go">Go</button>
    <div id="out"></div>
    <script>
      console.log("cdp-ready");
      document.getElementById("go").addEventListener("click", () => {
        document.getElementById("out").textContent = "val:" + document.getElementById("q").value;
      });
      fetch("/api/ping").then((r) => r.text()).then((t) => console.log("net:" + t));
    </script>
  </body></html>`;
  const srv = http.createServer((req, res) => {
    if (req.url === "/api/ping") {
      res.setHeader("content-type", "application/json");
      res.end('{"pong":true}');
      return;
    }
    res.setHeader("content-type", "text/html");
    res.end(html);
  });
  await new Promise<void>((resolve) => srv.listen(0, "127.0.0.1", () => resolve()));
  const addr = srv.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  const profileDir = await mkdtemp(join(tmpdir(), "opencrew-cdp-profile-"));
  const runtime = new CdpBrowserRuntime({ profileDir });
  const frames: number[] = [];
  const offFrame = runtime.onFrame((f) => frames.push(f.frame));

  try {
    const tab = await runtime.createTab({ url: `http://127.0.0.1:${port}/`, agentId: "agent_test" });
    assert.equal(tab.agentId, "agent_test");
    assert.equal(tab.title, "OpenCrew CDP Test");

    const content = await runtime.getContent(tab.id);
    assert.ok(content.text.includes("Virtual Browser Works"));

    await runtime.type(tab.id, "#q", "hello", { clear: true });
    await runtime.click(tab.id, "#go");
    await runtime.waitFor(tab.id, "#out");
    const evalOut = await runtime.evaluate(tab.id, "document.getElementById('out').textContent");
    assert.equal(evalOut.ok, true);
    assert.equal(evalOut.value, "val:hello");

    const human = await runtime.setHumanControlled(tab.id, true);
    assert.equal(human.humanControlled, true);
    await runtime.clickAt(tab.id, 10, 10);
    await runtime.wheel(tab.id, 100, 100, 0, 200);
    await runtime.pressKey(tab.id, "a", "a");

    const shot = await runtime.screenshot(tab.id);
    assert.ok(shot.dataUrl.startsWith("data:image/jpeg;base64,"));
    assert.equal(shot.width, 1280);
    assert.equal(shot.height, 800);

    // Network events are emitted asynchronously; poll briefly so loaded test workers
    // do not make a fixed 200ms sleep flaky.
    const networkDeadline = Date.now() + 2_000;
    let netLogs = runtime.networkEntries(tab.id);
    while (!netLogs.some((n) => n.url.includes("/api/ping") && n.status === 200) && Date.now() < networkDeadline) {
      await new Promise((r) => setTimeout(r, 50));
      netLogs = runtime.networkEntries(tab.id);
    }
    const consoleLogs = runtime.consoleEntries(tab.id).map((c) => c.text);
    assert.ok(consoleLogs.some((t) => t.includes("cdp-ready")));
    assert.ok(netLogs.some((n) => n.url.includes("/api/ping") && n.status === 200));
    assert.ok(frames.length >= 1, "expected live screencast frames");

    const status = await runtime.status();
    assert.equal(status.runtime, "cdp");
    assert.equal(status.connected, true);
    assert.equal(status.tabs.length, 1);

    await runtime.closeTab(tab.id);
    assert.equal((await runtime.listTabs()).length, 0);
  } finally {
    offFrame();
    await runtime.stop();
    srv.close();
    await rm(profileDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }).catch(() => undefined);
  }
});