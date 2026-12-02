import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Globe,
  Hand,
  Loader2,
  Monitor,
  MousePointer2,
  Plus,
  RefreshCw,
  TerminalSquare,
  Trash2,
  X,
} from "lucide-react";
import type { BrowserFrame, BrowserStatus, BrowserTab, ClientRequest } from "@opencrew/contracts";
import { Badge, Button, Card, EmptyState, IconButton, Input } from "../components/ui";
import { useStore } from "../lib/store";
import { cx, timeAgo } from "../lib/format";

export function BrowserView() {
  const {
    browserTabs: tabs,
    browserFrames,
    browserStatus: status,
    connected,
    request,
    syncBrowserStatus,
    syncBrowserFrame,
  } = useStore();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<"console" | "network" | null>(null);
  const [logs, setLogs] = useState<{ console: unknown[]; network: unknown[] }>({ console: [], network: [] });
  const [error, setError] = useState<string | null>(null);
  const frameRef = useRef<HTMLImageElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);

  const active = tabs.find((tab) => tab.id === activeId) ?? tabs[0] ?? null;
  const frame = active ? browserFrames[active.id] : undefined;

  useEffect(() => {
    if (!connected) return;
    let cancelled = false;
    void request<BrowserStatus>({ type: "browser.status" })
      .then((next) => {
        if (!cancelled) syncBrowserStatus(next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [connected, request, syncBrowserStatus]);

  useEffect(() => {
    if (!activeId && tabs[0]) setActiveId(tabs[0].id);
    if (activeId && !tabs.some((tab) => tab.id === activeId)) setActiveId(tabs[0]?.id ?? null);
  }, [tabs, activeId]);

  useEffect(() => {
    setUrl(active?.url ?? "");
  }, [active?.id, active?.url]);

  // If a tab already exists without a cached live frame in this client, grab one immediately.
  useEffect(() => {
    if (!connected || !active || frame) return;
    let cancelled = false;
    void request<BrowserFrame>({ type: "browser.screenshot", tabId: active.id })
      .then((captured) => {
        if (!cancelled && captured?.dataUrl) syncBrowserFrame(captured);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [connected, active?.id, frame, request, syncBrowserFrame]);

  const fetchLogs = useCallback(
    async (tabId: string, kind: "console" | "network") => {
      const data = await request<{ entries: unknown[] }>(
        (kind === "console"
          ? { type: "browser.console", tabId, limit: 100 }
          : { type: "browser.network", tabId, limit: 100 }) as ClientRequest,
      );
      setLogs((prev) => ({ ...prev, [kind]: data.entries }));
    },
    [request],
  );

  useEffect(() => {
    if (!panel || !active) return;
    void fetchLogs(active.id, panel).catch(() => undefined);
  }, [panel, active?.id, frame?.frame, fetchLogs]);

  const open = async (target?: string) => {
    setBusy(true);
    setError(null);
    try {
      const result = await request<{ tab: BrowserTab }>({ type: "browser.open", url: target?.trim() || "about:blank" });
      setActiveId(result.tab.id);
      const nextStatus = await request<BrowserStatus>({ type: "browser.status" }).catch(() => null);
      if (nextStatus) syncBrowserStatus(nextStatus);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const navigate = async () => {
    if (!active || !url.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await request({ type: "browser.navigate", tabId: active.id, url: url.trim() });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const call = async (req: ClientRequest) => {
    setError(null);
    try {
      await request(req);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const togglePanel = async (kind: "console" | "network") => {
    if (!active) return;
    if (panel === kind) {
      setPanel(null);
      return;
    }
    setPanel(kind);
    await fetchLogs(active.id, kind).catch(() => undefined);
  };

  const mapPoint = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const img = frameRef.current;
    if (!img) return null;
    const rect = img.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const vw = frame?.width || 1280;
    const vh = frame?.height || 800;
    const x = Math.max(0, Math.min(vw, ((clientX - rect.left) / rect.width) * vw));
    const y = Math.max(0, Math.min(vh, ((clientY - rect.top) / rect.height) * vh));
    return { x: Math.round(x), y: Math.round(y) };
  };

  const handleViewportClick = async (event: React.MouseEvent<HTMLImageElement>) => {
    if (!active || !active.humanControlled) return;
    viewportRef.current?.focus();
    const point = mapPoint(event.clientX, event.clientY);
    if (!point) return;
    await call({ type: "browser.clickAt", tabId: active.id, x: point.x, y: point.y });
    const shot = await request<BrowserFrame>({ type: "browser.screenshot", tabId: active.id }).catch(() => null);
    if (shot) syncBrowserFrame(shot);
  };

  const handleViewportWheel = async (event: React.WheelEvent<HTMLDivElement>) => {
    if (!active || !active.humanControlled) return;
    const point = mapPoint(event.clientX, event.clientY) ?? { x: 640, y: 400 };
    await call({
      type: "browser.wheel",
      tabId: active.id,
      x: point.x,
      y: point.y,
      deltaX: event.deltaX,
      deltaY: event.deltaY,
    });
  };

  const handleViewportKeyDown = async (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!active || !active.humanControlled) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const key = event.key;
    if (key === "Shift" || key === "CapsLock") return;
    event.preventDefault();
    await call({
      type: "browser.key",
      tabId: active.id,
      key,
      text: key.length === 1 ? key : undefined,
    });
    const shot = await request<BrowserFrame>({ type: "browser.screenshot", tabId: active.id }).catch(() => null);
    if (shot) syncBrowserFrame(shot);
  };

  if (status === null) {
    return (
      <div className="h-full flex items-center justify-center text-ink-400">
        <div className="text-center">
          <Loader2 size={22} className="animate-spin mx-auto mb-2" />
          <p className="text-xs">Connecting to Virtual Browser…</p>
        </div>
      </div>
    );
  }

  if (!status.connected && !status.executable && status.runtime !== "electron") {
    return (
      <div className="h-full overflow-y-auto">
        <div className="max-w-3xl mx-auto px-8 py-10">
          <Header status={status} />
          <Card className="p-6 mt-6">
            <div className="flex items-start gap-3">
              <Monitor size={22} className="text-amber-300 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold">Chrome / Chromium is required</h2>
                <p className="text-sm text-ink-400 mt-1 leading-relaxed">
                  OpenCrew drives a real browser over the Chrome DevTools Protocol. Install Chromium or Google Chrome,
                  or set <span className="font-mono text-ink-200">OPENCREW_CHROMIUM_PATH</span> to the executable.
                </p>
                <pre className="mt-3 text-xs bg-ink-900 border border-ink-800 rounded-lg p-3 text-ink-300 overflow-x-auto">
sudo apt install chromium        # Debian/Ubuntu
brew install --cask chromium   # macOS
winget install Hibbiki.Chromium # Windows</pre>
              </div>
            </div>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col min-w-0">
      <header className="h-14 shrink-0 border-b border-ink-800 px-4 flex items-center gap-2 glass">
        <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-sky-500 to-indigo-500 flex items-center justify-center">
          <Globe size={16} />
        </div>
        <div className="min-w-0 mr-2">
          <div className="text-sm font-semibold leading-tight flex items-center gap-1.5">
            Virtual Browser
            {status.runtime === "electron" && (
              <Badge tone="purple"><MousePointer2 size={9} /> Electron</Badge>
            )}
          </div>
          <div className="text-[10px] text-ink-400 flex items-center gap-1">
            <span className={cx("h-1.5 w-1.5 rounded-full", status.connected ? "bg-emerald-400" : "bg-amber-400")} />
            {status.connected ? status.version ?? "Chromium" : "Ready · opens on demand"}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <IconButton label="Back" onClick={() => active && void call({ type: "browser.back", tabId: active.id })}><ArrowLeft size={15} /></IconButton>
          <IconButton label="Forward" onClick={() => active && void call({ type: "browser.forward", tabId: active.id })}><ArrowRight size={15} /></IconButton>
          <IconButton label="Reload" onClick={() => active && void call({ type: "browser.reload", tabId: active.id })}><RefreshCw size={15} /></IconButton>
        </div>
        <form
          className="flex-1 flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (active) void navigate();
            else void open(url || "example.com");
          }}
        >
          <Input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="Search or enter URL" className="h-8 text-xs" />
          <Button size="sm" variant="primary" type="submit" disabled={busy}>
            {busy ? <Loader2 size={13} className="animate-spin" /> : "Go"}
          </Button>
        </form>
        <Button size="sm" variant="secondary" onClick={() => void open("https://example.com")} disabled={busy}>
          <Plus size={14} /> Tab
        </Button>
      </header>

      <div className="flex-1 min-h-0 flex">
        <div className="flex-1 min-w-0 flex flex-col">
          <div className="flex items-center gap-1 px-2 h-9 border-b border-ink-800 bg-ink-900 overflow-x-auto">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveId(tab.id)}
                className={cx(
                  "group flex items-center gap-1.5 h-7 pl-2.5 pr-1.5 rounded-md text-[11px] max-w-[200px] shrink-0",
                  tab.id === active?.id ? "bg-ink-800 text-ink-100" : "text-ink-400 hover:bg-ink-800/60",
                )}
              >
                {tab.loading ? <Loader2 size={11} className="animate-spin shrink-0" /> : <Globe size={11} className="shrink-0" />}
                <span className="truncate">{tab.title || "New tab"}</span>
                {tab.humanControlled && <Hand size={10} className="text-amber-300 shrink-0" />}
                <span
                  role="button"
                  tabIndex={0}
                  aria-label="Close tab"
                  onClick={(event) => {
                    event.stopPropagation();
                    void call({ type: "browser.close", tabId: tab.id });
                  }}
                  className="ml-0.5 text-ink-500 hover:text-ink-100"
                >
                  <X size={11} />
                </span>
              </button>
            ))}
            {tabs.length === 0 && <span className="text-[11px] text-ink-500 px-2">No tabs open</span>}
          </div>

          {error && <div className="px-4 py-2 text-xs text-red-300 bg-red-500/10 border-b border-red-500/20">{error}</div>}

          <div
            ref={viewportRef}
            tabIndex={active?.humanControlled ? 0 : -1}
            onWheel={(event) => void handleViewportWheel(event)}
            onKeyDown={(event) => void handleViewportKeyDown(event)}
            className={cx(
              "flex-1 min-h-0 relative bg-[#11131a] flex items-center justify-center overflow-hidden outline-none",
              active?.humanControlled && "ring-1 ring-inset ring-amber-400/50",
            )}
          >
            {active ? (
              <>
                {frame ? (
                  <img
                    ref={frameRef}
                    src={frame.dataUrl}
                    alt={active.title}
                    onClick={(event) => void handleViewportClick(event)}
                    className={cx(
                      "max-w-full max-h-full object-contain select-none",
                      active.humanControlled ? "cursor-pointer" : "cursor-default",
                    )}
                    draggable={false}
                  />
                ) : (
                  <div className="text-center text-ink-400">
                    <Loader2 size={22} className="animate-spin mx-auto mb-2" />
                    <p className="text-xs">Waiting for the page to render…</p>
                  </div>
                )}
                {active.loading && (
                  <div className="absolute top-2 right-2"><Badge tone="blue"><Loader2 size={10} className="animate-spin" /> loading</Badge></div>
                )}
                {active.humanControlled && (
                  <div className="absolute bottom-2 left-2">
                    <Badge tone="yellow"><Hand size={10} /> Human control · click or type here</Badge>
                  </div>
                )}
              </>
            ) : (
              <EmptyState
                icon={<Globe size={36} />}
                title="No tab open"
                body="Open a tab to browse manually, or ask an agent to research something — its tabs show up here live."
                action={<Button variant="primary" onClick={() => void open("https://example.com")} disabled={busy}><Plus size={14} /> Open a tab</Button>}
              />
            )}
          </div>

          {active && (
            <div className="h-9 shrink-0 border-t border-ink-800 px-3 flex items-center gap-3 text-[11px] text-ink-400">
              <button onClick={() => void togglePanel("console")} className={cx("flex items-center gap-1 hover:text-ink-100", panel === "console" && "text-ink-100")}>
                <TerminalSquare size={12} /> Console
              </button>
              <button onClick={() => void togglePanel("network")} className={cx("flex items-center gap-1 hover:text-ink-100", panel === "network" && "text-ink-100")}>
                <ExternalLink size={12} /> Network
              </button>
              {panel && (
                <button
                  onClick={() => void fetchLogs(active.id, panel)}
                  className="flex items-center gap-1 hover:text-ink-100 text-ink-400"
                  title="Refresh inspector"
                >
                  <RefreshCw size={11} />
                </button>
              )}
              <button
                onClick={() => void call({ type: "browser.humanControl", tabId: active.id, humanControlled: !active.humanControlled })}
                className={cx("flex items-center gap-1 hover:text-ink-100", active.humanControlled && "text-amber-300")}
              >
                <Hand size={12} /> {active.humanControlled ? "Human control" : "Agent control"}
              </button>
              <span className="ml-auto truncate">{active.url}</span>
            </div>
          )}

          {panel && active && (
            <div className="h-44 shrink-0 border-t border-ink-800 overflow-y-auto bg-ink-900 p-2 font-mono text-[10px]">
              {(logs[panel] as Record<string, unknown>[]).map((entry, index) => (
                <div key={index} className="py-0.5 border-b border-ink-800/60 text-ink-300 whitespace-pre-wrap break-all">
                  {panel === "console"
                    ? `[${String(entry.level)}] ${String(entry.text)}`
                    : `${String(entry.method)} ${String(entry.status ?? (entry.failed ? "ERR" : "…"))} ${String(entry.url)}`}
                </div>
              ))}
              {logs[panel].length === 0 && <div className="text-ink-500 p-2">No {panel} entries yet.</div>}
            </div>
          )}
        </div>

        <aside className="w-56 shrink-0 border-l border-ink-800 bg-ink-900 flex flex-col">
          <div className="px-3 h-9 flex items-center text-[11px] font-semibold uppercase tracking-wider text-ink-400 border-b border-ink-800">
            Tabs · {tabs.length}
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveId(tab.id)}
                className={cx(
                  "w-full text-left rounded-lg p-2 border",
                  tab.id === active?.id ? "border-[var(--color-accent)]/50 bg-ink-800" : "border-ink-800 hover:bg-ink-800/60",
                )}
              >
                <div className="flex items-center gap-1.5">
                  {tab.loading ? <Loader2 size={11} className="animate-spin" /> : <Globe size={11} className="text-ink-400" />}
                  <span className="text-[11px] truncate flex-1">{tab.title || "New tab"}</span>
                </div>
                <div className="text-[10px] text-ink-500 truncate mt-0.5">{tab.url}</div>
                <div className="flex items-center gap-1 mt-1">
                  {tab.agentId && <Badge tone="purple">agent</Badge>}
                  {tab.humanControlled && <Badge tone="yellow"><Hand size={9} /> you</Badge>}
                  <span className="text-[9px] text-ink-600 ml-auto">{timeAgo(tab.lastActiveAt)}</span>
                </div>
              </button>
            ))}
            {tabs.length === 0 && <p className="text-[11px] text-ink-500 px-2 py-4 text-center">No tabs yet.</p>}
          </div>
          {active && (
            <div className="p-2 border-t border-ink-800">
              <Button size="sm" variant="danger" className="w-full" onClick={() => void call({ type: "browser.close", tabId: active.id })}>
                <Trash2 size={12} /> Close tab
              </Button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function Header({ status }: { status: BrowserStatus | null }) {
  return (
    <div className="flex items-center gap-3">
      <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-sky-500 to-indigo-500 flex items-center justify-center">
        <Globe size={20} />
      </div>
      <div>
        <h1 className="text-xl font-semibold">Virtual Browser</h1>
        <p className="text-sm text-ink-400">
          A real Chromium your agents can drive. Watch tabs live, inspect requests, and take over when needed.
        </p>
      </div>
      {status?.runtime === "electron" && <Badge tone="purple"><MousePointer2 size={10} /> Electron</Badge>}
    </div>
  );
}