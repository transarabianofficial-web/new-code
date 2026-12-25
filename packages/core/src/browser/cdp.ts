import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { homedir, platform } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import type {
  BrowserConsoleEntry,
  BrowserFrame,
  BrowserNetworkEntry,
  BrowserRuntime,
  BrowserStatus,
  BrowserTab,
  BrowserViewport,
} from "@opencrew/contracts";
import { dataPaths } from "../paths";
import { resolveChromium } from "./chromium";
import { id, now } from "../util";

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

interface CdpEvent {
  method: string;
  params?: Record<string, unknown>;
  sessionId?: string;
}

interface PageSession {
  tab: BrowserTab;
  sessionId: string;
  /** Target id from CDP. */
  targetId: string;
  viewport: BrowserViewport;
  console: BrowserConsoleEntry[];
  network: Map<string, BrowserNetworkEntry>;
  screencasting: boolean;
  /** Frame ids acknowledged to keep the screencast flowing. */
  lastFrame?: number;
}

const DEFAULT_VIEWPORT: BrowserViewport = { width: 1280, height: 800, deviceScaleFactor: 1 };

/**
 * Headless Chromium browser runtime driven over the Chrome DevTools Protocol.
 *
 * One Chromium process hosts all tabs. Each tab is a page target with its own CDP session
 * so navigation, input, evaluation, screenshots, console and network capture stay isolated.
 */
export class CdpBrowserRuntime implements BrowserRuntime {
  readonly kind = "cdp" as const;
  #child: ChildProcess | null = null;
  #browserWs: WebSocket | null = null;
  #browserPending = new Map<number, PendingCall>();
  #nextId = 1;
  #sessions = new Map<string, PageSession>();
  #targetToTab = new Map<string, string>();
  #frameListeners = new Set<(frame: BrowserFrame) => void>();
  #tabListeners = new Set<(tabs: BrowserTab[]) => void>();
  #executable: string | null = null;
  #version: string | undefined;
  #starting: Promise<void> | null = null;
  #connected = false;
  #profileDir: string;
  #screencast = true;
  #restartCount = 0;

  constructor(options: { profileDir?: string; screencast?: boolean } = {}) {
    this.#profileDir = options.profileDir ?? join(dataPaths().root, "browser-profile");
    this.#screencast = options.screencast ?? true;
  }

  async start(): Promise<void> {
    if (this.#connected) return;
    if (this.#starting) return this.#starting;
    this.#starting = this.#start().finally(() => {
      this.#starting = null;
    });
    return this.#starting;
  }

  async #start(): Promise<void> {
    const runningAsRoot = typeof process.getuid === "function" && process.getuid() === 0;
    if (runningAsRoot) {
      throw new Error("Refusing to launch Chromium as root without its sandbox. Run OpenCrew as an unprivileged user.");
    }
    const resolved = await resolveChromium();
    if (!resolved) {
      throw new Error(
        "No Chrome/Chromium found. Install one or set OPENCREW_CHROMIUM_PATH. " +
          "On Debian/Ubuntu: sudo apt install chromium. On macOS: brew install --cask chromium.",
      );
    }
    const executable = resolved.executable;
    this.#executable = executable;
    await mkdir(this.#profileDir, { recursive: true });
    const args = [
      ...secureChromiumRecommendedArgs(resolved.args),
      "--remote-debugging-port=0",
      "--remote-debugging-address=127.0.0.1",
      `--user-data-dir=${this.#profileDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-networking",
      "--disable-component-update",
      "--disable-default-apps",
      "--disable-extensions",
      "--disable-features=Translate,MediaRouter,OptimizationHints",
      "--disable-sync",
      "--metrics-recording-only",
      "--no-pings",
      "--password-store=basic",
      "--use-mock-keychain",
      "--hide-scrollbars",
      "--mute-audio",
      "--window-size=1280,800",
      "--headless=new",
      "--disable-gpu",
      "about:blank",
    ];
    const child = spawn(executable, args, {
      env: { ...process.env, ...resolved.env, NO_COLOR: "1" },
      stdio: ["ignore", "ignore", "pipe"],
    });
    this.#child = child;

    const wsUrl = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Chromium did not start its DevTools endpoint in time")), 30_000);
      let buffer = "";
      child.stderr?.setEncoding("utf8");
      child.stderr?.on("data", (chunk: string) => {
        buffer += chunk;
        const match = buffer.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (match?.[1]) {
          clearTimeout(timer);
          resolve(match[1]);
        }
      });
      child.on("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
      child.on("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`Chromium exited during startup (${code})\n${buffer.slice(-2_000)}`));
      });
    });

    await this.#connectBrowser(wsUrl);
    this.#connected = true;
    this.#restartCount = 0;
    const version = await this.#browserCall<{ product?: string }>("Browser.getVersion").catch(() => null);
    this.#version = version?.product;
    child.on("exit", () => {
      this.#connected = false;
      this.#sessions.clear();
      this.#targetToTab.clear();
      this.#emitTabs();
    });
  }

  async #connectBrowser(wsUrl: string): Promise<void> {
    const ws = new WebSocket(wsUrl, { perMessageDeflate: false, maxPayload: 256 * 1024 * 1024 });
    this.#browserWs = ws;
    await new Promise<void>((resolve, reject) => {
      ws.once("open", () => resolve());
      ws.once("error", reject);
    });
    ws.on("message", (raw) => {
      const message = JSON.parse(String(raw)) as { id?: number; method?: string; params?: Record<string, unknown>; sessionId?: string; result?: unknown; error?: { message: string } };
      if (message.id !== undefined) {
        const pending = this.#browserPending.get(message.id);
        if (pending) {
          clearTimeout(pending.timer);
          this.#browserPending.delete(message.id);
          if (message.error) pending.reject(new Error(message.error.message));
          else pending.resolve(message.result);
        }
        return;
      }
      if (message.method) {
        void this.#onBrowserEvent({ method: message.method, params: message.params, sessionId: message.sessionId });
      }
    });
    ws.on("close", () => {
      this.#connected = false;
    });
  }

  async #onBrowserEvent(event: CdpEvent): Promise<void> {
    if (event.method === "Target.targetDestroyed" || event.method === "Target.detachedFromTarget") {
      const targetId = String((event.params as { targetId?: string })?.targetId ?? "");
      const tabId = this.#targetToTab.get(targetId);
      if (tabId) {
        this.#sessions.delete(tabId);
        this.#targetToTab.delete(targetId);
        this.#emitTabs();
      }
      return;
    }
    if (event.method === "Target.targetCrashed") {
      const targetId = String((event.params as { targetId?: string })?.targetId ?? "");
      const tabId = this.#targetToTab.get(targetId);
      const session = tabId ? this.#sessions.get(tabId) : undefined;
      if (session) {
        session.tab.error = "Tab crashed";
        session.tab.updatedAt = now();
        this.#emitTabs();
      }
      return;
    }
    const sessionId = event.sessionId;
    if (!sessionId) return;
    const session = [...this.#sessions.values()].find((s) => s.sessionId === sessionId);
    if (!session) return;
    this.#onSessionEvent(session, event);
  }

  #onSessionEvent(session: PageSession, event: CdpEvent): void {
    const params = event.params ?? {};
    switch (event.method) {
      case "Page.frameNavigated": {
        const frame = params.frame as { url?: string; parentId?: string } | undefined;
        if (frame && !frame.parentId && frame.url) {
          session.tab.url = frame.url;
          session.tab.updatedAt = now();
        }
        break;
      }
      case "Page.frameStartedLoading":
        session.tab.loading = true;
        session.tab.updatedAt = now();
        this.#emitTabs();
        break;
      case "Page.frameStoppedLoading":
        session.tab.loading = false;
        session.tab.updatedAt = now();
        void this.#refreshTitle(session);
        this.#emitTabs();
        break;
      case "Page.screencastFrame": {
        const data = String(params.data ?? "");
        const metadata = (params.metadata ?? {}) as { deviceWidth?: number; deviceHeight?: number };
        const sessionId = Number(params.sessionId ?? 0);
        session.lastFrame = sessionId;
        void this.#sessionCall(session, "Page.screencastFrameAck", { sessionId }).catch(() => undefined);
        if (!data) break;
        session.tab.frame += 1;
        const frame: BrowserFrame = {
          tabId: session.tab.id,
          dataUrl: `data:image/jpeg;base64,${data}`,
          width: Number(metadata.deviceWidth ?? session.viewport.width),
          height: Number(metadata.deviceHeight ?? session.viewport.height),
          frame: session.tab.frame,
          at: now(),
        };
        for (const listener of this.#frameListeners) listener(frame);
        break;
      }
      case "Runtime.consoleAPICalled": {
        const type = String(params.type ?? "log");
        const args = (params.args as { value?: unknown; description?: string }[] | undefined) ?? [];
        const text = args
          .map((arg) => (arg.value !== undefined ? String(arg.value) : arg.description ?? ""))
          .join(" ")
          .slice(0, 4_000);
        session.console.push({
          tabId: session.tab.id,
          level: type === "error" ? "error" : type === "warning" ? "warning" : type === "debug" ? "debug" : type === "info" ? "info" : "log",
          text,
          at: now(),
        });
        if (session.console.length > 500) session.console.splice(0, session.console.length - 500);
        break;
      }
      case "Runtime.exceptionThrown": {
        const details = params.exceptionDetails as { text?: string; exception?: { description?: string } } | undefined;
        session.console.push({
          tabId: session.tab.id,
          level: "error",
          text: (details?.exception?.description ?? details?.text ?? "Uncaught exception").slice(0, 4_000),
          at: now(),
        });
        break;
      }
      case "Network.requestWillBeSent": {
        const requestId = String(params.requestId ?? "");
        const request = params.request as { url?: string; method?: string } | undefined;
        if (!requestId || !request?.url) break;
        session.network.set(requestId, {
          tabId: session.tab.id,
          requestId,
          url: request.url,
          method: request.method ?? "GET",
          startedAt: now(),
        });
        if (session.network.size > 500) {
          const first = session.network.keys().next().value;
          if (first) session.network.delete(first);
        }
        break;
      }
      case "Network.responseReceived": {
        const requestId = String(params.requestId ?? "");
        const response = params.response as { status?: number; mimeType?: string } | undefined;
        const entry = session.network.get(requestId);
        if (entry && response) {
          entry.status = response.status;
          entry.mimeType = response.mimeType;
          entry.endedAt = now();
        }
        break;
      }
      case "Network.loadingFailed": {
        const requestId = String(params.requestId ?? "");
        const entry = session.network.get(requestId);
        if (entry) {
          entry.failed = true;
          entry.errorText = String(params.errorText ?? "failed");
          entry.endedAt = now();
        }
        break;
      }
      default:
        break;
    }
  }

  async #refreshTitle(session: PageSession): Promise<void> {
    const result = await this.#sessionCall<{ result?: { value?: string } }>(session, "Runtime.evaluate", {
      expression: "document.title",
      returnByValue: true,
    }).catch(() => null);
    const title = result?.result?.value;
    if (typeof title === "string" && title) session.tab.title = title;
  }

  async #send<T>(payload: { method: string; params: Record<string, unknown>; sessionId?: string }, timeoutMs = 30_000): Promise<T> {
    const ws = this.#browserWs;
    if (!ws || ws.readyState !== ws.OPEN) throw new Error("Browser is not connected");
    const callId = this.#nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#browserPending.delete(callId);
        reject(new Error(`${payload.method} timed out`));
      }, timeoutMs);
      this.#browserPending.set(callId, { resolve: resolve as (v: unknown) => void, reject, timer });
      ws.send(JSON.stringify({ id: callId, ...payload }));
    });
  }

  async #browserCall<T>(method: string, params: Record<string, unknown> = {}, timeoutMs = 30_000): Promise<T> {
    return this.#send<T>({ method, params }, timeoutMs);
  }

  async #sessionCall<T>(session: PageSession, method: string, params: Record<string, unknown> = {}, timeoutMs = 30_000): Promise<T> {
    return this.#send<T>({ method, params, sessionId: session.sessionId }, timeoutMs);
  }

  async stop(): Promise<void> {
    this.#connected = false;
    try {
      this.#browserWs?.close();
    } catch {
      // ignore
    }
    this.#browserWs = null;
    const child = this.#child;
    this.#child = null;
    if (child && !child.killed) {
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 2_000).unref();
    }
    this.#sessions.clear();
    this.#targetToTab.clear();
  }

  async status(): Promise<BrowserStatus> {
    return {
      runtime: "cdp",
      connected: this.#connected,
      executable: this.#executable ?? findChromiumExecutable() ?? undefined,
      version: this.#version,
      detail: this.#connected ? undefined : this.#executable ? "Browser is not running" : "Chrome/Chromium not found",
      tabs: await this.listTabs(),
    };
  }

  async listTabs(): Promise<BrowserTab[]> {
    return [...this.#sessions.values()].map((s) => ({ ...s.tab }));
  }

  async createTab(input: { url?: string; agentId?: string; viewport?: BrowserViewport } = {}): Promise<BrowserTab> {
    await this.start();
    const viewport = { ...DEFAULT_VIEWPORT, ...input.viewport };
    // CDP only accepts width/height here when asking for a separate browser window.
    // The runtime uses headless page targets, so apply the viewport below via emulation.
    const { targetId } = await this.#browserCall<{ targetId: string }>("Target.createTarget", {
      url: "about:blank",
    });
    const { sessionId } = await this.#browserCall<{ sessionId: string }>("Target.attachToTarget", {
      targetId,
      flatten: true,
    });
    const tab: BrowserTab = {
      id: id("tab"),
      title: "New tab",
      url: "about:blank",
      agentId: input.agentId,
      humanControlled: false,
      loading: false,
      createdAt: now(),
      updatedAt: now(),
      lastActiveAt: now(),
      frame: 0,
    };
    const session: PageSession = {
      tab,
      sessionId,
      targetId,
      viewport,
      console: [],
      network: new Map(),
      screencasting: false,
    };
    this.#sessions.set(tab.id, session);
    this.#targetToTab.set(targetId, tab.id);
    await this.#sessionCall(session, "Page.enable");
    await this.#sessionCall(session, "Runtime.enable");
    await this.#sessionCall(session, "Network.enable", { maxTotalBufferSize: 10_000_000 });
    await this.#sessionCall(session, "Emulation.setDeviceMetricsOverride", {
      width: viewport.width,
      height: viewport.height,
      deviceScaleFactor: viewport.deviceScaleFactor ?? 1,
      mobile: viewport.mobile ?? false,
    });
    if (this.#screencast) await this.#startScreencast(session, viewport);
    this.#emitTabs();
    if (input.url && input.url !== "about:blank") {
      return this.navigate(tab.id, input.url);
    }
    return { ...tab };
  }

  async #startScreencast(session: PageSession, viewport: BrowserViewport): Promise<void> {
    if (session.screencasting) return;
    session.screencasting = true;
    await this.#sessionCall(session, "Page.startScreencast", {
      format: "jpeg",
      quality: 60,
      maxWidth: viewport.width,
      maxHeight: viewport.height,
      everyNthFrame: 1,
    }).catch(() => {
      session.screencasting = false;
    });
  }

  async #stopScreencast(session: PageSession): Promise<void> {
    if (!session.screencasting) return;
    session.screencasting = false;
    await this.#sessionCall(session, "Page.stopScreencast").catch(() => undefined);
  }

  async closeTab(tabId: string): Promise<void> {
    const session = this.#require(tabId);
    await this.#browserCall("Target.closeTarget", { targetId: session.targetId }).catch(() => undefined);
    this.#sessions.delete(tabId);
    this.#targetToTab.delete(session.targetId);
    this.#emitTabs();
  }

  async navigate(tabId: string, url: string): Promise<BrowserTab> {
    const session = this.#require(tabId);
    const target = normalizeUrl(url);
    session.tab.loading = true;
    session.tab.error = undefined;
    session.tab.updatedAt = now();
    this.#emitTabs();
    try {
      await this.#sessionCall(session, "Page.navigate", { url: target });
      await this.#waitUntilReady(session, 30_000);
      session.tab.url = target;
      session.tab.loading = false;
      session.tab.lastActiveAt = now();
      await this.#refreshTitle(session);
      this.#emitTabs();
      return { ...session.tab };
    } catch (error) {
      session.tab.loading = false;
      session.tab.error = error instanceof Error ? error.message : String(error);
      this.#emitTabs();
      throw error;
    }
  }

  async reload(tabId: string): Promise<BrowserTab> {
    const session = this.#require(tabId);
    await this.#sessionCall(session, "Page.reload", { ignoreCache: false });
    await this.#waitUntilReady(session, 30_000);
    await this.#refreshTitle(session);
    session.tab.lastActiveAt = now();
    this.#emitTabs();
    return { ...session.tab };
  }

  async goBack(tabId: string): Promise<BrowserTab> {
    return this.#history(tabId, -1);
  }

  async goForward(tabId: string): Promise<BrowserTab> {
    return this.#history(tabId, 1);
  }

  async #history(tabId: string, delta: number): Promise<BrowserTab> {
    const session = this.#require(tabId);
    const history = await this.#sessionCall<{ currentIndex: number; entries: { id: number; url: string }[] }>(session, "Page.getNavigationHistory");
    const entry = history.entries[history.currentIndex + delta];
    if (!entry) return { ...session.tab };
    await this.#sessionCall(session, "Page.navigateToHistoryEntry", { entryId: entry.id });
    await this.#waitUntilReady(session, 30_000);
    session.tab.url = entry.url;
    session.tab.lastActiveAt = now();
    this.#emitTabs();
    return { ...session.tab };
  }

  async setViewport(tabId: string, viewport: BrowserViewport): Promise<void> {
    const session = this.#require(tabId);
    session.viewport = { ...session.viewport, ...viewport };
    await this.#sessionCall(session, "Emulation.setDeviceMetricsOverride", {
      width: session.viewport.width,
      height: session.viewport.height,
      deviceScaleFactor: session.viewport.deviceScaleFactor ?? 1,
      mobile: session.viewport.mobile ?? false,
    });
    if (session.screencasting) {
      await this.#stopScreencast(session);
      await this.#startScreencast(session, session.viewport);
    }
  }

  async setHumanControlled(tabId: string, humanControlled: boolean): Promise<BrowserTab> {
    const session = this.#require(tabId);
    session.tab.humanControlled = humanControlled;
    session.tab.updatedAt = now();
    this.#emitTabs();
    return { ...session.tab };
  }

  async screenshot(tabId: string, options: { fullPage?: boolean; quality?: number } = {}): Promise<BrowserFrame> {
    const session = this.#require(tabId);
    const result = await this.#sessionCall<{ data: string }>(session, "Page.captureScreenshot", {
      format: "jpeg",
      quality: options.quality ?? 75,
      captureBeyondViewport: options.fullPage ?? false,
    });
    session.tab.frame += 1;
    return {
      tabId,
      dataUrl: `data:image/jpeg;base64,${result.data}`,
      width: session.viewport.width,
      height: session.viewport.height,
      frame: session.tab.frame,
      at: now(),
    };
  }

  async evaluate(tabId: string, expression: string): Promise<{ ok: boolean; value?: unknown; error?: string }> {
    const session = this.#require(tabId);
    const result = await this.#sessionCall<{
      result?: { value?: unknown; description?: string; subtype?: string };
      exceptionDetails?: { text?: string; exception?: { description?: string } };
    }>(session, "Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
      timeout: 15_000,
    });
    if (result.exceptionDetails) {
      return {
        ok: false,
        error: result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? "Evaluation failed",
      };
    }
    const value = result.result?.value ?? result.result?.description;
    return { ok: true, value };
  }

  async click(tabId: string, selector: string): Promise<void> {
    const session = this.#require(tabId);
    const expression = `(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) throw new Error('No element matches ' + ${JSON.stringify(selector)});
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const rect = el.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    })()`;
    const point = await this.#sessionCall<{ result?: { value?: { x: number; y: number } }; exceptionDetails?: { text?: string } }>(
      session,
      "Runtime.evaluate",
      { expression, returnByValue: true, awaitPromise: true },
    );
    if (point.exceptionDetails || !point.result?.value) {
      throw new Error(`No element matches ${selector}`);
    }
    const { x, y } = point.result.value;
    await this.clickAt(tabId, x, y);
  }

  async clickAt(tabId: string, x: number, y: number): Promise<void> {
    const session = this.#require(tabId);
    await this.#sessionCall(session, "Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await this.#sessionCall(session, "Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
    await this.#sessionCall(session, "Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
    session.tab.lastActiveAt = now();
  }

  async wheel(tabId: string, x: number, y: number, deltaX: number, deltaY: number): Promise<void> {
    const session = this.#require(tabId);
    await this.#sessionCall(session, "Input.dispatchMouseEvent", {
      type: "mouseWheel",
      x,
      y,
      deltaX,
      deltaY,
    });
    session.tab.lastActiveAt = now();
  }

  async pressKey(tabId: string, key: string, text?: string): Promise<void> {
    const session = this.#require(tabId);
    const special: Record<string, { code: string; vk: number }> = {
      Enter: { code: "Enter", vk: 13 },
      Backspace: { code: "Backspace", vk: 8 },
      Tab: { code: "Tab", vk: 9 },
      Escape: { code: "Escape", vk: 27 },
      ArrowUp: { code: "ArrowUp", vk: 38 },
      ArrowDown: { code: "ArrowDown", vk: 40 },
      ArrowLeft: { code: "ArrowLeft", vk: 37 },
      ArrowRight: { code: "ArrowRight", vk: 39 },
      Delete: { code: "Delete", vk: 46 },
    };
    const mapped = special[key];
    if (mapped) {
      await this.#sessionCall(session, "Input.dispatchKeyEvent", {
        type: "keyDown",
        key,
        code: mapped.code,
        windowsVirtualKeyCode: mapped.vk,
        nativeVirtualKeyCode: mapped.vk,
      });
      await this.#sessionCall(session, "Input.dispatchKeyEvent", {
        type: "keyUp",
        key,
        code: mapped.code,
        windowsVirtualKeyCode: mapped.vk,
        nativeVirtualKeyCode: mapped.vk,
      });
    } else if (text ?? (key.length === 1 ? key : "")) {
      await this.#sessionCall(session, "Input.insertText", { text: text ?? key });
    }
    session.tab.lastActiveAt = now();
  }

  async type(tabId: string, selector: string, text: string, options: { submit?: boolean; clear?: boolean } = {}): Promise<void> {
    const session = this.#require(tabId);
    const focus = await this.evaluate(
      tabId,
      `(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) throw new Error('No element matches ' + ${JSON.stringify(selector)});
        el.scrollIntoView({ block: 'center', inline: 'center' });
        el.focus();
        if (${options.clear ? "true" : "false"}) {
          if ('value' in el) el.value = '';
          else el.textContent = '';
        }
        return true;
      })()`,
    );
    if (!focus.ok) throw new Error(focus.error ?? `No element matches ${selector}`);
    await this.#sessionCall(session, "Input.insertText", { text });
    if (options.submit) {
      await this.#sessionCall(session, "Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
      await this.#sessionCall(session, "Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
    }
    session.tab.lastActiveAt = now();
  }

  async waitFor(tabId: string, selector: string, timeoutMs = 15_000): Promise<void> {
    const session = this.#require(tabId);
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const result = await this.evaluate(
        tabId,
        `Boolean(document.querySelector(${JSON.stringify(selector)}))`,
      );
      if (result.ok && result.value === true) return;
      await delay(200);
    }
    throw new Error(`Timed out waiting for ${selector}`);
  }

  async getContent(tabId: string): Promise<{ url: string; title: string; text: string; html: string }> {
    const session = this.#require(tabId);
    const result = await this.evaluate(
      tabId,
      `({ url: location.href, title: document.title, text: (document.body?.innerText ?? '').slice(0, 200000), html: document.documentElement?.outerHTML.slice(0, 500000) ?? '' })`,
    );
    if (!result.ok) throw new Error(result.error ?? "Could not read page");
    const value = result.value as { url: string; title: string; text: string; html: string };
    session.tab.url = value.url;
    session.tab.title = value.title;
    session.tab.lastActiveAt = now();
    return value;
  }

  consoleEntries(tabId: string, limit = 100): BrowserConsoleEntry[] {
    const session = this.#require(tabId);
    return session.console.slice(-limit);
  }

  networkEntries(tabId: string, limit = 100): BrowserNetworkEntry[] {
    const session = this.#require(tabId);
    return [...session.network.values()].slice(-limit);
  }

  onFrame(listener: (frame: BrowserFrame) => void): () => void {
    this.#frameListeners.add(listener);
    return () => this.#frameListeners.delete(listener);
  }

  onTabs(listener: (tabs: BrowserTab[]) => void): () => void {
    this.#tabListeners.add(listener);
    return () => this.#tabListeners.delete(listener);
  }

  async #waitUntilReady(session: PageSession, timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const result = await this.#sessionCall<{ result?: { value?: string } }>(session, "Runtime.evaluate", {
        expression: "document.readyState",
        returnByValue: true,
      }).catch(() => null);
      if (result?.result?.value === "complete" || result?.result?.value === "interactive") return;
      await delay(150);
    }
  }

  #require(tabId: string): PageSession {
    const session = this.#sessions.get(tabId);
    if (!session) throw new Error(`Unknown browser tab: ${tabId}`);
    return session;
  }

  #emitTabs(): void {
    const tabs = [...this.#sessions.values()].map((s) => ({ ...s.tab }));
    for (const listener of this.#tabListeners) listener(tabs);
  }
}

/** Synchronous best-effort lookup for UI hints; the full resolver also checks npm Chromium. */
export function findChromiumExecutable(env: NodeJS.ProcessEnv = process.env): string | null {
  const explicit = env.OPENCREW_CHROMIUM_PATH;
  if (explicit && existsSync(explicit)) return explicit;
  const home = homedir();
  const candidates = [
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/snap/bin/chromium",
    "/opt/google/chrome/chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    join(home, "AppData", "Local", "Google", "Chrome", "Application", "chrome.exe"),
    join(home, ".cache", "opencrew", "chromium", "chrome"),
    join(home, ".opencrew", "chromium", "chrome"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

const UNSAFE_CHROMIUM_SWITCHES = new Set([
  "--allow-file-access",
  "--allow-file-access-from-files",
  "--allow-running-insecure-content",
  "--disable-gpu-sandbox",
  "--disable-seccomp-filter-sandbox",
  "--disable-setuid-sandbox",
  "--disable-site-isolation-trials",
  "--disable-web-security",
  "--ignore-certificate-errors",
  "--ignore-urlfetcher-cert-requests",
  "--no-sandbox",
]);

/** Keep bundled Chromium defaults from disabling browser security boundaries. */
export function secureChromiumRecommendedArgs(args: string[], runningAsRoot = false): string[] {
  if (runningAsRoot) {
    throw new Error("Refusing to launch Chromium as root without its sandbox. Run OpenCrew as an unprivileged user.");
  }
  const safe = args.filter((arg) => {
    const flag = arg.split("=", 1)[0]!.toLowerCase();
    if (!flag.startsWith("--") || flag.startsWith("--headless")) return false;
    if (UNSAFE_CHROMIUM_SWITCHES.has(flag)) return false;
    if (flag === "--disable-features" || flag === "--enable-features") return false;
    if (flag === "--user-data-dir" || flag === "--remote-debugging-port" || flag === "--remote-debugging-address") return false;
    if (flag === "--no-zygote") return false;
    return true;
  });
  return safe;
}

export function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "about:blank";
  if (/^(?:file|data|javascript|blob|filesystem|chrome|chrome-extension|chrome-untrusted|devtools|view-source|ftp|ws|wss):/i.test(trimmed)) {
    throw new Error("Only HTTP(S) pages and about:blank are allowed in the browser");
  }
  if (/^about:blank$/i.test(trimmed)) return "about:blank";
  if (/^https?:\/\//i.test(trimmed)) {
    const url = new URL(trimmed);
    if ((url.protocol !== "http:" && url.protocol !== "https:") || !url.hostname) {
      throw new Error("Invalid browser URL");
    }
    return trimmed;
  }
  if (/^[\w-]+(\.[\w-]+)+([/?#].*)?$/i.test(trimmed)) return `https://${trimmed}`;
  return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function platformChromiumHint(): string {
  const p = platform();
  if (p === "darwin") return "brew install --cask chromium";
  if (p === "win32") return "winget install Hibbiki.Chromium";
  return "sudo apt install chromium  # or your distro's Chromium/Chrome package";
}