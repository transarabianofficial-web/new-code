import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import http from "node:http";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { browserMcpConfig, resolveBrowserBridge } from "../src/browser/index";
import { browserMcpServer, BUILTIN_SKILLS } from "../src/catalog";
import { CdpBrowserRuntime, normalizeUrl, secureChromiumRecommendedArgs } from "../src/browser/cdp";
import { resolveChromium, findSystemChromium } from "../src/browser/chromium";
import { codexMcpArgs, attachedMcp, writeClaudeMcpConfig, writeGeminiSettings } from "../src/providers/mcp-config";
import { buildOpenCodeConfig } from "../src/providers/opencode";
import { Store } from "../src/store";
import type { Agent, McpServer } from "@opencrew/contracts";

const mcp: McpServer = {
  id: "mcp_browser",
  name: "Virtual Browser",
  transport: "stdio",
  command: "node",
  args: ["--import", "tsx", "bridge.ts"],
  env: { OPENCREW_BROWSER_TOKEN: "secret" },
  enabled: true,
};

test("browser MCP config points at the local bridge and carries the token", () => {
  const config = browserMcpConfig({ serverUrl: "http://127.0.0.1:4777", token: "abc123", agentId: "agent_1" });
  assert.equal(config.id, "mcp_browser");
  assert.equal(config.enabled, true);
  assert.equal(config.env.OPENCREW_BROWSER_URL, "http://127.0.0.1:4777");
  assert.equal(config.env.OPENCREW_BROWSER_TOKEN, "abc123");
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

test("normalizeUrl allows web pages but rejects local and executable URL schemes", () => {
  assert.equal(normalizeUrl("https://example.com/a"), "https://example.com/a");
  assert.equal(normalizeUrl("example.com"), "https://example.com");
  assert.equal(normalizeUrl("about:blank"), "about:blank");
  assert.equal(normalizeUrl("opencrew release notes"), "https://www.google.com/search?q=opencrew%20release%20notes");
  assert.throws(() => normalizeUrl("file:///etc/passwd"), /Only HTTP\(S\)/);
  assert.throws(() => normalizeUrl("data:text/html,<h1>Hi</h1>"), /Only HTTP\(S\)/);
  assert.throws(() => normalizeUrl("javascript:alert(1)"), /Only HTTP\(S\)/);
  assert.equal(normalizeUrl(""), "about:blank");
});

test("bundled Chromium recommendations cannot disable web security or sandboxing", () => {
  const safe = secureChromiumRecommendedArgs([
    "--disable-web-security",
    "--allow-running-insecure-content",
    "--disable-site-isolation-trials",
    "--disable-features=IsolateOrigins,site-per-process",
    "--enable-features=SharedArrayBuffer",
    "--no-sandbox",
    "--disable-setuid-sandbox",
    "--remote-debugging-address=0.0.0.0",
    "--remote-debugging-port=9222",
    "--user-data-dir=/tmp/attacker-profile",
    "--font-render-hinting=none",
  ]);
  assert.deepEqual(safe, ["--font-render-hinting=none"]);
  assert.throws(() => secureChromiumRecommendedArgs([], true), /Refusing to launch Chromium as root/);
});

test("chromium resolver finds the npm-bundled browser and provisions its Linux runtime libraries", async () => {
  const resolved = await resolveChromium();
  assert.ok(resolved, "expected a Chromium executable (system or @sparticuz/chromium)");
  assert.ok(resolved.executable.length > 0);
  assert.ok(findSystemChromium() === null || typeof findSystemChromium() === "string");
  if (process.platform === "linux" && resolved.executable === join(tmpdir(), "chromium")) {
    const libDir = resolved.env.LD_LIBRARY_PATH?.split(":")[0];
    assert.ok(libDir?.endsWith(join("al2023", "lib")), "expected the bundled AL2023 library directory in LD_LIBRARY_PATH");
    assert.ok(existsSync(join(libDir!, "libnspr4.so")), "expected libnspr4.so to be extracted beside bundled Chromium");
  }
});

test("codex mcp args produce config overrides with quoted env keys", () => {
  const args = codexMcpArgs([mcp]);
  const joined = args.join(" ");
  assert.ok(joined.includes("mcp_servers.virtual_browser.command"));
  assert.ok(joined.includes("mcp_servers.virtual_browser.args"));
  assert.ok(joined.includes('"OPENCREW_BROWSER_TOKEN"="secret"'));
  assert.equal(attachedMcp([{ ...mcp, enabled: false }]).length, 0);
});

test("claude, gemini and opencode configs serialize attached MCP servers", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-mcp-cfg-"));
  const savedData = process.env.OPENCREW_DATA_DIR;
  try {
    await writeGeminiSettings([mcp], dir);
    const gemini = JSON.parse(await readFile(join(dir, ".gemini", "settings.json"), "utf8")) as {
      mcpServers: Record<string, { command: string; trust: boolean }>;
    };
    assert.equal(gemini.mcpServers["Virtual Browser"]?.command, "node");
    assert.equal(gemini.mcpServers["Virtual Browser"]?.trust, true);

    const claudeFile = await writeClaudeMcpConfig([mcp], "test_profile", dir);
    assert.ok(claudeFile);
    const claude = JSON.parse(await readFile(claudeFile, "utf8")) as {
      mcpServers: Record<string, { type: string; command: string }>;
    };
    assert.equal(claude.mcpServers["Virtual Browser"]?.type, "stdio");
    assert.equal(claude.mcpServers["Virtual Browser"]?.command, "node");

    const agent: Agent = {
      id: "a1",
      name: "Agent",
      role: "Tester",
      avatar: "🤖",
      color: "#6366f1",
      provider: "opencode",
      model: "opencode/big-pickle",
      instructions: "",
      workspacePath: dir,
      instructionFile: "AGENTS.md",
      extraArgs: [],
      env: {},
      skills: [],
      mcpServers: ["mcp_browser"],
      autoApprove: true,
      status: "idle",
      pinned: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const oc = buildOpenCodeConfig(
      {
        agent,
        prompt: "hi",
        cwd: dir,
        instructionFile: "AGENTS.md",
        env: {},
        mcpServers: [mcp],
        signal: new AbortController().signal,
        onStep: () => undefined,
        onText: () => undefined,
        onUsage: () => undefined,
        onSessionId: () => undefined,
        onLog: () => undefined,
      },
      [mcp],
    ) as { mcp?: Record<string, { type: string; command: string[]; enabled: boolean }> };
    assert.equal(oc.mcp?.["Virtual Browser"]?.type, "local");
    assert.equal(oc.mcp?.["Virtual Browser"]?.enabled, true);
  } finally {
    if (savedData !== undefined) process.env.OPENCREW_DATA_DIR = savedData;
    await rm(dir, { recursive: true, force: true });
  }
});

test("browser token persists in the data dir", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-browser-"));
  const saved = process.env.OPENCREW_BROWSER_TOKEN;
  delete process.env.OPENCREW_BROWSER_TOKEN;
  try {
    const { browserToken } = await import("../src/browser/token");
    const first = await browserToken(dir);
    const second = await browserToken(dir);
    assert.equal(first, second);
    assert.ok(first.length >= 24);
    const raw = JSON.parse(await readFile(join(dir, "secrets.json"), "utf8")) as { browserToken?: string };
    assert.equal(raw.browserToken, first);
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

    // Wait briefly for network/console events to flush.
    await new Promise((r) => setTimeout(r, 200));
    const consoleLogs = runtime.consoleEntries(tab.id).map((c) => c.text);
    assert.ok(consoleLogs.some((t) => t.includes("cdp-ready")));
    const netLogs = runtime.networkEntries(tab.id);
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