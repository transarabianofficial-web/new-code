import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import {
  computeWidgetCheckbox,
  describeChallenge,
  parseChallengeEvaluation,
} from "../src/browser/security-check";
import { ElectronBrowserRuntime } from "../src/browser/electron";
import { BUILTIN_SKILLS } from "../src/catalog";
import { dataPaths } from "../src/index";
import { startServer } from "../../../apps/server/src/server";

test("challenge evaluator detects vendors, ignores solved response tokens, and avoids prose false positives", () => {
  const cf = parseChallengeEvaluation({
    vendor: "cloudflare",
    kind: "non-interactive",
    signal: "title:just a moment",
    checkbox: null,
    puzzle: false,
    turnstileField: false,
    viewport: { width: 1280, height: 800 },
  });
  assert.deepEqual(cf.detected, {
    vendor: "cloudflare",
    kind: "non-interactive",
    signal: "title:just a moment",
    checkbox: null,
    puzzle: false,
  });

  const tsCheckbox = parseChallengeEvaluation({
    vendor: "turnstile",
    kind: "interactive",
    signal: "turnstile-widget",
    checkbox: { x: 148, y: 232 },
    puzzle: false,
    turnstileField: true,
    viewport: { width: 1280, height: 800 },
  });
  assert.deepEqual(tsCheckbox.detected?.checkbox, { x: 148, y: 232 });
  assert.equal(tsCheckbox.turnstileField, true);

  const malformed = parseChallengeEvaluation({ vendor: "unknown" });
  assert.equal(malformed.detected, null);

  assert.deepEqual(computeWidgetCheckbox({ left: 100, top: 200, width: 300, height: 65 }, { width: 1280, height: 800 }), {
    x: 128,
    y: 233,
  });
  assert.equal(computeWidgetCheckbox({ left: 0, top: 0, width: 0, height: 0 }, { width: 1280, height: 800 }), null);

  // State machine descriptions
  const cleared = describeChallenge(null, "cloudflare", 2200, false, null, false);
  assert.equal(cleared?.status, "cleared");
  assert.equal(cleared?.vendor, "cloudflare");

  const checking = describeChallenge(
    { vendor: "cloudflare", kind: "non-interactive", signal: "title:just a moment", checkbox: null, puzzle: false },
    "cloudflare",
    5000,
    true,
    null,
    false,
  );
  assert.equal(checking?.status, "checking");

  const clickOnce = describeChallenge(
    { vendor: "turnstile", kind: "interactive", signal: "turnstile-widget", checkbox: { x: 128, y: 233 }, puzzle: false },
    null,
    0,
    false,
    { x: 128, y: 233 },
    false,
  );
  assert.equal(clickOnce?.status, "click-once");
  assert.deepEqual(clickOnce?.target, { kind: "point", x: 128, y: 233 });

  const needsUser = describeChallenge(
    { vendor: "hcaptcha", kind: "interactive", signal: "hcaptcha-puzzle", checkbox: null, puzzle: true },
    "hcaptcha",
    1500,
    false,
    null,
    false,
  );
  assert.equal(needsUser?.status, "needs-user");
  assert.ok(needsUser?.next.includes("browser_screenshot"));
  assert.ok(needsUser?.next.includes("3 tries"));
  assert.ok(needsUser?.next.includes("browser_request_takeover"));

  const blocked = describeChallenge(
    { vendor: "datadome", kind: "interactive", signal: "datadome-widget", checkbox: null, puzzle: false },
    null,
    0,
    false,
    null,
    true,
  );
  assert.equal(blocked?.status, "blocked");
});

test("BUILTIN_SKILLS skill_browser instructs agents to try solving CAPTCHAs before requesting takeover", () => {
  const skill = BUILTIN_SKILLS.find((s) => s.id === "skill_browser");
  assert.ok(skill);
  assert.ok(skill.instructions.includes("browser_click_at"));
  assert.ok(skill.instructions.includes("browser_drag"));
  assert.ok(skill.instructions.includes("browser_request_takeover"));
  assert.ok(skill.instructions.toLowerCase().includes("try solving them yourself before asking the user"));
});

test("ElectronBrowserRuntime exposes drag() and closed-shadow-aware detectChallenge()", async () => {
  const dispatched: Record<string, unknown>[] = [];
  let fakeChallengeResponse = "not-solved";
  const runtime = new ElectronBrowserRuntime({
    async createTab({ url }) {
      const current = url;
      return {
        id: "etab_1",
        async loadURL() {},
        reload() {},
        goBack() {},
        goForward() {},
        close() {},
        focus() {},
        getTitle() {
          return "Electron Check";
        },
        getURL() {
          return current;
        },
        async capturePage() {
          return { toJPEG: () => Buffer.from([1, 2, 3]), getSize: () => ({ width: 1280, height: 800 }) };
        },
        async executeJavaScript(expr: string) {
          if (expr.includes("verify you are human")) {
            return fakeChallengeResponse === "solved"
              ? { vendor: null, kind: null, signal: null, checkbox: null, puzzle: false, turnstileField: false, viewport: null }
              : {
                  vendor: "turnstile",
                  kind: "interactive",
                  signal: "turnstile-widget",
                  checkbox: { x: 64, y: 42 },
                  puzzle: false,
                  turnstileField: true,
                  viewport: { width: 1280, height: 800 },
                };
          }
          return null;
        },
        insertText() {},
        sendInputEvent(ev) {
          dispatched.push(ev as Record<string, unknown>);
        },
        setZoomFactor() {},
        on() {},
      };
    },
  });
  await runtime.start();
  const tab = await runtime.createTab({ url: "http://example.test/start", agentId: "agent_electron" });
  const detected = await runtime.detectChallenge(tab.id);
  assert.equal(detected?.vendor, "turnstile");
  assert.deepEqual(detected?.checkbox, { x: 64, y: 42 });

  await runtime.drag(tab.id, 100, 200, 300, 200);
  const downIdx = dispatched.findIndex((d) => d.type === "mouseDown");
  const upIdx = dispatched.findIndex((d) => d.type === "mouseUp");
  assert.ok(downIdx >= 0, "expected mouseDown event");
  assert.equal(upIdx, dispatched.length - 1, "expected final event to be mouseUp");
  assert.ok(downIdx < upIdx);
  assert.ok(dispatched.filter((d) => d.type === "mouseMove").length >= 10);

  fakeChallengeResponse = "solved";
  assert.equal(await runtime.detectChallenge(tab.id), null);
  await runtime.stop();
});

function checkboxPage(opts: { passes?: boolean; shadow?: boolean; selfPass?: boolean; openPuzzle?: boolean }): string {
  const frame = `<iframe src="/challenges.cloudflare.com/turnstile" style="width:300px;height:65px;border:0"></iframe>`;
  const bframe = `<iframe title="recaptcha challenge expires in two minutes" src="/bframe" style="width:300px;height:120px;border:1px solid #ccc;display:block"></iframe>`;
  return `<!doctype html><meta charset="utf-8"><title>Security check</title>
    <p>Verify you are human to continue.</p>
    <form><div><div id="widget">${opts.shadow ? "" : frame}</div>
    <input type="hidden" name="cf-turnstile-response" value=""></div></form>
    <div id="out"></div>
    <script>
      if (${Boolean(opts.shadow)}) {
        document.querySelector("#widget").attachShadow({ mode: "closed" }).innerHTML = ${JSON.stringify(frame)};
      }
      if (${Boolean(opts.selfPass)}) {
        setTimeout(() => {
          document.querySelector("[name=cf-turnstile-response]").value = "token-self";
          document.querySelector("#out").textContent = "Self passed!";
        }, 1200);
      }
      addEventListener("message", (ev) => {
        if (ev.data === "turnstile-click") {
          if (${Boolean(opts.passes)}) {
            document.querySelector("[name=cf-turnstile-response]").value = "token-clicked";
            document.querySelector("#out").textContent = "Checkbox passed!";
          } else if (${Boolean(opts.openPuzzle)}) {
            const d = document.createElement("div");
            d.innerHTML = ${JSON.stringify(bframe)};
            document.body.appendChild(d);
          }
        }
      });
    </script>`;
}

test("BrowserService + CDP + MCP bridge wait, self-pass, click checkbox (incl. closed shadow DOM), drag slider, request takeover, and mark blocked", async () => {
  const dir = await mkdtemp(join(tmpdir(), "opencrew-browser-challenge-"));
  const prevRoot = dataPaths().root;
  const prevEnv = process.env.OPENCREW_DATA_DIR;
  process.env.OPENCREW_DATA_DIR = dir;
  dataPaths(dir);

  let afterTakeoverSolved = false;
  const fixtureServer = http.createServer((req, res) => {
    const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
    res.setHeader("content-type", "text/html; charset=utf-8");
    if (pathname === "/form") {
      res.end(`<!doctype html><title>Clean Destination</title><h1>Form</h1><p>Welcome behind Cloudflare check</p>`);
      return;
    }
    if (pathname === "/interstitial") {
      res.end(`<!doctype html><title>Just a moment...</title>
        <div id="challenge-running">Checking your browser before accessing the site.</div>
        <script>setTimeout(() => location.replace("/form"), 1800);</script>`);
      return;
    }
    if (pathname === "/stuck-interstitial") {
      res.end(`<!doctype html><title>Just a moment...</title>
        <div id="challenge-running">Checking your browser before accessing the site.</div>`);
      return;
    }
    if (pathname === "/checkbox-captcha") {
      res.end(checkboxPage({ passes: true }));
      return;
    }
    if (pathname === "/shadow-checkbox-captcha") {
      res.end(checkboxPage({ passes: true, shadow: true }));
      return;
    }
    if (pathname === "/self-passing-turnstile") {
      res.end(checkboxPage({ selfPass: true }));
      return;
    }
    if (pathname === "/stuck-checkbox-captcha") {
      res.end(checkboxPage({ passes: false, openPuzzle: true }));
      return;
    }
    if (pathname === "/bframe") {
      res.end(`<!doctype html><p>Select all traffic lights</p>`);
      return;
    }
    if (pathname === "/challenges.cloudflare.com/turnstile") {
      res.end(`<!doctype html><body style="margin:0"><label style="display:block;height:65px;padding-left:16px">
        <input type="checkbox" style="margin-top:20px">Verify you are human</label>
        <script>document.addEventListener("click", () => parent.postMessage("turnstile-click", "*"));</script></body>`);
      return;
    }
    if (pathname === "/slider-captcha") {
      res.end(`<!doctype html><title>Security check</title>
        <p>Please complete the security check by sliding to unlock.</p>
        <div id="track" style="position:relative;width:240px;height:40px;background:#ddd">
          <div id="knob" style="position:absolute;left:0;top:4px;width:32px;height:32px;background:#333"></div>
        </div>
        <div id="result"></div>
        <script>
          const knob = document.getElementById("knob");
          let down = false, startX = 0;
          knob.addEventListener("mousedown", (e) => { down = true; startX = e.clientX; });
          addEventListener("mousemove", (e) => { if (down) knob.style.left = Math.max(0, Math.min(208, e.clientX - startX)) + "px"; });
          addEventListener("mouseup", (e) => {
            if (!down) return;
            down = false;
            if (e.clientX - startX >= 170) {
              document.title = "Unlocked";
              document.getElementById("result").textContent = "Slider solved!";
              document.querySelector("p").textContent = "Access granted";
            }
          });
        </script>`);
      return;
    }
    if (pathname === "/takeover-gate") {
      res.end(
        afterTakeoverSolved
          ? `<!doctype html><title>Authorized</title><p>Welcome after human check</p>`
          : `<!doctype html><title>Security check</title><p>Please verify you are human</p>
             <iframe src="/bframe" title="recaptcha challenge expires in two minutes" style="width:300px;height:140px"></iframe>`,
      );
      return;
    }
    if (pathname === "/article") {
      res.end(`<!doctype html><title>Article</title><h1>Article</h1>
        <p>${"This long article explains how a captcha asks you to verify you are human on modern sites. ".repeat(35)}</p>`);
      return;
    }
    res.end(`<!doctype html><title>Home</title><p>OK</p>`);
  });

  await new Promise<void>((resolve) => fixtureServer.listen(0, "127.0.0.1", () => resolve()));
  const fixturePort = (fixtureServer.address() as { port: number }).port;
  const origin = `http://127.0.0.1:${fixturePort}`;

  const server = await startServer({ port: 0, host: "127.0.0.1" });
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`, { origin: `http://127.0.0.1:${server.port}` });
  await new Promise<void>((res) => ws.once("open", () => res()));
  let seq = 1;
  const rpc = (request: Record<string, unknown>) =>
    new Promise<Record<string, unknown>>((resolve, reject) => {
      const requestId = `req_${seq++}`;
      const onMsg = (raw: WebSocket.RawData) => {
        const msg = JSON.parse(String(raw)) as { requestId?: string; ok?: boolean; data?: Record<string, unknown>; error?: string };
        if (msg.requestId === requestId) {
          ws.off("message", onMsg);
          msg.ok ? resolve(msg.data ?? {}) : reject(new Error(msg.error ?? "RPC error"));
        }
      };
      ws.on("message", onMsg);
      ws.send(JSON.stringify({ requestId, request }));
    });

  let mcpChild: ReturnType<typeof spawn> | null = null;
  try {
    const snap = await rpc({ type: "snapshot" });
    const agentId = (snap.agents as { id: string }[])[0]!.id;
    const browserMcp = (snap.mcpServers as { id: string; command: string; args: string[] }[]).find(
      (m) => m.id === "mcp_browser",
    )!;

    mcpChild = spawn(browserMcp.command, browserMcp.args, {
      env: {
        ...process.env,
        OPENCREW_BROWSER_URL: `http://127.0.0.1:${server.port}`,
        OPENCREW_DATA_DIR: dir,
        OPENCREW_AGENT_ID: agentId,
      },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let mcpBuf = "";
    const mcpReplies = new Map<number, (m: any) => void>();
    mcpChild.stdout!.setEncoding("utf8");
    mcpChild.stdout!.on("data", (chunk: string) => {
      mcpBuf += chunk;
      for (;;) {
        const nl = mcpBuf.indexOf("\n");
        if (nl < 0) break;
        const line = mcpBuf.slice(0, nl).trim();
        mcpBuf = mcpBuf.slice(nl + 1);
        if (!line) continue;
        const parsed = JSON.parse(line) as { id?: number };
        if (parsed.id !== undefined) {
          const fn = mcpReplies.get(parsed.id);
          if (fn) {
            mcpReplies.delete(parsed.id);
            fn(parsed);
          }
        }
      }
    });
    let mcpSeq = 1;
    const mcpCall = (method: string, params: Record<string, unknown>) =>
      new Promise<any>((resolve, reject) => {
        const callId = mcpSeq++;
        const timer = setTimeout(() => reject(new Error(`MCP timeout ${method}`)), 30_000);
        mcpReplies.set(callId, (msg) => {
          clearTimeout(timer);
          msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
        });
        mcpChild!.stdin!.write(JSON.stringify({ jsonrpc: "2.0", id: callId, method, params }) + "\n");
      });

    await mcpCall("initialize", { protocolVersion: "2024-11-05" });
    const listed = await mcpCall("tools/list", {});
    for (const toolName of ["browser_click_at", "browser_drag", "browser_press_key", "browser_request_takeover"]) {
      assert.ok(
        listed.tools.some((t: { name: string }) => t.name === toolName),
        `missing MCP tool ${toolName}`,
      );
    }

    const callTool = async (name: string, args: Record<string, unknown>) => {
      const res = await mcpCall("tools/call", { name, arguments: args });
      assert.ok(!res.isError, `${name} returned error: ${res.content?.[0]?.text}`);
      return JSON.parse(res.content[0].text) as Record<string, any>;
    };

    // 1. Interstitial challenge clears automatically & reveals destination content
    const tab = await callTool("browser_open", { url: `${origin}/interstitial` });
    assert.ok(tab.id);
    assert.equal(tab.challenge?.status, "cleared");
    const afterInterstitial = await callTool("browser_read", { tabId: tab.id });
    assert.ok(afterInterstitial.text.includes("Welcome behind Cloudflare check"));
    assert.equal(afterInterstitial.challenge, undefined);

    // 2. Stuck non-interactive interstitial shares 15s wait budget once per document, then reports needs-user immediately
    const stuckNav = await callTool("browser_navigate", { tabId: tab.id, url: `${origin}/stuck-interstitial` });
    assert.equal(stuckNav.challenge?.status, "checking");
    const stuckRead1 = await callTool("browser_read", { tabId: tab.id });
    assert.equal(stuckRead1.challenge?.status, "needs-user");
    const t2Start = Date.now();
    const stuckRead2 = await callTool("browser_read", { tabId: tab.id });
    assert.equal(stuckRead2.challenge?.status, "needs-user");
    assert.ok(Date.now() - t2Start < 3_000, "second read of stuck check must not wait 15s again");

    // 3. Interactive checkbox returns click-once, and browser_click_at passes it
    const checkboxNav = await callTool("browser_navigate", { tabId: tab.id, url: `${origin}/checkbox-captcha` });
    assert.equal(checkboxNav.challenge?.status, "click-once");
    await mcpCall("tools/call", {
      name: "browser_click_at",
      arguments: { tabId: tab.id, x: checkboxNav.challenge.target.x, y: checkboxNav.challenge.target.y },
    });
    const checkboxDone = await callTool("browser_read", { tabId: tab.id });
    assert.ok(
      checkboxDone.challenge === undefined || checkboxDone.challenge.status === "cleared",
      `unexpected checkboxDone.challenge: ${JSON.stringify(checkboxDone.challenge)}`,
    );
    assert.ok(
      checkboxDone.text.includes("Checkbox passed!"),
      `checkboxDone did not pass: text=${JSON.stringify(checkboxDone.text)} nav=${JSON.stringify(checkboxNav.challenge)} done=${JSON.stringify(checkboxDone.challenge)}`,
    );

    // 4. Turnstile inside closed shadow DOM locates iframe coordinates via CDP & passes on browser_click_at
    const shadowNav = await callTool("browser_navigate", { tabId: tab.id, url: `${origin}/shadow-checkbox-captcha` });
    assert.equal(shadowNav.challenge?.status, "click-once");
    await mcpCall("tools/call", {
      name: "browser_click_at",
      arguments: { tabId: tab.id, x: shadowNav.challenge.target.x, y: shadowNav.challenge.target.y },
    });
    const shadowDone = await callTool("browser_read", { tabId: tab.id });
    assert.ok(shadowDone.challenge === undefined || shadowDone.challenge.status === "cleared");
    assert.ok(shadowDone.text.includes("Checkbox passed!"));

    // 5. Self-passing Turnstile clears within 3s without requesting a click
    const selfPassNav = await callTool("browser_navigate", { tabId: tab.id, url: `${origin}/self-passing-turnstile` });
    assert.ok(selfPassNav.challenge === undefined || selfPassNav.challenge.status === "cleared");

    // 6. Checkbox that opens a puzzle terminates click-wait early & offers needs-user (never repeats click-once)
    const puzzleNav = await callTool("browser_navigate", { tabId: tab.id, url: `${origin}/stuck-checkbox-captcha` });
    assert.equal(puzzleNav.challenge?.status, "click-once");
    await mcpCall("tools/call", {
      name: "browser_click_at",
      arguments: { tabId: tab.id, x: puzzleNav.challenge.target.x, y: puzzleNav.challenge.target.y },
    });
    const puzzleRead1 = await callTool("browser_read", { tabId: tab.id });
    assert.equal(puzzleRead1.challenge?.status, "needs-user");
    const puzzleRead2 = await callTool("browser_read", { tabId: tab.id });
    assert.equal(puzzleRead2.challenge?.status, "needs-user");

    // 7. Slider CAPTCHA: needs-user -> agent inspects & solves with browser_drag!
    const sliderNav = await callTool("browser_navigate", { tabId: tab.id, url: `${origin}/slider-captcha` });
    assert.equal(sliderNav.challenge?.status, "needs-user");
    const rectEval = await mcpCall("tools/call", {
      name: "browser_evaluate",
      arguments: {
        tabId: tab.id,
        expression: `(() => { const r = document.getElementById('knob').getBoundingClientRect(); return { x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) }; })()`,
      },
    });
    const knobPos = JSON.parse(rectEval.content[0].text) as { x: number; y: number };
    await mcpCall("tools/call", {
      name: "browser_drag",
      arguments: { tabId: tab.id, fromX: knobPos.x, fromY: knobPos.y, toX: knobPos.x + 195, toY: knobPos.y },
    });
    const sliderRead = await callTool("browser_read", { tabId: tab.id });
    assert.ok(sliderRead.text.includes("Slider solved!"));
    assert.equal(sliderRead.challenge, undefined);

    // 8. Normal long article produces zero false positive
    const articleNav = await callTool("browser_navigate", { tabId: tab.id, url: `${origin}/article` });
    assert.equal(articleNav.challenge, undefined);

    // 9. Takeover request flow + post-takeover persistent challenge -> status: "blocked"
    const gateNav = await callTool("browser_navigate", { tabId: tab.id, url: `${origin}/takeover-gate` });
    assert.equal(gateNav.challenge?.status, "needs-user");
    const takeoverRes = await callTool("browser_request_takeover", {
      tabId: tab.id,
      reason: "captcha-unsolved",
      message: "Tried 3 times on puzzle challenge",
    });
    assert.equal(takeoverRes.takeoverRequested?.reason, "captcha-unsolved");

    // Tab snapshot visible in UI/WS carries takeoverRequested
    const tabsBefore = (await rpc({ type: "browser.tabs" })).tabs as { id: string; takeoverRequested?: { reason: string } }[];
    assert.equal(tabsBefore.find((t) => t.id === tab.id)?.takeoverRequested?.reason, "captcha-unsolved");

    // Human takes over and returns control without resolving -> next read sees blocked
    await rpc({ type: "browser.humanControl", tabId: tab.id, humanControlled: true });
    await rpc({ type: "browser.humanControl", tabId: tab.id, humanControlled: false });
    const blockedRead = await callTool("browser_read", { tabId: tab.id });
    assert.equal(blockedRead.challenge?.status, "blocked");

    // Once solved on navigation to clean page, after-takeover flag clears
    afterTakeoverSolved = true;
    const solvedNav = await callTool("browser_navigate", { tabId: tab.id, url: `${origin}/takeover-gate` });
    assert.equal(solvedNav.challenge, undefined);
  } finally {
    if (mcpChild) mcpChild.kill("SIGTERM");
    ws.close();
    await server.close();
    fixtureServer.close();
    if (prevEnv === undefined) delete process.env.OPENCREW_DATA_DIR;
    else process.env.OPENCREW_DATA_DIR = prevEnv;
    dataPaths(prevRoot);
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }).catch(() => undefined);
  }
});
