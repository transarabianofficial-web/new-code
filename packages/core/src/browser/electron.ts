import type {
  BrowserConsoleEntry,
  BrowserFrame,
  BrowserNetworkEntry,
  BrowserRuntime,
  BrowserStatus,
  BrowserTab,
  BrowserViewport,
} from "@opencrew/contracts";
import { normalizeUrl } from "./cdp";
import { now } from "../util";

/**
 * Structural subset of Electron used by the host adapter. Keeping this as a local
 * interface means @opencrew/core never imports Electron and stays runnable in Node.
 */
export interface ElectronBrowserHost {
  createTab(options: { url: string; show: boolean; width: number; height: number }): Promise<ElectronTabHandle>;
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
    const viewport = { width: 1280, height: 800, ...input.viewport };
    const target = normalizeUrl(input.url ?? "about:blank");
    const handle = await this.host.createTab({ url: target, show: false, width: viewport.width, height: viewport.height });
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
      if (typeof url === "string") tab.url = url;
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
        text: message.slice(0, 4_000),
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
    entry.tab.loading = true;
    entry.tab.updatedAt = now();
    this.#emitTabs();
    await entry.handle.loadURL(target);
    entry.tab.url = entry.handle.getURL() || target;
    entry.tab.title = entry.handle.getTitle();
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
    entry.handle.setZoomFactor?.(viewport.deviceScaleFactor ?? 1);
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
    try {
      const value = await entry.handle.executeJavaScript(expression);
      return { ok: true, value };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  async click(tabId: string, selector: string): Promise<void> {
    const entry = this.#require(tabId);
    const point = (await entry.handle.executeJavaScript(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) throw new Error('No element matches ' + ${JSON.stringify(selector)});
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
    })()`)) as { x: number; y: number };
    await this.clickAt(tabId, point.x, point.y);
  }

  async clickAt(tabId: string, x: number, y: number): Promise<void> {
    const entry = this.#require(tabId);
    const rx = Math.round(x);
    const ry = Math.round(y);
    entry.handle.sendInputEvent({ type: "mouseDown", x: rx, y: ry, button: "left", clickCount: 1 });
    entry.handle.sendInputEvent({ type: "mouseUp", x: rx, y: ry, button: "left", clickCount: 1 });
    entry.tab.lastActiveAt = now();
    void this.#capture(tabId);
  }

  async wheel(tabId: string, x: number, y: number, deltaX: number, deltaY: number): Promise<void> {
    const entry = this.#require(tabId);
    entry.handle.sendInputEvent({
      type: "mouseWheel",
      x: Math.round(x),
      y: Math.round(y),
      deltaX: Math.round(-deltaX),
      deltaY: Math.round(-deltaY),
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
    } else if (text ?? (key.length === 1 ? key : "")) {
      entry.handle.insertText(text ?? key);
    }
    entry.tab.lastActiveAt = now();
    void this.#capture(tabId);
  }

  async type(tabId: string, selector: string, text: string, options: { submit?: boolean; clear?: boolean } = {}): Promise<void> {
    const entry = this.#require(tabId);
    await entry.handle.executeJavaScript(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) throw new Error('No element matches ' + ${JSON.stringify(selector)});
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
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const result = await this.evaluate(tabId, `Boolean(document.querySelector(${JSON.stringify(selector)}))`);
      if (result.ok && result.value === true) return;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw new Error(`Timed out waiting for ${selector}`);
  }

  async getContent(tabId: string): Promise<{ url: string; title: string; text: string; html: string }> {
    const entry = this.#require(tabId);
    const value = (await entry.handle.executeJavaScript(
      `({ url: location.href, title: document.title, text: (document.body?.innerText ?? '').slice(0, 200000), html: document.documentElement?.outerHTML.slice(0, 500000) ?? '' })`,
    )) as { url: string; title: string; text: string; html: string };
    entry.tab.url = value.url;
    entry.tab.title = value.title;
    entry.tab.lastActiveAt = now();
    return value;
  }

  consoleEntries(tabId: string, limit = 100): BrowserConsoleEntry[] {
    return this.#require(tabId).console.slice(-limit);
  }

  networkEntries(tabId: string, limit = 100): BrowserNetworkEntry[] {
    return this.#require(tabId).network.slice(-limit);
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