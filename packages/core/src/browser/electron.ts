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
import { CHALLENGE_EVAL_SCRIPT, parseChallengeEvaluation } from "./security-check";
import { normalizeUrl } from "./cdp";
import { redactText } from "../redact";
import {
  assertBrowserNavigationUrl,
  assertBrowserNavigationUrlAsync,
  clampViewport,
  sanitizeConsoleText,
  validateBrowserExpression,
  validateSelector,
} from "./security";
import { now } from "../util";

const MAX_ELECTRON_TABS = 24;

/**
 * Structural subset of Electron used by the host adapter. Keeping this as a local
 * interface means @opencrew/core never imports Electron and stays runnable in Node.
 */
export interface ElectronBrowserHost {
  createTab(options: { url: string; show: boolean; width: number; height: number; agentId?: string }): Promise<ElectronTabHandle>;
}

export interface ElectronTabHandle {
  id: string;
  loadURL(url: string): Promise<void>;
  reload(): void;
  goBack(): void;
  goForward(): void;
  close(): void;
  setZoomFactor?(factor: number): void;
  capturePage(): Promise<{ toJPEG(quality: number): Buffer; getSize(): { width: number; height: number } }>;
  executeJavaScript(code: string): Promise<unknown>;
  getURL(): string;
  getTitle(): string;
  openDevTools?(): void;
  on(event: "did-start-loading" | "did-stop-loading" | "page-title-updated" | "did-navigate" | "console-message" | "destroyed", listener: (...args: unknown[]) => void): void;
  /** Send a trusted input event through webContents.sendInputEvent. */
  sendInputEvent(event: Record<string, unknown>): void;
  /** Insert text through webContents.insertText. */
  insertText(text: string): void;
  focus(): void;
}

/**
 * Electron-backed BrowserRuntime.
 *
 * An Electron shell constructs its own WebContentsView tabs and hands this adapter a
 * factory. The same BrowserRuntime contract means the web UI, MCP tools and protocol
 * keep working unchanged — only the pixels come from native Electron views.
 */
export class ElectronBrowserRuntime implements BrowserRuntime {
  readonly kind = "electron" as const;
  #tabs = new Map<string, { tab: BrowserTab; handle: ElectronTabHandle; console: BrowserConsoleEntry[]; network: BrowserNetworkEntry[] }>();
  #frameListeners = new Set<(frame: BrowserFrame) => void>();
  #tabListeners = new Set<(tabs: BrowserTab[]) => void>();
  #started = false;

  constructor(private readonly host: ElectronBrowserHost) {}

  async start(): Promise<void> {
    this.#started = true;
  }

  async stop(): Promise<void> {
    for (const { handle } of this.#tabs.values()) {
      try {
        handle.close();
      } catch {
        // ignore
      }
    }
    this.#tabs.clear();
    this.#started = false;
    this.#emitTabs();
  }

  async status(): Promise<BrowserStatus> {
    return {
      runtime: "electron",
      connected: this.#started,
      version: "Electron WebContentsView",
      tabs: await this.listTabs(),
    };
  }

  async listTabs(): Promise<BrowserTab[]> {
    return [...this.#tabs.values()].map((entry) => ({ ...entry.tab }));
  }

  async createTab(input: { url?: string; agentId?: string; viewport?: BrowserViewport } = {}): Promise<BrowserTab> {
    if (this.#tabs.size >= MAX_ELECTRON_TABS) {
      throw new Error(`Browser tab limit reached (${MAX_ELECTRON_TABS})`);
    }
    const viewport = clampViewport(input.viewport);
    const target = normalizeUrl(input.url ?? "about:blank");
    await assertBrowserNavigationUrlAsync(target, { agentId: input.agentId });
    const handle = await this.host.createTab({
      url: target,
      show: false,
      width: viewport.width,
      height: viewport.height,
      agentId: input.agentId,
    });
    const tab: BrowserTab = {
      id: handle.id,
      title: handle.getTitle() || "New tab",
      url: handle.getURL() || target,
      agentId: input.agentId,
      humanControlled: false,
      loading: false,
      createdAt: now(),
      updatedAt: now(),
      lastActiveAt: now(),
      frame: 0,
    };
    const console: BrowserConsoleEntry[] = [];
    const network: BrowserNetworkEntry[] = [];
    this.#tabs.set(tab.id, { tab, handle, console, network });

    handle.on("did-start-loading", () => {
      tab.loading = true;
      tab.updatedAt = now();
      this.#emitTabs();
    });
    handle.on("did-stop-loading", () => {
      tab.loading = false;
      tab.url = handle.getURL();
      tab.title = handle.getTitle();
      tab.updatedAt = now();
      this.#emitTabs();
      void this.#capture(tab.id);
    });
    handle.on("page-title-updated", (title) => {
      tab.title = typeof title === "string" ? title : handle.getTitle();
      tab.updatedAt = now();
      this.#emitTabs();
    });
    handle.on("did-navigate", (url) => {
      if (typeof url === "string") {
        try {
          assertBrowserNavigationUrl(url, { agentId: tab.agentId });
          tab.url = url;
        } catch (err) {
          console.push({
            tabId: tab.id,
            level: "warning",
            text: `[security] ${err instanceof Error ? err.message : "Blocked navigation"}`,
            at: now(),
          });
          void handle.loadURL("about:blank").catch(() => undefined);
          tab.url = "about:blank";
        }
      }
      tab.lastActiveAt = now();
      tab.updatedAt = now();
      this.#emitTabs();
      void this.#capture(tab.id);
    });
    handle.on("console-message", (...args) => {
      const level = Number(args[1] ?? 0);
      const message = String(args[2] ?? "");
      console.push({
        tabId: tab.id,
        level: level >= 3 ? "error" : level === 2 ? "warning" : "log",
        text: sanitizeConsoleText(message),
        at: now(),
      });
      if (console.length > 500) console.splice(0, console.length - 500);
    });
    handle.on("destroyed", () => {
      this.#tabs.delete(tab.id);
      this.#emitTabs();
    });

    this.#emitTabs();
    return { ...tab };
  }

  async #capture(tabId: string): Promise<void> {
    const entry = this.#tabs.get(tabId);
    if (!entry) return;
    try {
      const image = await entry.handle.capturePage();
      const size = image.getSize();
      entry.tab.frame += 1;
      const frame: BrowserFrame = {
        tabId,
        dataUrl: `data:image/jpeg;base64,${image.toJPEG(60).toString("base64")}`,
        width: size.width,
        height: size.height,
        frame: entry.tab.frame,
        at: now(),
      };
      for (const listener of this.#frameListeners) listener(frame);
    } catch {
      // Page may be mid-navigation.
    }
  }

  async closeTab(tabId: string): Promise<void> {
    const entry = this.#require(tabId);
    entry.handle.close();
    this.#tabs.delete(tabId);
    this.#emitTabs();
  }

  async navigate(tabId: string, url: string): Promise<BrowserTab> {
    const entry = this.#require(tabId);
    const target = normalizeUrl(url);
    await assertBrowserNavigationUrlAsync(target, { agentId: entry.tab.agentId });
    entry.tab.loading = true;
    entry.tab.updatedAt = now();
    this.#emitTabs();
    await entry.handle.loadURL(target);
    entry.tab.url = entry.handle.getURL() || target;
    entry.tab.title = entry.handle.getTitle();
    entry.tab.loading = false;
    entry.tab.lastActiveAt = now();
    this.#emitTabs();
    await this.#capture(tabId);
    return { ...entry.tab };
  }

  async reload(tabId: string): Promise<BrowserTab> {
    const entry = this.#require(tabId);
    entry.handle.reload();
    void this.#capture(tabId);
    return { ...entry.tab };
  }

  async goBack(tabId: string): Promise<BrowserTab> {
    const entry = this.#require(tabId);
    entry.handle.goBack();
    void this.#capture(tabId);
    return { ...entry.tab };
  }

  async goForward(tabId: string): Promise<BrowserTab> {
    const entry = this.#require(tabId);
    entry.handle.goForward();
    void this.#capture(tabId);
    return { ...entry.tab };
  }

  async setViewport(tabId: string, viewport: BrowserViewport): Promise<void> {
    // Electron views are sized by the shell; this is a hint the host may honor.
    const entry = this.#require(tabId);
    const clamped = clampViewport(viewport);
    entry.handle.setZoomFactor?.(clamped.deviceScaleFactor ?? 1);
  }

  async setHumanControlled(tabId: string, humanControlled: boolean): Promise<BrowserTab> {
    const entry = this.#require(tabId);
    entry.tab.humanControlled = humanControlled;
    entry.tab.updatedAt = now();
    if (humanControlled) entry.handle.focus();
    this.#emitTabs();
    return { ...entry.tab };
  }

  async screenshot(tabId: string): Promise<BrowserFrame> {
    const entry = this.#require(tabId);
    const image = await entry.handle.capturePage();
    const size = image.getSize();
    entry.tab.frame += 1;
    return {
      tabId,
      dataUrl: `data:image/jpeg;base64,${image.toJPEG(75).toString("base64")}`,
      width: size.width,
      height: size.height,
      frame: entry.tab.frame,
      at: now(),
    };
  }

  async evaluate(tabId: string, expression: string): Promise<{ ok: boolean; value?: unknown; error?: string }> {
    const entry = this.#require(tabId);
    const safeExpr = validateBrowserExpression(expression);
    try {
      const value = await Promise.race([
        entry.handle.executeJavaScript(safeExpr),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("JavaScript evaluation timed out")), 15_000)),
      ]);
      return { ok: true, value: typeof value === "string" ? redactText(value) : value };
    } catch (error) {
      return { ok: false, error: redactText(error instanceof Error ? error.message : String(error)) };
    }
  }

  async click(tabId: string, selector: string): Promise<void> {
    const entry = this.#require(tabId);
    const safeSelector = validateSelector(selector);
    const point = (await Promise.race([
      entry.handle.executeJavaScript(`(() => {
        const el = document.querySelector(${JSON.stringify(safeSelector)});
        if (!el) throw new Error('No element matches ' + ${JSON.stringify(safeSelector)});
        el.scrollIntoView({ block: 'center', inline: 'center' });
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
      })()`),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Click timed out")), 10_000)),
    ])) as { x: number; y: number };
    await this.clickAt(tabId, point.x, point.y);
  }

  async clickAt(tabId: string, x: number, y: number): Promise<void> {
    const entry = this.#require(tabId);
    const rx = Number.isFinite(x) ? Math.max(0, Math.min(3840, Math.round(x))) : 0;
    const ry = Number.isFinite(y) ? Math.max(0, Math.min(2160, Math.round(y))) : 0;
    entry.handle.sendInputEvent({ type: "mouseDown", x: rx, y: ry, button: "left", clickCount: 1 });
    entry.handle.sendInputEvent({ type: "mouseUp", x: rx, y: ry, button: "left", clickCount: 1 });
    entry.tab.lastActiveAt = now();
    void this.#capture(tabId);
  }

  async drag(tabId: string, fromX: number, fromY: number, toX: number, toY: number): Promise<void> {
    const entry = this.#require(tabId);
    const sx = Number.isFinite(fromX) ? Math.max(0, Math.min(3840, Math.round(fromX))) : 0;
    const sy = Number.isFinite(fromY) ? Math.max(0, Math.min(2160, Math.round(fromY))) : 0;
    const ex = Number.isFinite(toX) ? Math.max(0, Math.min(3840, Math.round(toX))) : 0;
    const ey = Number.isFinite(toY) ? Math.max(0, Math.min(2160, Math.round(toY))) : 0;
    entry.handle.sendInputEvent({ type: "mouseMove", x: sx, y: sy });
    entry.handle.sendInputEvent({ type: "mouseDown", x: sx, y: sy, button: "left", clickCount: 1 });
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      const mx = Math.round(sx + ((ex - sx) * i) / steps);
      const my = Math.round(sy + ((ey - sy) * i) / steps);
      entry.handle.sendInputEvent({ type: "mouseMove", x: mx, y: my, button: "left" });
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
    entry.handle.sendInputEvent({ type: "mouseUp", x: ex, y: ey, button: "left", clickCount: 1 });
    entry.tab.lastActiveAt = now();
    void this.#capture(tabId);
  }

  async wheel(tabId: string, x: number, y: number, deltaX: number, deltaY: number): Promise<void> {
    const entry = this.#require(tabId);
    entry.handle.sendInputEvent({
      type: "mouseWheel",
      x: Number.isFinite(x) ? Math.max(0, Math.min(3840, Math.round(x))) : 0,
      y: Number.isFinite(y) ? Math.max(0, Math.min(2160, Math.round(y))) : 0,
      deltaX: Number.isFinite(deltaX) ? Math.max(-5000, Math.min(5000, Math.round(-deltaX))) : 0,
      deltaY: Number.isFinite(deltaY) ? Math.max(-5000, Math.min(5000, Math.round(-deltaY))) : 0,
    });
    entry.tab.lastActiveAt = now();
    void this.#capture(tabId);
  }

  async pressKey(tabId: string, key: string, text?: string): Promise<void> {
    const entry = this.#require(tabId);
    entry.handle.focus();
    const special = new Set(["Enter", "Backspace", "Tab", "Escape", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Delete"]);
    if (special.has(key)) {
      entry.handle.sendInputEvent({ type: "keyDown", keyCode: key });
      entry.handle.sendInputEvent({ type: "keyUp", keyCode: key });
    } else {
      const insertValue = (text ?? (key.length === 1 ? key : "")).slice(0, 10_000);
      if (insertValue) entry.handle.insertText(insertValue);
    }
    entry.tab.lastActiveAt = now();
    void this.#capture(tabId);
  }

  async type(tabId: string, selector: string, text: string, options: { submit?: boolean; clear?: boolean } = {}): Promise<void> {
    const entry = this.#require(tabId);
    const safeSelector = validateSelector(selector);
    if (typeof text !== "string" || text.length > 100_000) {
      throw new Error("Input text must be a string up to 100 KB");
    }
    await entry.handle.executeJavaScript(`(() => {
      const el = document.querySelector(${JSON.stringify(safeSelector)});
      if (!el) throw new Error('No element matches ' + ${JSON.stringify(safeSelector)});
      el.scrollIntoView({ block: 'center', inline: 'center' });
      el.focus();
      ${options.clear ? "if ('value' in el) el.value = ''; else el.textContent = '';" : ""}
      return true;
    })()`);
    entry.handle.focus();
    entry.handle.insertText(text);
    if (options.submit) {
      entry.handle.sendInputEvent({ type: "keyDown", keyCode: "Enter" });
      entry.handle.sendInputEvent({ type: "keyUp", keyCode: "Enter" });
    }
    entry.tab.lastActiveAt = now();
    void this.#capture(tabId);
  }

  async waitFor(tabId: string, selector: string, timeoutMs = 15_000): Promise<void> {
    const safeSelector = validateSelector(selector);
    const bounded = Number.isFinite(timeoutMs) ? Math.max(100, Math.min(60_000, timeoutMs)) : 15_000;
    const deadline = Date.now() + bounded;
    while (Date.now() < deadline) {
      const result = await this.evaluate(tabId, `Boolean(document.querySelector(${JSON.stringify(safeSelector)}))`);
      if (result.ok && result.value === true) return;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw new Error(`Timed out waiting for ${safeSelector}`);
  }

  async getContent(tabId: string): Promise<{ url: string; title: string; text: string; html: string }> {
    const entry = this.#require(tabId);
    const value = (await entry.handle.executeJavaScript(
      `({ url: location.href, title: document.title, text: (document.body?.innerText ?? '').slice(0, 200000), html: document.documentElement?.outerHTML.slice(0, 500000) ?? '' })`,
    )) as { url: string; title: string; text: string; html: string };
    entry.tab.url = value.url;
    entry.tab.title = value.title;
    entry.tab.lastActiveAt = now();
    return {
      ...value,
      text: redactText(value.text),
      html: redactText(value.html),
    };
  }

  async detectChallenge(tabId: string): Promise<DetectedBrowserChallenge | null> {
    const entry = this.#require(tabId);
    const url = entry.handle.getURL() || entry.tab.url;
    if (!url.startsWith("http://") && !url.startsWith("https://")) return null;
    try {
      const raw = await Promise.race([
        entry.handle.executeJavaScript(CHALLENGE_EVAL_SCRIPT),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1_000)),
      ]);
      return parseChallengeEvaluation(raw).detected;
    } catch {
      return null;
    }
  }

  consoleEntries(tabId: string, limit = 100): BrowserConsoleEntry[] {
    const bounded = Number.isFinite(limit) ? Math.max(1, Math.min(500, Math.floor(limit))) : 100;
    return this.#require(tabId).console.slice(-bounded);
  }

  networkEntries(tabId: string, limit = 100): BrowserNetworkEntry[] {
    const bounded = Number.isFinite(limit) ? Math.max(1, Math.min(500, Math.floor(limit))) : 100;
    return this.#require(tabId).network.slice(-bounded);
  }

  onFrame(listener: (frame: BrowserFrame) => void): () => void {
    this.#frameListeners.add(listener);
    return () => this.#frameListeners.delete(listener);
  }

  onTabs(listener: (tabs: BrowserTab[]) => void): () => void {
    this.#tabListeners.add(listener);
    return () => this.#tabListeners.delete(listener);
  }

  #require(tabId: string) {
    const entry = this.#tabs.get(tabId);
    if (!entry) throw new Error(`Unknown browser tab: ${tabId}`);
    return entry;
  }

  #emitTabs(): void {
    const tabs = [...this.#tabs.values()].map((entry) => ({ ...entry.tab }));
    for (const listener of this.#tabListeners) listener(tabs);
  }
}