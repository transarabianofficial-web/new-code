import type {
  BrowserChallenge,
  BrowserConsoleEntry,
  BrowserFrame,
  BrowserNetworkEntry,
  BrowserRuntime,
  BrowserStatus,
  BrowserTab,
  BrowserTakeoverRequest,
  BrowserViewport,
  DetectedBrowserChallenge,
} from "@opencrew/contracts";
import { CdpBrowserRuntime, findChromiumExecutable, normalizeUrl, platformChromiumHint } from "./cdp";
import {
  CHALLENGE_CLICK_WAIT_MS,
  CHALLENGE_EVAL_SCRIPT,
  CHALLENGE_POLL_MS,
  CHALLENGE_WAIT_MS,
  describeChallenge,
  parseChallengeEvaluation,
  TURNSTILE_SELF_PASS_MS,
} from "./security-check";
import { resolveChromium } from "./chromium";
import { id, now } from "../util";

interface TabChallengeState {
  docSeq: number;
  lastBaseUrl: string;
  challengeWait?: { docSeq: number; waitedMs: number };
  challengeClick?: { docSeq: number; waited: boolean };
  checkOrigin?: string;
  checkAfterTakeover?: string;
}

function stripHash(url: string): string {
  const hashIdx = url.indexOf("#");
  return hashIdx >= 0 ? url.slice(0, hashIdx) : url;
}

function safeOrigin(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return "";
  }
}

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
  #tabStates = new Map<string, TabChallengeState>();
  #takeoverRequests = new Map<string, BrowserTakeoverRequest>();
  #frameListeners = new Set<(frame: BrowserFrame) => void>();
  #tabListeners = new Set<(tabs: BrowserTab[]) => void>();
  #statusTimer: NodeJS.Timeout | null = null;
  #lastError: string | undefined;

  constructor(private readonly options: { sink?: BrowserEventSink; autoStart?: boolean; agentId?: string } = {}) {
    this.#sink = options.sink ?? null;
  }

  #decorateTab(tab: BrowserTab): BrowserTab {
    const takeoverRequested = this.#takeoverRequests.get(tab.id);
    return takeoverRequested ? { ...tab, takeoverRequested } : { ...tab, takeoverRequested: undefined };
  }

  #stateFor(tabId: string): TabChallengeState {
    let st = this.#tabStates.get(tabId);
    if (!st) {
      st = { docSeq: 1, lastBaseUrl: "" };
      this.#tabStates.set(tabId, st);
    }
    return st;
  }

  #bumpDocSeq(tabId: string): void {
    const st = this.#stateFor(tabId);
    st.docSeq += 1;
    st.lastBaseUrl = "";
    st.challengeWait = undefined;
    st.challengeClick = undefined;
    this.#takeoverRequests.delete(tabId);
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
        const decorated = tabs.map((t) => this.#decorateTab(t));
        for (const listener of this.#tabListeners) listener(decorated);
        this.#sink?.emit({ type: "browser.tabs", tabs: decorated });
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
    const decoratedStatus = { ...status, tabs: status.tabs.map((t) => this.#decorateTab(t)) };
    return this.#lastError && !decoratedStatus.connected
      ? { ...decoratedStatus, detail: this.#lastError }
      : decoratedStatus;
  }

  async #emitStatus(): Promise<void> {
    this.#sink?.emit({ type: "browser.status", status: await this.status() });
  }

  async #emitTabsNow(): Promise<void> {
    const tabs = await this.listTabs();
    for (const listener of this.#tabListeners) listener(tabs);
    this.#sink?.emit({ type: "browser.tabs", tabs });
  }

  async listTabs(agentId?: string): Promise<BrowserTab[]> {
    if (!this.#runtime) return [];
    const tabs = (await this.#runtime.listTabs()).map((t) => this.#decorateTab(t));
    return agentId ? tabs.filter((t) => t.agentId === agentId) : tabs;
  }

  async createTab(input: { url?: string; agentId?: string; viewport?: BrowserViewport } = {}): Promise<BrowserTab> {
    const runtime = await this.ensureStarted();
    const tab = await runtime.createTab(input);
    this.#bumpDocSeq(tab.id);
    void this.#emitStatus();
    return this.#decorateTab(tab);
  }

  async createTabWithChallenge(
    input: { url?: string; agentId?: string; viewport?: BrowserViewport } = {},
  ): Promise<{ tab: BrowserTab; challenge?: BrowserChallenge }> {
    const tab = await this.createTab(input);
    const { challenge, latestTab } = await this.settleChallenge(tab.id, tab.url, { maxWaitMs: 5_000 });
    return { tab: latestTab ?? tab, ...(challenge ? { challenge } : {}) };
  }

  async ensureAgentTab(agentId: string, options: { url?: string; viewport?: BrowserViewport } = {}): Promise<BrowserTab> {
    const existing = (await this.listTabs(agentId))[0];
    if (existing) {
      if (options.url) {
        return this.navigate(existing.id, options.url);
      }
      return existing;
    }
    return this.createTab({
      agentId,
      url: options.url ?? "https://example.com",
      viewport: options.viewport,
    });
  }

  async closeTab(tabId: string): Promise<void> {
    const runtime = await this.ensureStarted();
    await runtime.closeTab(tabId);
    this.#frames.delete(tabId);
    this.#tabStates.delete(tabId);
    this.#takeoverRequests.delete(tabId);
    void this.#emitStatus();
  }

  async navigate(tabId: string, url: string): Promise<BrowserTab> {
    const runtime = await this.ensureStarted();
    this.#bumpDocSeq(tabId);
    const tab = await runtime.navigate(tabId, normalizeUrl(url));
    return this.#decorateTab(tab);
  }

  async navigateWithChallenge(
    tabId: string,
    url: string,
  ): Promise<{ tab: BrowserTab; challenge?: BrowserChallenge }> {
    const tab = await this.navigate(tabId, url);
    const { challenge, latestTab } = await this.settleChallenge(tabId, tab.url, { maxWaitMs: 5_000 });
    return { tab: latestTab ?? tab, ...(challenge ? { challenge } : {}) };
  }

  async reload(tabId: string): Promise<BrowserTab> {
    const runtime = await this.ensureStarted();
    this.#bumpDocSeq(tabId);
    return this.#decorateTab(await runtime.reload(tabId));
  }

  async goBack(tabId: string): Promise<BrowserTab> {
    const runtime = await this.ensureStarted();
    this.#bumpDocSeq(tabId);
    return this.#decorateTab(await runtime.goBack(tabId));
  }

  async goForward(tabId: string): Promise<BrowserTab> {
    const runtime = await this.ensureStarted();
    this.#bumpDocSeq(tabId);
    return this.#decorateTab(await runtime.goForward(tabId));
  }

  async setViewport(tabId: string, viewport: BrowserViewport): Promise<void> {
    const runtime = await this.ensureStarted();
    return runtime.setViewport(tabId, viewport);
  }

  async setHumanControlled(tabId: string, humanControlled: boolean): Promise<BrowserTab> {
    const runtime = await this.ensureStarted();
    const st = this.#stateFor(tabId);
    this.#takeoverRequests.delete(tabId);
    if (!humanControlled && st.checkOrigin) {
      st.checkAfterTakeover = st.checkOrigin;
    }
    const updated = await runtime.setHumanControlled(tabId, humanControlled);
    await this.#emitTabsNow();
    return this.#decorateTab(updated);
  }

  async requestTakeover(
    tabId: string,
    input: { reason?: string; message?: string; agentId?: string } = {},
  ): Promise<BrowserTab> {
    const tabs = await this.listTabs();
    const tab = tabs.find((t) => t.id === tabId);
    if (!tab) throw new Error(`Unknown browser tab: ${tabId}`);
    this.#takeoverRequests.set(tabId, {
      reason: (input.reason ?? "captcha-unsolved").slice(0, 120),
      ...(input.message ? { message: input.message.slice(0, 400) } : {}),
      ...(input.agentId ?? tab.agentId ? { agentId: input.agentId ?? tab.agentId } : {}),
      requestedAt: now(),
    });
    await this.#emitTabsNow();
    return this.#decorateTab(tab);
  }

  async screenshot(tabId: string, options?: { fullPage?: boolean; quality?: number }): Promise<BrowserFrame> {
    const runtime = await this.ensureStarted();
    return runtime.screenshot(tabId, options);
  }

  async evaluate(tabId: string, expression: string): Promise<{ ok: boolean; value?: unknown; error?: string }> {
    const runtime = await this.ensureStarted();
    return runtime.evaluate(tabId, expression);
  }

  async inspectPoint(
    tabId: string,
    x: number,
    y: number,
  ): Promise<{
    tag: string;
    text?: string;
    selector?: string;
    placeholder?: string;
    ariaLabel?: string;
    role?: string;
    href?: string;
    id?: string;
    inputType?: string;
  } | null> {
    const safeX = Number.isFinite(x) ? Math.round(x) : 0;
    const safeY = Number.isFinite(y) ? Math.round(y) : 0;
    const expr = `(() => {
      const el = document.elementFromPoint(${safeX}, ${safeY});
      if (!el) return null;
      const target = el.closest("button, a, input, textarea, select, [role='button'], [role='link'], label") || el;
      const tag = (target.tagName || "").toLowerCase();
      const idVal = target.id ? String(target.id) : "";
      const nameAttr = target.getAttribute("name") || "";
      const aria = target.getAttribute("aria-label") || "";
      const ph = target.getAttribute("placeholder") || "";
      const role = target.getAttribute("role") || "";
      const href = target.getAttribute("href") || "";
      const inputType = target.getAttribute("type") || "";
      const rawText = (target.innerText || target.textContent || target.value || "").trim().replace(/\\s+/g, " ").slice(0, 80);
      let selector = tag;
      if (idVal && /^[A-Za-z_][A-Za-z0-9_-]*$/.test(idVal)) {
        selector = "#" + idVal;
      } else if (nameAttr && /^[A-Za-z_][A-Za-z0-9_.-]*$/.test(nameAttr)) {
        selector = tag + "[name=\\"" + nameAttr + "\\"]";
      } else if (ph) {
        selector = tag + "[placeholder*=\\"" + ph.slice(0, 28).replace(/["\\\\]/g, "") + "\\"]";
      } else if (aria) {
        selector = tag + "[aria-label*=\\"" + aria.slice(0, 28).replace(/["\\\\]/g, "") + "\\"]";
      } else if (target.className && typeof target.className === "string") {
        const cls = target.className.trim().split(/\\s+/).filter((c) => /^[A-Za-z_-][A-Za-z0-9_-]*$/.test(c)).slice(0, 2);
        if (cls.length) selector = tag + "." + cls.join(".");
      }
      return {
        tag,
        text: rawText || undefined,
        selector,
        placeholder: ph || undefined,
        ariaLabel: aria || undefined,
        role: role || undefined,
        href: href || undefined,
        id: idVal || undefined,
        inputType: inputType || undefined,
      };
    })()`;
    const res = await this.evaluate(tabId, expr).catch(() => ({ ok: false, value: null }));
    if (!res.ok || !res.value || typeof res.value !== "object") return null;
    return res.value as {
      tag: string;
      text?: string;
      selector?: string;
      placeholder?: string;
      ariaLabel?: string;
      role?: string;
      href?: string;
      id?: string;
      inputType?: string;
    };
  }

  async click(tabId: string, selector: string): Promise<void> {
    const runtime = await this.ensureStarted();
    return runtime.click(tabId, selector);
  }

  async clickAt(tabId: string, x: number, y: number): Promise<void> {
    const runtime = await this.ensureStarted();
    return runtime.clickAt(tabId, x, y);
  }

  async drag(tabId: string, fromX: number, fromY: number, toX: number, toY: number): Promise<void> {
    const runtime = await this.ensureStarted();
    if (runtime.drag) {
      return runtime.drag(tabId, fromX, fromY, toX, toY);
    }
    throw new Error("Browser drag is not supported by the active runtime");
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

  async getContent(
    tabId: string,
  ): Promise<{ url: string; title: string; text: string; html: string; challenge?: BrowserChallenge }> {
    const runtime = await this.ensureStarted();
    const tabs = await runtime.listTabs().catch(() => []);
    const tabUrl = tabs.find((t) => t.id === tabId)?.url ?? "";
    const settled = await this.settleChallenge(tabId, tabUrl);
    const content = await runtime.getContent(tabId);
    return settled.challenge ? { ...content, challenge: settled.challenge } : content;
  }

  async #detectOnRuntime(runtime: BrowserRuntime, tabId: string): Promise<DetectedBrowserChallenge | null> {
    if (runtime.detectChallenge) {
      return runtime.detectChallenge(tabId).catch(() => null);
    }
    const res = await runtime.evaluate(tabId, CHALLENGE_EVAL_SCRIPT).catch(() => ({ ok: false, value: null }));
    if (!res.ok) return null;
    return parseChallengeEvaluation(res.value).detected;
  }

  async settleChallenge(
    tabId: string,
    currentUrl: string,
    options?: { maxWaitMs?: number },
  ): Promise<{ challenge?: BrowserChallenge; latestTab?: BrowserTab; waited: boolean }> {
    if (!currentUrl.startsWith("http://") && !currentUrl.startsWith("https://")) {
      return { waited: false };
    }
    const runtime = this.#runtime;
    if (!runtime) return { waited: false };

    const st = this.#stateFor(tabId);
    const baseUrl = stripHash(currentUrl);
    if (st.lastBaseUrl && st.lastBaseUrl !== baseUrl) {
      st.docSeq += 1;
      st.challengeWait = undefined;
      st.challengeClick = undefined;
    }
    st.lastBaseUrl = baseUrl;

    const waitStarted = Date.now();
    const waitDoc = st.docSeq;
    const priorWaitMs = st.challengeWait?.docSeq === waitDoc ? st.challengeWait.waitedMs : 0;
    let detected = await this.#detectOnRuntime(runtime, tabId);
    let waitedVendor: string | null = null;
    let waited = false;

    const waitWhile = async (pred: (challenge: DetectedBrowserChallenge) => boolean, budgetMs: number) => {
      if (budgetMs <= 0) return;
      const phaseStart = Date.now();
      while (detected !== null && pred(detected) && Date.now() - phaseStart < budgetMs) {
        const tabs = await runtime.listTabs().catch(() => []);
        const currentTab = tabs.find((t) => t.id === tabId);
        if (!currentTab || currentTab.humanControlled) break;
        const curBase = stripHash(currentTab.url || "");
        if (curBase && st.lastBaseUrl && curBase !== st.lastBaseUrl) {
          st.docSeq += 1;
          st.lastBaseUrl = curBase;
        }
        waitedVendor = detected.vendor;
        waited = true;
        await new Promise((resolve) => setTimeout(resolve, CHALLENGE_POLL_MS));
        detected = await this.#detectOnRuntime(runtime, tabId);
      }
    };

    const nonInteractiveBudget = Math.max(0, Math.min(options?.maxWaitMs ?? CHALLENGE_WAIT_MS, CHALLENGE_WAIT_MS - priorWaitMs));
    await waitWhile((c) => c.kind === "non-interactive", nonInteractiveBudget);

    const clickOffer = st.challengeClick?.docSeq === st.docSeq ? st.challengeClick : undefined;
    if (clickOffer && !clickOffer.waited) {
      clickOffer.waited = true;
      await waitWhile((c) => c.kind !== "block" && !c.puzzle, CHALLENGE_CLICK_WAIT_MS);
    }
    if (!clickOffer && detected?.vendor === "turnstile" && detected.checkbox) {
      await waitWhile((c) => c.vendor === "turnstile" && !c.puzzle, TURNSTILE_SELF_PASS_MS);
    }

    if (waitedVendor !== null && detected?.kind === "non-interactive") {
      const waitedMs = Date.now() - waitStarted + (st.docSeq === waitDoc ? priorWaitMs : 0);
      st.challengeWait = { docSeq: st.docSeq, waitedMs };
    }

    const tabs = await runtime.listTabs().catch(() => []);
    const latestRaw = tabs.find((t) => t.id === tabId);
    const latestTab = latestRaw ? this.#decorateTab(latestRaw) : undefined;
    const effectiveUrl = latestTab?.url || currentUrl;
    const effectiveBase = stripHash(effectiveUrl);
    if (effectiveBase && st.lastBaseUrl && effectiveBase !== st.lastBaseUrl) {
      st.docSeq += 1;
      st.lastBaseUrl = effectiveBase;
    }

    const sharedWaitMs =
      st.challengeWait?.docSeq === st.docSeq
        ? st.challengeWait.waitedMs
        : st.docSeq === waitDoc
          ? priorWaitMs
          : 0;
    const checking = CHALLENGE_WAIT_MS - sharedWaitMs > CHALLENGE_POLL_MS;

    const origin = safeOrigin(effectiveUrl);
    if (detected) st.checkOrigin = origin;
    else delete st.checkOrigin;

    if (!detected || st.checkAfterTakeover !== origin) {
      delete st.checkAfterTakeover;
    }
    const afterTakeover = st.checkAfterTakeover !== undefined;

    const clickOnce =
      detected?.checkbox &&
      !afterTakeover &&
      detected.kind !== "block" &&
      !(detected.kind === "non-interactive" && checking) &&
      st.challengeClick?.docSeq !== st.docSeq
        ? detected.checkbox
        : null;
    if (clickOnce) {
      st.challengeClick = { docSeq: st.docSeq, waited: false };
    }

    const challenge = describeChallenge(
      detected,
      waitedVendor,
      waitedVendor === null ? 0 : Date.now() - waitStarted,
      checking,
      clickOnce,
      afterTakeover,
    );
    return { challenge, latestTab, waited };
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