import type {
  BrowserConsoleEntry,
  BrowserFrame,
  BrowserNetworkEntry,
  BrowserRuntime,
  BrowserStatus,
  BrowserTab,
  BrowserViewport,
} from "@opencrew/contracts";
import { CdpBrowserRuntime, findChromiumExecutable, normalizeUrl, platformChromiumHint } from "./cdp";
import { resolveChromium } from "./chromium";
import { id, now } from "../util";

export interface BrowserEventSink {
  emit(event:
    | { type: "browser.status"; status: BrowserStatus }
    | { type: "browser.tabs"; tabs: BrowserTab[] }
    | { type: "browser.frame"; frame: BrowserFrame }
  ): void;
}

/**
 * Owns the virtual browser runtime and exposes a stable API to the server and MCP tools.
 * The runtime is pluggable: today it is headless Chromium over CDP; an Electron host can
 * register a WebContentsView implementation through `setRuntimeFactory`.
 */
export class BrowserService {
  #runtime: BrowserRuntime | null = null;
  #starting: Promise<BrowserRuntime> | null = null;
  #sink: BrowserEventSink | null = null;
  #frames = new Map<string, BrowserFrame>();
  #frameListeners = new Set<(frame: BrowserFrame) => void>();
  #tabListeners = new Set<(tabs: BrowserTab[]) => void>();
  #statusTimer: NodeJS.Timeout | null = null;
  #lastError: string | undefined;

  constructor(private readonly options: { sink?: BrowserEventSink; autoStart?: boolean; agentId?: string } = {}) {
    this.#sink = options.sink ?? null;
  }

  setSink(sink: BrowserEventSink): void {
    this.#sink = sink;
  }

  get runtimeKind(): BrowserRuntime["kind"] {
    return this.#runtime?.kind ?? runtimeFactory?.()?.kind ?? "cdp";
  }

  /** Start the browser lazily. Safe to call repeatedly. */
  async ensureStarted(): Promise<BrowserRuntime> {
    if (this.#runtime) return this.#runtime;
    if (this.#starting) return this.#starting;
    this.#starting = (async () => {
      const runtime = createRuntime();
      if (runtime.kind === "none") {
        throw new Error(
          `No browser runtime available. Install Chrome/Chromium (${platformChromiumHint()}) or set OPENCREW_CHROMIUM_PATH.`,
        );
      }
      runtime.onFrame((frame) => {
        this.#frames.set(frame.tabId, frame);
        for (const listener of this.#frameListeners) listener(frame);
        this.#sink?.emit({ type: "browser.frame", frame });
      });
      runtime.onTabs((tabs) => {
        for (const listener of this.#tabListeners) listener(tabs);
        this.#sink?.emit({ type: "browser.tabs", tabs });
      });
      await runtime.start();
      this.#runtime = runtime;
      this.#lastError = undefined;
      void this.#emitStatus();
      if (!this.#statusTimer) {
        this.#statusTimer = setInterval(() => void this.#emitStatus(), 5_000);
        this.#statusTimer.unref();
      }
      return runtime;
    })().catch((error) => {
      this.#lastError = error instanceof Error ? error.message : String(error);
      this.#starting = null;
      throw error;
    });
    try {
      return await this.#starting;
    } finally {
      this.#starting = null;
    }
  }

  async stop(): Promise<void> {
    if (this.#statusTimer) clearInterval(this.#statusTimer);
    this.#statusTimer = null;
    await this.#runtime?.stop().catch(() => undefined);
    this.#runtime = null;
  }

  async status(): Promise<BrowserStatus> {
    if (!this.#runtime) {
      const fromHost = runtimeFactory?.();
      if (fromHost) return fromHost.status();
      const resolved = await resolveChromium().catch(() => null);
      const executable = resolved?.executable ?? findChromiumExecutable();
      return {
        runtime: "cdp",
        connected: false,
        executable: executable ?? undefined,
        detail: this.#lastError ?? (executable ? "Browser is not running" : `Chrome/Chromium not found. ${platformChromiumHint()}`),
        tabs: [],
      };
    }
    const status = await this.#runtime.status();
    return this.#lastError && !status.connected ? { ...status, detail: this.#lastError } : status;
  }

  async #emitStatus(): Promise<void> {
    this.#sink?.emit({ type: "browser.status", status: await this.status() });
  }

  async listTabs(): Promise<BrowserTab[]> {
    if (!this.#runtime) return [];
    return this.#runtime.listTabs();
  }

  async createTab(input: { url?: string; agentId?: string; viewport?: BrowserViewport } = {}): Promise<BrowserTab> {
    const runtime = await this.ensureStarted();
    const tab = await runtime.createTab(input);
    void this.#emitStatus();
    return tab;
  }

  async closeTab(tabId: string): Promise<void> {
    const runtime = await this.ensureStarted();
    await runtime.closeTab(tabId);
    this.#frames.delete(tabId);
    void this.#emitStatus();
  }

  async navigate(tabId: string, url: string): Promise<BrowserTab> {
    const runtime = await this.ensureStarted();
    return runtime.navigate(tabId, normalizeUrl(url));
  }

  async reload(tabId: string): Promise<BrowserTab> {
    const runtime = await this.ensureStarted();
    return runtime.reload(tabId);
  }

  async goBack(tabId: string): Promise<BrowserTab> {
    const runtime = await this.ensureStarted();
    return runtime.goBack(tabId);
  }

  async goForward(tabId: string): Promise<BrowserTab> {
    const runtime = await this.ensureStarted();
    return runtime.goForward(tabId);
  }

  async setViewport(tabId: string, viewport: BrowserViewport): Promise<void> {
    const runtime = await this.ensureStarted();
    return runtime.setViewport(tabId, viewport);
  }

  async setHumanControlled(tabId: string, humanControlled: boolean): Promise<BrowserTab> {
    const runtime = await this.ensureStarted();
    return runtime.setHumanControlled(tabId, humanControlled);
  }

  async screenshot(tabId: string, options?: { fullPage?: boolean; quality?: number }): Promise<BrowserFrame> {
    const runtime = await this.ensureStarted();
    return runtime.screenshot(tabId, options);
  }

  async evaluate(tabId: string, expression: string): Promise<{ ok: boolean; value?: unknown; error?: string }> {
    const runtime = await this.ensureStarted();
    return runtime.evaluate(tabId, expression);
  }

  async click(tabId: string, selector: string): Promise<void> {
    const runtime = await this.ensureStarted();
    return runtime.click(tabId, selector);
  }

  async clickAt(tabId: string, x: number, y: number): Promise<void> {
    const runtime = await this.ensureStarted();
    return runtime.clickAt(tabId, x, y);
  }

  async wheel(tabId: string, x: number, y: number, deltaX: number, deltaY: number): Promise<void> {
    const runtime = await this.ensureStarted();
    return runtime.wheel(tabId, x, y, deltaX, deltaY);
  }

  async pressKey(tabId: string, key: string, text?: string): Promise<void> {
    const runtime = await this.ensureStarted();
    return runtime.pressKey(tabId, key, text);
  }

  async type(tabId: string, selector: string, text: string, options?: { submit?: boolean; clear?: boolean }): Promise<void> {
    const runtime = await this.ensureStarted();
    return runtime.type(tabId, selector, text, options);
  }

  async waitFor(tabId: string, selector: string, timeoutMs?: number): Promise<void> {
    const runtime = await this.ensureStarted();
    return runtime.waitFor(tabId, selector, timeoutMs);
  }

  async getContent(tabId: string): Promise<{ url: string; title: string; text: string; html: string }> {
    const runtime = await this.ensureStarted();
    return runtime.getContent(tabId);
  }

  async consoleEntries(tabId: string, limit?: number): Promise<BrowserConsoleEntry[]> {
    if (!this.#runtime) return [];
    return this.#runtime.consoleEntries(tabId, limit);
  }

  async networkEntries(tabId: string, limit?: number): Promise<BrowserNetworkEntry[]> {
    if (!this.#runtime) return [];
    return this.#runtime.networkEntries(tabId, limit);
  }

  latestFrame(tabId: string): BrowserFrame | undefined {
    return this.#frames.get(tabId);
  }

  onFrame(listener: (frame: BrowserFrame) => void): () => void {
    this.#frameListeners.add(listener);
    return () => this.#frameListeners.delete(listener);
  }

  onTabs(listener: (tabs: BrowserTab[]) => void): () => void {
    this.#tabListeners.add(listener);
    return () => this.#tabListeners.delete(listener);
  }
}

/**
 * Runtime factory. An Electron shell replaces this to return a WebContentsView-backed
 * implementation; the rest of OpenCrew keeps using the same BrowserRuntime contract.
 */
export type BrowserRuntimeFactory = () => BrowserRuntime | null;
let runtimeFactory: BrowserRuntimeFactory | null = null;

export function setBrowserRuntimeFactory(factory: BrowserRuntimeFactory | null): void {
  runtimeFactory = factory;
}

function createRuntime(): BrowserRuntime {
  return runtimeFactory?.() ?? new CdpBrowserRuntime();
}

let shared: BrowserService | null = null;

/** Process-wide browser service used by the server and the built-in MCP server. */
export function browserService(options?: { sink?: BrowserEventSink }): BrowserService {
  if (!shared) shared = new BrowserService(options);
  else if (options?.sink) shared.setSink(options.sink);
  return shared;
}

export function setBrowserService(service: BrowserService | null): void {
  shared = service;
}

export function resetBrowserService(): void {
  shared = null;
}

export function newBrowserTabId(): string {
  return id("tab");
}

export function browserTimestamp(): string {
  return now();
}