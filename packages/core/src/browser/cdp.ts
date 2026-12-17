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
  DetectedBrowserChallenge,
} from "@opencrew/contracts";
import { CHALLENGE_EVAL_SCRIPT, computeWidgetCheckbox, parseChallengeEvaluation } from "./security-check";
import { dataPaths } from "../paths";
import { mcpEnvironmentWithoutControlCredentials } from "../providers/mcp-config";
import { redactText } from "../redact";
import { resolveChromium } from "./chromium";
import {
  assertBrowserNavigationUrl,
  assertBrowserNavigationUrlAsync,
  buildSafeChromiumArgs,
  clampViewport,
  sanitizeConsoleText,
  sanitizeNetworkUrl,
  shouldBlockBrowserSubrequest,
  validateBrowserExpression,
  validateSelector,
} from "./security";
import { id, now } from "../util";

const MAX_BROWSER_TABS = 24;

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
  browserContextId?: string;
  explicitNavigateUrl?: string;
  viewport: BrowserViewport;
  console: BrowserConsoleEntry[];
  network: Map<string, BrowserNetworkEntry>;
  requestUrls: Map<string, string>;
  screencasting: boolean;
  /** Frame ids acknowledged to keep the screencast flowing. */
  lastFrame?: number;
}

const DEFAULT_VIEWPORT: BrowserViewport = { width: 1280, height: 800, deviceScaleFactor: 1 };

/**
 * Headless Chromium browser runtime driven over the Chrome DevTools Protocol.
 *
 * One Chromium process hosts all tabs. Each tab is a page target with its own CDP session
 * and per-agent ephemeral BrowserContext so navigation, cookies, storage, input,
 * evaluation, screenshots, console and network capture stay isolated.
 */
export class CdpBrowserRuntime implements BrowserRuntime {
  readonly kind = "cdp" as const;
  #child: ChildProcess | null = null;
  #browserWs: WebSocket | null = null;
  #browserPending = new Map<number, PendingCall>();
  #nextId = 1;
  #sessions = new Map<string, PageSession>();
  #targetToTab = new Map<string, string>();
  #agentContexts = new Map<string, string>();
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
    const resolved = await resolveChromium();
    if (!resolved) {
      throw new Error(
        "No Chrome/Chromium found. Install one or set OPENCREW_CHROMIUM_PATH. " +
          "On Debian/Ubuntu: sudo apt install chromium. On macOS: brew install --cask chromium.",
      );
    }
    const executable = resolved.executable;
    this.#executable = executable;
    await mkdir(this.#profileDir, { recursive: true, mode: 0o700 });
    const args = buildSafeChromiumArgs(resolved.args, this.#profileDir);
    const child = spawn(executable, args, {
      env: mcpEnvironmentWithoutControlCredentials({ ...process.env, ...resolved.env, NO_COLOR: "1" }),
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
    await this.#browserCall("Target.setDiscoverTargets", { discover: true }).catch(() => undefined);
    await this.#browserCall("Browser.setDownloadBehavior", { behavior: "deny" }).catch(() => undefined);
    const version = await this.#browserCall<{ product?: string }>("Browser.getVersion").catch(() => null);
    this.#version = version?.product;
    child.on("exit", () => {
      this.#connected = false;
      this.#sessions.clear();
      this.#targetToTab.clear();
      this.#agentContexts.clear();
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
    if (event.method === "Target.targetCreated") {
      const info = (event.params as { targetInfo?: { targetId?: string; type?: string; openerId?: string } })?.targetInfo;
      if (info?.targetId && info.openerId && this.#targetToTab.has(info.openerId)) {
        // Close unauthorized popups / window.open windows opened by untrusted pages.
        void this.#browserCall("Target.closeTarget", { targetId: info.targetId }).catch(() => undefined);
      }
      return;
    }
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
      case "Fetch.requestPaused": {
        void this.#handleFetchPaused(session, params);
        break;
      }
      case "Page.javascriptDialogOpening": {
        const msg = sanitizeConsoleText(String(params.message ?? ""));
        session.console.push({
          tabId: session.tab.id,
          level: "warning",
          text: `[security] Auto-dismissed JS dialog (${String(params.type ?? "alert")}): ${msg}`,
          at: now(),
        });
        if (session.console.length > 500) session.console.splice(0, session.console.length - 500);
        void this.#sessionCall(session, "Page.handleJavaScriptDialog", { accept: false }).catch(() => undefined);
        break;
      }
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
        const rawText = args
          .map((arg) => (arg.value !== undefined ? String(arg.value) : arg.description ?? ""))
          .join(" ");
        session.console.push({
          tabId: session.tab.id,
          level: type === "error" ? "error" : type === "warning" ? "warning" : type === "debug" ? "debug" : type === "info" ? "info" : "log",
          text: sanitizeConsoleText(rawText),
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
          text: sanitizeConsoleText(details?.exception?.description ?? details?.text ?? "Uncaught exception"),
          at: now(),
        });
        if (session.console.length > 500) session.console.splice(0, session.console.length - 500);
        break;
      }
      case "Network.requestWillBeSent": {
        const requestId = String(params.requestId ?? "");
        const request = params.request as { url?: string; method?: string } | undefined;
        if (!requestId || !request?.url) break;
        session.network.set(requestId, {
          tabId: session.tab.id,
          requestId,
          url: sanitizeNetworkUrl(request.url),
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

  async #handleFetchPaused(session: PageSession, params: Record<string, unknown>): Promise<void> {
    const requestId = String(params.requestId ?? "");
    if (!requestId) return;
    const request = (params.request as { url?: string; headers?: Record<string, string> } | undefined) ?? {};
    const requestUrl = String(request.url ?? "");
    const redirectedRequestId = typeof params.redirectedRequestId === "string" ? params.redirectedRequestId : undefined;

    try {
      session.requestUrls.set(requestId, requestUrl);
      if (session.requestUrls.size > 500) {
        const oldest = session.requestUrls.keys().next().value;
        if (oldest) session.requestUrls.delete(oldest);
      }

      const headers = request.headers ?? {};
      const originHeader = headers.Origin ?? headers.origin ?? headers.Referer ?? headers.referer;
      let initiatorOrigin: string | undefined;
      if (originHeader) {
        try {
          initiatorOrigin = new URL(originHeader).origin;
        } catch {
          initiatorOrigin = undefined;
        }
      }
      const redirectedFromUrl = redirectedRequestId ? session.requestUrls.get(redirectedRequestId) : undefined;
      const blockedReason = await shouldBlockBrowserSubrequest({
        requestUrl,
        agentId: session.tab.agentId,
        tabUrl: session.tab.url,
        explicitNavigateUrl: session.explicitNavigateUrl,
        initiatorOrigin,
        redirectedFromUrl,
        resourceType: typeof params.resourceType === "string" ? params.resourceType : undefined,
      });

      if (blockedReason) {
        session.console.push({
          tabId: session.tab.id,
          level: "warning",
          text: `[security] ${blockedReason}: ${sanitizeNetworkUrl(requestUrl)}`,
          at: now(),
        });
        if (session.console.length > 500) session.console.splice(0, session.console.length - 500);
        await this.#sessionCall(session, "Fetch.failRequest", { requestId, errorReason: "AccessDenied" }).catch(() => undefined);
        return;
      }
      await this.#sessionCall(session, "Fetch.continueRequest", { requestId }).catch(() => undefined);
    } catch {
      await this.#sessionCall(session, "Fetch.failRequest", { requestId, errorReason: "AccessDenied" }).catch(() => undefined);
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
    this.#agentContexts.clear();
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

  async #contextForAgent(agentId?: string): Promise<string | undefined> {
    if (!agentId) return undefined;
    const existing = this.#agentContexts.get(agentId);
    if (existing) return existing;
    const created = await this.#browserCall<{ browserContextId: string }>("Target.createBrowserContext", {
      disposeOnDetach: true,
    }).catch(() => null);
    if (!created?.browserContextId) return undefined;
    this.#agentContexts.set(agentId, created.browserContextId);
    await this.#browserCall("Browser.setDownloadBehavior", {
      behavior: "deny",
      browserContextId: created.browserContextId,
    }).catch(() => undefined);
    return created.browserContextId;
  }

  async createTab(input: { url?: string; agentId?: string; viewport?: BrowserViewport } = {}): Promise<BrowserTab> {
    if (this.#sessions.size >= MAX_BROWSER_TABS) {
      throw new Error(`Browser tab limit reached (${MAX_BROWSER_TABS})`);
    }
    const initialTarget = input.url && input.url !== "about:blank" ? normalizeUrl(input.url) : undefined;
    if (initialTarget) {
      await assertBrowserNavigationUrlAsync(initialTarget, { agentId: input.agentId });
    }
    await this.start();
    const viewport = clampViewport(input.viewport);
    const browserContextId = await this.#contextForAgent(input.agentId);
    const { targetId } = await this.#browserCall<{ targetId: string }>("Target.createTarget", {
      url: "about:blank",
      width: viewport.width,
      height: viewport.height,
      ...(browserContextId ? { browserContextId } : {}),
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
      browserContextId,
      viewport,
      console: [],
      network: new Map(),
      requestUrls: new Map(),
      screencasting: false,
    };
    this.#sessions.set(tab.id, session);
    this.#targetToTab.set(targetId, tab.id);
    await this.#sessionCall(session, "Page.enable");
    await this.#sessionCall(session, "Runtime.enable");
    await this.#sessionCall(session, "DOM.enable").catch(() => undefined);
    await this.#sessionCall(session, "Network.enable", { maxTotalBufferSize: 10_000_000 });
    await this.#sessionCall(session, "Fetch.enable", {
      patterns: [{ urlPattern: "*", requestStage: "Request" }],
    });
    await this.#sessionCall(session, "Emulation.setDeviceMetricsOverride", {
      width: viewport.width,
      height: viewport.height,
      deviceScaleFactor: viewport.deviceScaleFactor ?? 1,
      mobile: viewport.mobile ?? false,
    });
    if (this.#screencast) await this.#startScreencast(session, viewport);
    this.#emitTabs();
    if (initialTarget) {
      try {
        return await this.navigate(tab.id, initialTarget);
      } catch (err) {
        await this.closeTab(tab.id).catch(() => undefined);
        throw err;
      }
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
    await assertBrowserNavigationUrlAsync(target, { agentId: session.tab.agentId });
    session.explicitNavigateUrl = target;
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
    await assertBrowserNavigationUrlAsync(entry.url, { agentId: session.tab.agentId });
    session.explicitNavigateUrl = entry.url;
    await this.#sessionCall(session, "Page.navigateToHistoryEntry", { entryId: entry.id });
    await this.#waitUntilReady(session, 30_000);
    session.tab.url = entry.url;
    session.tab.lastActiveAt = now();
    this.#emitTabs();
    return { ...session.tab };
  }

  async setViewport(tabId: string, viewport: BrowserViewport): Promise<void> {
    const session = this.#require(tabId);
    session.viewport = clampViewport({ ...session.viewport, ...viewport });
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
    const safeExpr = validateBrowserExpression(expression);
    const result = await this.#sessionCall<{
      result?: { value?: unknown; description?: string; subtype?: string };
      exceptionDetails?: { text?: string; exception?: { description?: string } };
    }>(session, "Runtime.evaluate", {
      expression: safeExpr,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
      timeout: 15_000,
    });
    if (result.exceptionDetails) {
      return {
        ok: false,
        error: redactText(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? "Evaluation failed"),
      };
    }
    const rawValue = result.result?.value ?? result.result?.description;
    return { ok: true, value: redactStringsDeep(rawValue) };
  }

  async click(tabId: string, selector: string): Promise<void> {
    const session = this.#require(tabId);
    const safeSelector = validateSelector(selector);
    const expression = `(() => {
      const el = document.querySelector(${JSON.stringify(safeSelector)});
      if (!el) throw new Error('No element matches ' + ${JSON.stringify(safeSelector)});
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const rect = el.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    })()`;
    const point = await this.#sessionCall<{ result?: { value?: { x: number; y: number } }; exceptionDetails?: { text?: string } }>(
      session,
      "Runtime.evaluate",
      { expression, returnByValue: true, awaitPromise: true, timeout: 10_000 },
    );
    if (point.exceptionDetails || !point.result?.value) {
      throw new Error(`No element matches ${safeSelector}`);
    }
    const { x, y } = point.result.value;
    await this.clickAt(tabId, x, y);
  }

  async clickAt(tabId: string, x: number, y: number): Promise<void> {
    const session = this.#require(tabId);
    const cx = Number.isFinite(x) ? Math.max(0, Math.min(3840, x)) : 0;
    const cy = Number.isFinite(y) ? Math.max(0, Math.min(2160, y)) : 0;
    await this.#sessionCall(session, "Input.dispatchMouseEvent", { type: "mouseMoved", x: cx, y: cy });
    await this.#sessionCall(session, "Input.dispatchMouseEvent", { type: "mousePressed", x: cx, y: cy, button: "left", clickCount: 1 });
    await this.#sessionCall(session, "Input.dispatchMouseEvent", { type: "mouseReleased", x: cx, y: cy, button: "left", clickCount: 1 });
    session.tab.lastActiveAt = now();
  }

  async drag(tabId: string, fromX: number, fromY: number, toX: number, toY: number): Promise<void> {
    const session = this.#require(tabId);
    const sx = Number.isFinite(fromX) ? Math.max(0, Math.min(3840, fromX)) : 0;
    const sy = Number.isFinite(fromY) ? Math.max(0, Math.min(2160, fromY)) : 0;
    const ex = Number.isFinite(toX) ? Math.max(0, Math.min(3840, toX)) : 0;
    const ey = Number.isFinite(toY) ? Math.max(0, Math.min(2160, toY)) : 0;
    await this.#sessionCall(session, "Input.dispatchMouseEvent", { type: "mouseMoved", x: sx, y: sy });
    await this.#sessionCall(session, "Input.dispatchMouseEvent", { type: "mousePressed", x: sx, y: sy, button: "left", clickCount: 1 });
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      const mx = Math.round(sx + ((ex - sx) * i) / steps);
      const my = Math.round(sy + ((ey - sy) * i) / steps);
      await this.#sessionCall(session, "Input.dispatchMouseEvent", { type: "mouseMoved", x: mx, y: my, buttons: 1 });
      await delay(16);
    }
    await this.#sessionCall(session, "Input.dispatchMouseEvent", { type: "mouseReleased", x: ex, y: ey, button: "left", clickCount: 1 });
    session.tab.lastActiveAt = now();
  }

  async wheel(tabId: string, x: number, y: number, deltaX: number, deltaY: number): Promise<void> {
    const session = this.#require(tabId);
    await this.#sessionCall(session, "Input.dispatchMouseEvent", {
      type: "mouseWheel",
      x: Number.isFinite(x) ? Math.max(0, Math.min(3840, x)) : 0,
      y: Number.isFinite(y) ? Math.max(0, Math.min(2160, y)) : 0,
      deltaX: Number.isFinite(deltaX) ? Math.max(-5000, Math.min(5000, deltaX)) : 0,
      deltaY: Number.isFinite(deltaY) ? Math.max(-5000, Math.min(5000, deltaY)) : 0,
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
    } else {
      const insertValue = (text ?? (key.length === 1 ? key : "")).slice(0, 10_000);
      if (insertValue) {
        await this.#sessionCall(session, "Input.insertText", { text: insertValue });
      }
    }
    session.tab.lastActiveAt = now();
  }

  async type(tabId: string, selector: string, text: string, options: { submit?: boolean; clear?: boolean } = {}): Promise<void> {
    this.#require(tabId);
    const safeSelector = validateSelector(selector);
    if (typeof text !== "string" || text.length > 100_000) {
      throw new Error("Input text must be a string up to 100 KB");
    }
    const focus = await this.evaluate(
      tabId,
      `(() => {
        const el = document.querySelector(${JSON.stringify(safeSelector)});
        if (!el) throw new Error('No element matches ' + ${JSON.stringify(safeSelector)});
        el.scrollIntoView({ block: 'center', inline: 'center' });
        el.focus();
        if (${options.clear ? "true" : "false"}) {
          if ('value' in el) el.value = '';
          else el.textContent = '';
        }
        return true;
      })()`,
    );
    if (!focus.ok) throw new Error(focus.error ?? `No element matches ${safeSelector}`);
    await this.#sessionCall(this.#require(tabId), "Input.insertText", { text });
    if (options.submit) {
      await this.#sessionCall(this.#require(tabId), "Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
      await this.#sessionCall(this.#require(tabId), "Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
    }
    this.#require(tabId).tab.lastActiveAt = now();
  }

  async waitFor(tabId: string, selector: string, timeoutMs = 15_000): Promise<void> {
    this.#require(tabId);
    const safeSelector = validateSelector(selector);
    const boundedTimeout = Number.isFinite(timeoutMs) ? Math.max(100, Math.min(60_000, timeoutMs)) : 15_000;
    const deadline = Date.now() + boundedTimeout;
    while (Date.now() < deadline) {
      const result = await this.evaluate(
        tabId,
        `Boolean(document.querySelector(${JSON.stringify(safeSelector)}))`,
      );
      if (result.ok && result.value === true) return;
      await delay(200);
    }
    throw new Error(`Timed out waiting for ${safeSelector}`);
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

  async detectChallenge(tabId: string): Promise<DetectedBrowserChallenge | null> {
    const session = this.#require(tabId);
    if (!session.tab.url.startsWith("http://") && !session.tab.url.startsWith("https://")) {
      return null;
    }
    try {
      const result = await this.#sessionCall<{ result?: { value?: unknown } }>(
        session,
        "Runtime.evaluate",
        { expression: CHALLENGE_EVAL_SCRIPT, returnByValue: true, awaitPromise: false, timeout: 1_000 },
        1_500,
      );
      const parsed = parseChallengeEvaluation(result?.result?.value);
      if (!parsed.detected) return null;
      if (!parsed.turnstileField || parsed.detected.puzzle) return parsed.detected;
      const box = await this.#findTurnstileFrameBox(session);
      if (!box) return parsed.detected.signal === "turnstile-field" ? null : parsed.detected;
      return {
        ...parsed.detected,
        checkbox: computeWidgetCheckbox(box, parsed.viewport),
      };
    } catch {
      return null;
    }
  }

  async #findTurnstileFrameBox(
    session: PageSession,
  ): Promise<{ left: number; top: number; width: number; height: number } | null> {
    try {
      const frameIds: string[] = [];
      const collect = (node: { frame?: { id?: string }; childFrames?: unknown[] } | undefined) => {
        if (!node) return;
        if (node.frame?.id) frameIds.push(node.frame.id);
        for (const child of node.childFrames ?? []) {
          collect(child as { frame?: { id?: string }; childFrames?: unknown[] });
        }
      };
      const treeRes = await this.#sessionCall<{ frameTree?: { frame?: { id?: string }; childFrames?: unknown[] } }>(
        session,
        "Page.getFrameTree",
        {},
        1_000,
      ).catch(() => null);
      collect(treeRes?.frameTree);
      const targetRes = await this.#browserCall<{ targetInfos?: { targetId: string; type: string }[] }>(
        "Target.getTargets",
        {},
        1_000,
      ).catch(() => null);
      for (const info of targetRes?.targetInfos ?? []) {
        if (info.type === "iframe" && info.targetId) frameIds.push(info.targetId);
      }
      const rootId = treeRes?.frameTree?.frame?.id;
      const candidateIds = Array.from(new Set(frameIds.filter((fid) => fid !== rootId))).slice(0, 12);
      for (const frameId of candidateIds) {
        const owner = await this.#sessionCall<{ backendNodeId?: number }>(session, "DOM.getFrameOwner", { frameId }, 800).catch(
          () => null,
        );
        if (!owner?.backendNodeId) continue;
        const described = await this.#sessionCall<{ node?: { attributes?: string[] } }>(
          session,
          "DOM.describeNode",
          { backendNodeId: owner.backendNodeId },
          800,
        ).catch(() => null);
        const attrs = described?.node?.attributes ?? [];
        let src = "";
        for (let i = 0; i < attrs.length - 1; i += 2) {
          if (attrs[i] === "src") {
            src = attrs[i + 1] ?? "";
            break;
          }
        }
        if (!/challenges\.cloudflare\.com/.test(src)) continue;
        const model = await this.#sessionCall<{ model?: { border?: number[] } }>(
          session,
          "DOM.getBoxModel",
          { backendNodeId: owner.backendNodeId },
          800,
        ).catch(() => null);
        const border = model?.model?.border;
        if (!Array.isArray(border) || border.length < 8) continue;
        const xs = border.filter((_, idx) => idx % 2 === 0);
        const ys = border.filter((_, idx) => idx % 2 === 1);
        const left = Math.min(...xs);
        const top = Math.min(...ys);
        const width = Math.max(...xs) - left;
        const height = Math.max(...ys) - top;
        if (width > 20 && height > 20) return { left, top, width, height };
      }
    } catch {
      // Ignore frame inspection failure
    }
    return null;
  }

  consoleEntries(tabId: string, limit = 100): BrowserConsoleEntry[] {
    const session = this.#require(tabId);
    const bounded = Number.isFinite(limit) ? Math.max(1, Math.min(500, Math.floor(limit))) : 100;
    return session.console.slice(-bounded);
  }

  networkEntries(tabId: string, limit = 100): BrowserNetworkEntry[] {
    const session = this.#require(tabId);
    const bounded = Number.isFinite(limit) ? Math.max(1, Math.min(500, Math.floor(limit))) : 100;
    return [...session.network.values()].slice(-bounded);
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

export function normalizeUrl(input: string): string {
  if (/[\x00-\x1f\x7f]/.test(input)) {
    throw new Error("Blocked browser URL containing control characters");
  }
  const trimmed = input.trim();
  if (!trimmed || trimmed === "about:blank") return "about:blank";
  if (/^(?:file|javascript|vbscript|chrome|chrome-extension|chrome-untrusted|devtools|view-source|blob|filesystem|about):/i.test(trimmed)) {
    throw new Error(`Blocked unsafe URL scheme in browser navigation`);
  }
  if (/^(https?:\/\/|data:text\/(?:html|plain)|data:image\/(?:png|jpeg|webp|gif))/i.test(trimmed)) {
    assertBrowserNavigationUrl(trimmed);
    return trimmed;
  }
  if (/^data:/i.test(trimmed)) {
    throw new Error("Blocked non-text/non-image data URL in browser navigation");
  }
  if (/^[\w-]+(\.[\w-]+)+([/?#].*)?$/i.test(trimmed)) {
    const candidate = `https://${trimmed}`;
    assertBrowserNavigationUrl(candidate);
    return candidate;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
}

function redactStringsDeep(value: unknown, depth = 0): unknown {
  if (depth > 16 || value === null || value === undefined) return value;
  if (typeof value === "string") return redactText(value);
  if (Array.isArray(value)) return value.map((item) => redactStringsDeep(item, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = redactStringsDeep(v, depth + 1);
    }
    return out;
  }
  return value;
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