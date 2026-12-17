/**
 * Virtual browser types.
 *
 * OpenCrew gives agents a real browser they can drive. In the local server this is a
 * headless Chromium controlled over the Chrome DevTools Protocol; an Electron shell can
 * implement the same BrowserRuntime contract with native WebContentsView tabs.
 */

export type BrowserChallengeStatus = "cleared" | "checking" | "click-once" | "needs-user" | "blocked";

export interface BrowserChallenge {
  vendor: string;
  status: BrowserChallengeStatus;
  waitedMs: number;
  signal?: string;
  target?: { kind: "point"; x: number; y: number };
  next: string;
}

export interface DetectedBrowserChallenge {
  vendor: string;
  kind: "non-interactive" | "interactive" | "block";
  signal: string;
  checkbox: { x: number; y: number } | null;
  puzzle: boolean;
}

export interface BrowserTakeoverRequest {
  reason: string;
  message?: string;
  agentId?: string;
  requestedAt: string;
}

export interface BrowserTab {
  id: string;
  /** Page title, or "New tab" before the first load. */
  title: string;
  url: string;
  /** Agent that owns the tab, if any. */
  agentId?: string;
  /** True while a person is driving the tab. */
  humanControlled: boolean;
  /** Set when an agent asks the user to take over this tab (e.g., unsolved CAPTCHA after retries). */
  takeoverRequested?: BrowserTakeoverRequest;
  loading: boolean;
  /** Last error surfaced by the browser, if any. */
  error?: string;
  createdAt: string;
  updatedAt: string;
  lastActiveAt: string;
  /** Monotonic frame counter so clients can drop stale screenshots. */
  frame: number;
}

export interface BrowserStatus {
  /** "cdp" = headless Chromium, "electron" = native WebContentsView, "none" = unavailable. */
  runtime: "cdp" | "electron" | "none";
  connected: boolean;
  /** Executable used for the CDP runtime. */
  executable?: string;
  /** Browser product/version string reported by CDP. */
  version?: string;
  /** Human-readable reason the browser is unavailable. */
  detail?: string;
  tabs: BrowserTab[];
}

export interface BrowserViewport {
  width: number;
  height: number;
  deviceScaleFactor?: number;
  mobile?: boolean;
}

export interface BrowserFrame {
  tabId: string;
  /** JPEG data URL. */
  dataUrl: string;
  width: number;
  height: number;
  frame: number;
  at: string;
}

export interface BrowserConsoleEntry {
  tabId: string;
  level: "log" | "info" | "warning" | "error" | "debug";
  text: string;
  at: string;
}

export interface BrowserNetworkEntry {
  tabId: string;
  requestId: string;
  url: string;
  method: string;
  status?: number;
  mimeType?: string;
  failed?: boolean;
  errorText?: string;
  startedAt: string;
  endedAt?: string;
}

export interface BrowserEvaluateResult {
  ok: boolean;
  value?: unknown;
  error?: string;
}

/**
 * Runtime boundary implemented by the headless CDP host and, later, an Electron
 * WebContentsView host. The web UI, MCP tools and protocol only talk to this interface.
 */
export interface BrowserRuntime {
  readonly kind: "cdp" | "electron" | "none";
  start(): Promise<void>;
  stop(): Promise<void>;
  status(): Promise<BrowserStatus>;
  listTabs(): Promise<BrowserTab[]>;
  createTab(input?: { url?: string; agentId?: string; viewport?: BrowserViewport }): Promise<BrowserTab>;
  closeTab(tabId: string): Promise<void>;
  navigate(tabId: string, url: string): Promise<BrowserTab>;
  reload(tabId: string): Promise<BrowserTab>;
  goBack(tabId: string): Promise<BrowserTab>;
  goForward(tabId: string): Promise<BrowserTab>;
  setViewport(tabId: string, viewport: BrowserViewport): Promise<void>;
  setHumanControlled(tabId: string, humanControlled: boolean): Promise<BrowserTab>;
  screenshot(tabId: string, options?: { fullPage?: boolean; quality?: number }): Promise<BrowserFrame>;
  evaluate(tabId: string, expression: string): Promise<BrowserEvaluateResult>;
  click(tabId: string, selector: string): Promise<void>;
  clickAt(tabId: string, x: number, y: number): Promise<void>;
  drag?(tabId: string, fromX: number, fromY: number, toX: number, toY: number): Promise<void>;
  wheel(tabId: string, x: number, y: number, deltaX: number, deltaY: number): Promise<void>;
  pressKey(tabId: string, key: string, text?: string): Promise<void>;
  type(tabId: string, selector: string, text: string, options?: { submit?: boolean; clear?: boolean }): Promise<void>;
  waitFor(tabId: string, selector: string, timeoutMs?: number): Promise<void>;
  getContent(tabId: string): Promise<{ url: string; title: string; text: string; html: string; challenge?: BrowserChallenge }>;
  detectChallenge?(tabId: string): Promise<DetectedBrowserChallenge | null>;
  consoleEntries(tabId: string, limit?: number): BrowserConsoleEntry[];
  networkEntries(tabId: string, limit?: number): BrowserNetworkEntry[];
  /** Subscribe to frame updates for live view. Returns an unsubscribe function. */
  onFrame(listener: (frame: BrowserFrame) => void): () => void;
  /** Subscribe to tab list changes. Returns an unsubscribe function. */
  onTabs(listener: (tabs: BrowserTab[]) => void): () => void;
}