import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  Globe,
  Hand,
  Loader2,
  Lock,
  Monitor,
  MousePointer2,
  Plus,
  RefreshCw,
  Server,
  Shield,
  Sparkles,
  Square,
  TerminalSquare,
  Trash2,
  X,
} from "lucide-react";
import type { BrowserFrame, BrowserStatus, BrowserTab, ClientRequest, RecordedSkillStep, Skill } from "@opencrew/contracts";
import { Avatar, Badge, Button, Card, EmptyState, IconButton, Input, Modal, SectionHeader, Select, Textarea } from "../components/ui";
import { AgentEnvironmentPanel } from "../components/AgentEnvironmentPanel";
import { Section3DIcon, SubSectionIcon } from "../components/Bevel3DIcons";
import { useStore } from "../lib/store";
import { cx, timeAgo } from "../lib/format";

export function BrowserView() {
  const {
    agents,
    teams,
    browserTabs: tabs,
    browserFrames,
    browserStatus: status,
    connected,
    settings,
    view,
    request,
    syncBrowserStatus,
    syncBrowserFrame,
    browserTeaching,
    setBrowserTeachingRecording,
    recordBrowserTeachingStep,
    clearBrowserTeaching,
    pushToast,
    setView,
  } = useStore();
  const agentById = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents]);
  const [selectedAgentId, setSelectedAgentId] = useState<string>(
    view.kind === "browser" && view.agentId ? view.agentId : "all",
  );
  const [activeId, setActiveId] = useState<string | null>(
    view.kind === "browser" && view.tabId ? view.tabId : null,
  );
  const [vmModalOpen, setVmModalOpen] = useState(false);
  const [saveSkillModalOpen, setSaveSkillModalOpen] = useState(false);
  const [learnedSkillName, setLearnedSkillName] = useState("");
  const [learnedSkillGoal, setLearnedSkillGoal] = useState("");
  const [learnedStepsDraft, setLearnedStepsDraft] = useState<RecordedSkillStep[]>([]);
  const [returnToChatAfterSave, setReturnToChatAfterSave] = useState(true);
  const [savingSkill, setSavingSkill] = useState(false);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<"console" | "network" | null>(null);
  const [logs, setLogs] = useState<{ console: unknown[]; network: unknown[] }>({ console: [], network: [] });
  const [error, setError] = useState<string | null>(null);
  const frameRef = useRef<HTMLImageElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const lastClickedSelectorRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (view.kind === "browser") {
      if (view.agentId) setSelectedAgentId(view.agentId);
      if (view.tabId) setActiveId(view.tabId);
    }
  }, [view]);

  const scopedTabs = useMemo(
    () => (selectedAgentId === "all" ? tabs : tabs.filter((t) => t.agentId === selectedAgentId)),
    [tabs, selectedAgentId],
  );
  const scopedAgent = selectedAgentId !== "all" ? agentById.get(selectedAgentId) : undefined;
  const active = scopedTabs.find((tab) => tab.id === activeId) ?? scopedTabs[0] ?? null;
  const activeAgent = (active?.agentId ? agentById.get(active.agentId) : undefined) ?? scopedAgent;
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
    if (!activeId && scopedTabs[0]) setActiveId(scopedTabs[0].id);
    if (activeId && !scopedTabs.some((tab) => tab.id === activeId)) setActiveId(scopedTabs[0]?.id ?? null);
  }, [scopedTabs, activeId]);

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
      const targetUrl = target?.trim() || "about:blank";
      const targetAgentId = selectedAgentId !== "all" ? selectedAgentId : browserTeaching?.agentId;
      const result = await request<{ tab: BrowserTab }>({
        type: "browser.open",
        url: targetUrl,
        agentId: targetAgentId,
      });
      setActiveId(result.tab.id);
      if (browserTeaching?.recording && targetUrl !== "about:blank") {
        recordBrowserTeachingStep({
          kind: "navigate",
          title: `Open ${targetUrl}`,
          url: targetUrl,
        });
      }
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
      const targetUrl = url.trim();
      await request({ type: "browser.navigate", tabId: active.id, url: targetUrl });
      if (browserTeaching?.recording) {
        recordBrowserTeachingStep({
          kind: "navigate",
          title: `Navigate to ${targetUrl}`,
          url: targetUrl,
        });
      }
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
    const interactiveAllowed = Boolean(active?.humanControlled || browserTeaching?.recording);
    if (!active || !interactiveAllowed) return;
    viewportRef.current?.focus();
    const point = mapPoint(event.clientX, event.clientY);
    if (!point) return;

    type InspectedElement = {
      tag?: string;
      text?: string;
      selector?: string;
      placeholder?: string;
      ariaLabel?: string;
    };
    let inspected: InspectedElement | null = null;
    if (browserTeaching?.recording) {
      if (!active.humanControlled) {
        await call({ type: "browser.humanControl", tabId: active.id, humanControlled: true });
      }
      const res = await request<{ element: InspectedElement | null }>({
        type: "browser.inspectPoint",
        tabId: active.id,
        point,
      }).catch(() => null);
      inspected = res?.element ?? null;
      lastClickedSelectorRef.current = inspected?.selector;
    }

    await call({ type: "browser.clickAt", tabId: active.id, x: point.x, y: point.y });
    if (browserTeaching?.recording) {
      const label =
        inspected?.text ||
        inspected?.ariaLabel ||
        inspected?.placeholder ||
        inspected?.selector ||
        `element at (${point.x}, ${point.y})`;
      recordBrowserTeachingStep({
        kind: "click",
        title: `Click ${label}`,
        selector: inspected?.selector,
        url: active.url,
        detail: `at (${point.x}, ${point.y})${inspected?.tag ? ` · <${inspected.tag}>` : ""}`,
      });
    }
    const shot = await request<BrowserFrame>({ type: "browser.screenshot", tabId: active.id }).catch(() => null);
    if (shot) syncBrowserFrame(shot);
  };

  const handleViewportWheel = async (event: React.WheelEvent<HTMLDivElement>) => {
    const interactiveAllowed = Boolean(active?.humanControlled || browserTeaching?.recording);
    if (!active || !interactiveAllowed) return;
    const point = mapPoint(event.clientX, event.clientY) ?? { x: 640, y: 400 };
    await call({
      type: "browser.wheel",
      tabId: active.id,
      x: point.x,
      y: point.y,
      deltaX: event.deltaX,
      deltaY: event.deltaY,
    });
    if (browserTeaching?.recording && (Math.abs(event.deltaY) >= 8 || Math.abs(event.deltaX) >= 8)) {
      recordBrowserTeachingStep({
        kind: "scroll",
        title: `Scroll ${event.deltaY >= 0 ? "down" : "up"} on page`,
        detail: `dx=${Math.round(event.deltaX)}, dy=${Math.round(event.deltaY)}`,
        url: active.url,
      });
    }
  };

  const handleViewportKeyDown = async (event: React.KeyboardEvent<HTMLDivElement>) => {
    const interactiveAllowed = Boolean(active?.humanControlled || browserTeaching?.recording);
    if (!active || !interactiveAllowed) return;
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
    if (browserTeaching?.recording) {
      if (key.length === 1) {
        recordBrowserTeachingStep({
          kind: "type",
          title: `Type "${key}"${lastClickedSelectorRef.current ? ` into ${lastClickedSelectorRef.current}` : ""}`,
          text: key,
          selector: lastClickedSelectorRef.current,
          url: active.url,
        });
      } else {
        recordBrowserTeachingStep({
          kind: "key",
          title: `Press ${key}`,
          text: key,
          selector: lastClickedSelectorRef.current,
          url: active.url,
        });
      }
    }
    const shot = await request<BrowserFrame>({ type: "browser.screenshot", tabId: active.id }).catch(() => null);
    if (shot) syncBrowserFrame(shot);
  };

  const handleStartBrowserRecording = async () => {
    if (!browserTeaching) return;
    lastClickedSelectorRef.current = undefined;
    let targetTab = active;
    if (!targetTab) {
      try {
        const res = await request<{ tab: BrowserTab }>({
          type: "browser.ensureAgentTab",
          agentId: browserTeaching.agentId,
          url: "https://example.com",
        });
        targetTab = res.tab;
        setActiveId(res.tab.id);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    }
    if (targetTab && !targetTab.humanControlled) {
      await call({ type: "browser.humanControl", tabId: targetTab.id, humanControlled: true });
    }
    setBrowserTeachingRecording(true);
    if (targetTab?.url && targetTab.url !== "about:blank") {
      recordBrowserTeachingStep({
        kind: "navigate",
        title: `Open ${targetTab.url}`,
        url: targetTab.url,
      });
    }
  };

  const handleStopAndReviewBrowserSkill = () => {
    if (!browserTeaching) return;
    setBrowserTeachingRecording(false);
    let hostLabel = "Web Task";
    try {
      const firstUrl = browserTeaching.steps.find((s) => s.url)?.url ?? active?.url;
      if (firstUrl && firstUrl !== "about:blank") {
        hostLabel = new URL(firstUrl).hostname.replace(/^www\./, "");
      }
    } catch {
      // keep default
    }
    setLearnedSkillName(`Browser Task · ${hostLabel}`);
    setLearnedSkillGoal(
      `Perform the ${browserTeaching.steps.length}-step browser workflow on ${hostLabel} reliably and verify the result.`,
    );
    setLearnedStepsDraft(browserTeaching.steps);
    setSaveSkillModalOpen(true);
  };

  const saveLearnedBrowserSkill = async () => {
    if (!browserTeaching || savingSkill) return;
    setSavingSkill(true);
    try {
      const skill = await request<Skill>({
        type: "skill.learnFromSteps",
        name: learnedSkillName.trim() || "Learned Browser Skill",
        description: learnedSkillGoal.trim(),
        source: "browser",
        steps: learnedStepsDraft,
        agentId: browserTeaching.agentId,
      });
      setSaveSkillModalOpen(false);
      const returnConvId = browserTeaching.conversationId;
      const agentName = browserTeaching.agentName;
      clearBrowserTeaching();
      pushToast("success", `${agentName} learned "${skill.name}" (${learnedStepsDraft.length} steps).`);
      if (returnToChatAfterSave && returnConvId) {
        setView({ kind: "chat", conversationId: returnConvId });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingSkill(false);
    }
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
      <header className="h-14 shrink-0 border-b bevel-panel px-4 flex items-center gap-2.5">
        {activeAgent ? (
          <Avatar
            value={activeAgent.avatar}
            size={42}
            color={activeAgent.color || "#0ea5e9"}
            status={activeAgent.status}
          />
        ) : (
          <Section3DIcon name="browser" size="sm" active />
        )}
        <div className="min-w-0 mr-2">
          <div className="text-sm font-semibold leading-tight flex items-center gap-1.5">
            {activeAgent ? `${activeAgent.name} · Browser` : "Virtual Browser"}
            {status.runtime === "electron" && (
              <Badge tone="purple"><MousePointer2 size={9} /> Electron</Badge>
            )}
          </div>
          <div className="text-[10px] text-ink-400 flex items-center gap-1.5">
            <span className={cx("h-1.5 w-1.5 rounded-full", status.connected ? "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]" : "bg-amber-400")} />
            {status.connected ? status.version ?? "Chromium" : "Ready · opens on demand"}
            {settings.autoConnectBrowser && (
              <span className="ml-1 px-1.5 py-0.2 rounded-full bg-[var(--badge-green-bg)] text-[var(--badge-green-fg)] border border-[var(--badge-green-border)]">
                Auto-attached to agents
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-0.5 bg-[var(--chip-bg)] border border-[var(--line-subtle)] rounded-xl p-0.5">
          <IconButton
            label="Back"
            onClick={() => {
              if (!active) return;
              if (browserTeaching?.recording) {
                recordBrowserTeachingStep({ kind: "navigate", title: "Go back in browser history", url: active.url });
              }
              void call({ type: "browser.back", tabId: active.id });
            }}
          >
            <ArrowLeft size={14} />
          </IconButton>
          <IconButton
            label="Forward"
            onClick={() => {
              if (!active) return;
              if (browserTeaching?.recording) {
                recordBrowserTeachingStep({ kind: "navigate", title: "Go forward in browser history", url: active.url });
              }
              void call({ type: "browser.forward", tabId: active.id });
            }}
          >
            <ArrowRight size={14} />
          </IconButton>
          <IconButton
            label="Reload"
            onClick={() => {
              if (!active) return;
              if (browserTeaching?.recording) {
                recordBrowserTeachingStep({ kind: "navigate", title: `Reload ${active.url}`, url: active.url });
              }
              void call({ type: "browser.reload", tabId: active.id });
            }}
          >
            <RefreshCw size={14} />
          </IconButton>
        </div>
        <form
          className="flex-1 flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (active) void navigate();
            else void open(url || "example.com");
          }}
        >
          <div className="relative flex-1">
            {active?.url?.startsWith("https://") ? (
              <Lock size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-emerald-400/80 pointer-events-none" />
            ) : (
              <Globe size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-amber-300/80 pointer-events-none" />
            )}
            <Input
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="Search or enter URL"
              className="h-8 text-xs pl-8 rounded-full bg-ink-950/80"
            />
          </div>
          <Button size="sm" variant="primary" type="submit" disabled={busy}>
            {busy ? <Loader2 size={13} className="animate-spin" /> : "Go"}
          </Button>
        </form>
        <Button size="sm" variant="secondary" onClick={() => void open("https://example.com")} disabled={busy}>
          <Plus size={14} /> {scopedAgent ? `${scopedAgent.name} Tab` : "Tab"}
        </Button>
      </header>

      {/* TEACH A TASK 01.jpg Live Browser Skill Recording Banner */}
      {browserTeaching && (
        <div
          data-testid="browser-teaching-banner"
          className="shrink-0 bg-[#1a1a1f] border-b border-white/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-white shadow-lg"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={cx(
                "h-2.5 w-2.5 rounded-full shrink-0",
                browserTeaching.recording
                  ? "bg-red-500 animate-pulse shadow-[0_0_10px_rgba(239,68,68,0.9)]"
                  : "bg-red-500/80",
              )}
            />
            <span className="text-xs sm:text-sm font-medium text-white/95 truncate">
              Show <span className="font-semibold text-white">{browserTeaching.agentName}</span> a task on this page.{" "}
              <span className="text-white/80">
                {browserTeaching.agentName} learns the steps and can do the task again.
              </span>
            </span>
            {browserTeaching.recording && (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-red-500/20 text-red-200 border border-red-400/30 font-medium shrink-0">
                {browserTeaching.steps.length} step{browserTeaching.steps.length === 1 ? "" : "s"} recorded
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!browserTeaching.recording ? (
              <button
                type="button"
                data-testid="browser-start-recording-btn"
                onClick={() => void handleStartBrowserRecording()}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#e11d48] hover:bg-[#be123c] text-white text-xs font-semibold shadow-sm transition-colors"
              >
                <span className="h-2.5 w-2.5 rounded-full bg-white" />
                Start recording
              </button>
            ) : (
              <button
                type="button"
                data-testid="browser-stop-recording-btn"
                onClick={handleStopAndReviewBrowserSkill}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-sm transition-colors"
              >
                <Square size={11} className="fill-current" />
                Stop &amp; Learn Skill ({browserTeaching.steps.length})
              </button>
            )}
            <button
              type="button"
              aria-label="Cancel skill recording"
              onClick={clearBrowserTeaching}
              className="h-7 w-7 rounded-full inline-flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {/* Per-Agent Virtual Browser Switcher & Isolation Strip */}
      <div className="shrink-0 border-b border-[var(--line-subtle)] bg-[var(--surface-1)]/60 px-4 py-2 flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">Agent Browser Space:</span>
        <Select
          aria-label="Filter browser by agent"
          value={selectedAgentId}
          onChange={(e) => setSelectedAgentId(e.target.value)}
          className="h-7 text-xs max-w-[260px]"
        >
          <option value="all">All Agents ({tabs.length} tab{tabs.length === 1 ? "" : "s"})</option>
          {agents.filter((a) => !a.teamOnly).map((a) => {
            const count = tabs.filter((t) => t.agentId === a.id).length;
            return (
              <option key={a.id} value={a.id}>
                [Single] {a.name} ({count} tab{count === 1 ? "" : "s"})
              </option>
            );
          })}
          {teams.map((tm) => (
            <optgroup key={tm.id} label={`Team · ${tm.name}`}>
              {tm.members.map((m) => {
                const ag = agentById.get(m.agentId);
                if (!ag) return null;
                const count = tabs.filter((t) => t.agentId === ag.id).length;
                return (
                  <option key={ag.id} value={ag.id}>
                    {ag.name} — {ag.role} ({count} tab{count === 1 ? "" : "s"})
                  </option>
                );
              })}
            </optgroup>
          ))}
        </Select>
        {scopedAgent ? (
          <>
            <Badge tone="green">
              <Shield size={10} /> Isolated BrowserContext · {scopedAgent.browserProfile?.partition ?? `persist:agent-${scopedAgent.id}`}
            </Badge>
            <Button size="sm" variant="ghost" onClick={() => setVmModalOpen(true)}>
              <Server size={12} /> Open {scopedAgent.name} VM
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelectedAgentId("all")}>
              Show All Agents
            </Button>
          </>
        ) : (
          <span className="text-[11px] text-ink-400">
            All {agents.length} standalone &amp; team agents each have an isolated BrowserContext + dedicated VM.
          </span>
        )}
      </div>

      <div className="flex-1 min-h-0 flex">
        <div className="flex-1 min-w-0 flex flex-col">
          <div className="flex items-center gap-1.5 px-2.5 h-10 border-b border-[var(--line-subtle)] bg-ink-900/70 backdrop-blur-md overflow-x-auto">
            {scopedTabs.map((tab) => {
              const tabAgent = tab.agentId ? agentById.get(tab.agentId) : undefined;
              const isSelected = tab.id === active?.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveId(tab.id)}
                  className={cx(
                    "group flex items-center gap-2 h-7 pl-1.5 pr-2 rounded-lg text-[11px] max-w-[230px] shrink-0 transition-all border",
                    isSelected
                      ? "bg-[var(--chip-bg)] text-ink-100 border-[var(--line-strong)] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                      : "text-ink-400 border-transparent hover:bg-[var(--chip-hover)] hover:text-ink-200",
                  )}
                >
                  {tab.loading ? (
                    <Loader2 size={13} className="animate-spin shrink-0 text-[var(--color-accent-soft)] ml-0.5" />
                  ) : tabAgent ? (
                    <Avatar
                      value={tabAgent.avatar}
                      size={18}
                      color={tabAgent.color || "#0ea5e9"}
                    />
                  ) : (
                    <Globe size={13} className="shrink-0 text-sky-400" />
                  )}
                  <span className="truncate font-medium">{tab.title || "New tab"}</span>
                  {tabAgent && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-[var(--chip-bg)] text-ink-300 shrink-0">
                      {tabAgent.name}
                    </span>
                  )}
                  {tab.humanControlled && <Hand size={10} className="text-amber-300 shrink-0" />}
                  {!tab.humanControlled && tab.takeoverRequested && (
                    <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse shrink-0" title={tab.takeoverRequested.message || tab.takeoverRequested.reason} />
                  )}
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
              );
            })}
            {scopedTabs.length === 0 && (
              <span className="text-[11px] text-ink-500 px-2">
                {scopedAgent ? `No tabs open in ${scopedAgent.name}'s isolated browser yet` : "No tabs open"}
              </span>
            )}
          </div>

          {error && <div className="px-4 py-2 text-xs text-red-300 bg-red-500/10 border-b border-red-500/20">{error}</div>}
          {active && active.takeoverRequested && !active.humanControlled && (
            <div className="px-4 py-2 text-xs bg-amber-500/12 border-b border-amber-400/30 text-amber-100 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="font-semibold text-amber-200">
                  Takeover requested ({active.takeoverRequested.reason}):
                </span>{" "}
                <span className="text-amber-100/90">
                  {active.takeoverRequested.message || "Agent could not complete this check on its own and asked you to finish it."}
                </span>
              </div>
              <Button
                size="sm"
                variant="primary"
                onClick={() => void call({ type: "browser.humanControl", tabId: active.id, humanControlled: true })}
              >
                <Hand size={12} /> Take over browser
              </Button>
            </div>
          )}

          <div
            ref={viewportRef}
            tabIndex={active?.humanControlled || browserTeaching?.recording ? 0 : -1}
            onWheel={(event) => void handleViewportWheel(event)}
            onKeyDown={(event) => void handleViewportKeyDown(event)}
            className={cx(
              "flex-1 min-h-0 relative flex items-center justify-center overflow-hidden outline-none",
              active ? "bg-[#080a10]" : "bg-ink-950/60",
              browserTeaching?.recording
                ? "ring-2 ring-inset ring-red-500/70"
                : active?.humanControlled && "ring-1 ring-inset ring-amber-400/50",
            )}
          >
            {active ? (
              <>
                {frame && /^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(frame.dataUrl) ? (
                  <img
                    ref={frameRef}
                    src={frame.dataUrl}
                    alt={active.title}
                    onClick={(event) => void handleViewportClick(event)}
                    className={cx(
                      "max-w-full max-h-full object-contain select-none rounded-lg shadow-2xl",
                      active.humanControlled || browserTeaching?.recording ? "cursor-pointer" : "cursor-default",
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
                  <div className="absolute top-3 right-3"><Badge tone="blue"><Loader2 size={10} className="animate-spin" /> loading</Badge></div>
                )}
                {active.humanControlled && (
                  <div className="absolute bottom-3 left-3">
                    <Badge tone="yellow"><Hand size={10} /> Human control · click or type here</Badge>
                  </div>
                )}
              </>
            ) : (
              <EmptyState
                icon={<Section3DIcon name="browser" size="lg" active />}
                title="No tab open"
                body="Open a tab to browse manually, or ask an agent to research something — each agent's tabs show up here."
                action={<Button variant="primary" onClick={() => void open("https://example.com")} disabled={busy}><Plus size={14} /> Open a tab</Button>}
              />
            )}
          </div>

          {active && (
            <div className="h-9 shrink-0 border-t border-[var(--line-subtle)] bg-ink-900/75 px-3 flex items-center gap-3 text-[11px] text-ink-400">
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
                <Hand size={12} /> {active.humanControlled ? "Human control (click to return to agent)" : "Agent control"}
              </button>
              {activeAgent && (
                <span className="flex items-center gap-1.5 text-ink-200 pl-2 border-l border-[var(--line-subtle)]">
                  <Avatar value={activeAgent.avatar} size={22} color={activeAgent.color} status={activeAgent.status} />
                  {activeAgent.name}
                </span>
              )}
              <span className="ml-auto truncate font-mono text-[10px] text-ink-500">{active.url}</span>
            </div>
          )}

          {panel && active && (
            <div className="h-44 shrink-0 border-t border-[var(--line-subtle)] overflow-y-auto bg-ink-950/90 p-2 font-mono text-[10px]">
              {(logs[panel] as Record<string, unknown>[]).map((entry, index) => (
                <div key={index} className="py-0.5 border-b border-[var(--line-subtle)] text-ink-300 whitespace-pre-wrap break-all">
                  {panel === "console"
                    ? `[${String(entry.level)}] ${String(entry.text)}`
                    : `${String(entry.method)} ${String(entry.status ?? (entry.failed ? "ERR" : "…"))} ${String(entry.url)}`}
                </div>
              ))}
              {logs[panel].length === 0 && <div className="text-ink-500 p-2">No {panel} entries yet.</div>}
            </div>
          )}
        </div>

        <aside className="w-64 shrink-0 border-l border-[var(--line-subtle)] bg-ink-900/65 backdrop-blur-xl flex flex-col">
          <div className="px-3.5 h-10 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-ink-300 border-b border-[var(--line-subtle)]">
            <span className="inline-flex items-center gap-2">
              <SubSectionIcon name="browser-tabs" size="xs" />
              <span>Tabs · {scopedTabs.length}</span>
            </span>
          </div>
          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
            {scopedTabs.map((tab) => {
              const tabAgent = tab.agentId ? agentById.get(tab.agentId) : undefined;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveId(tab.id)}
                  className={cx(
                    "w-full text-left rounded-xl p-2.5 border transition-all",
                    tab.id === active?.id
                      ? "border-[var(--color-accent)]/55 bg-[var(--chip-bg)] shadow-[0_6px_20px_-8px_rgba(124,108,255,0.45)]"
                      : "border-[var(--line-subtle)] bg-[var(--chip-bg)] hover:bg-[var(--chip-hover)]",
                  )}
                >
                  <div className="flex items-center gap-2">
                    {tab.loading ? (
                      <Loader2 size={14} className="animate-spin text-[var(--color-accent-soft)] shrink-0" />
                    ) : tabAgent ? (
                      <Avatar
                        value={tabAgent.avatar}
                        size={24}
                        color={tabAgent.color || "#0ea5e9"}
                      />
                    ) : (
                      <Section3DIcon name="browser" size="xs" active />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-ink-100 truncate">{tab.title || "New tab"}</div>
                      <div className="text-[10px] text-ink-500 truncate">{tab.url}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 mt-2">
                    {tabAgent ? (
                      <Badge tone="purple">{tabAgent.name}</Badge>
                    ) : tab.agentId ? (
                      <Badge tone="purple">Agent</Badge>
                    ) : (
                      <Badge tone="blue">Browser</Badge>
                    )}
                    {tab.humanControlled && <Badge tone="yellow"><Hand size={9} /> you</Badge>}
                    {!tab.humanControlled && tab.takeoverRequested && <Badge tone="yellow">Needs you</Badge>}
                    <span className="text-[9px] text-ink-500 ml-auto">{timeAgo(tab.lastActiveAt)}</span>
                  </div>
                </button>
              );
            })}
            {scopedTabs.length === 0 && <p className="text-[11px] text-ink-500 px-2 py-4 text-center">No tabs yet.</p>}
          </div>
          {active && (
            <div className="p-2.5 border-t border-[var(--line-subtle)]">
              <Button size="sm" variant="danger" className="w-full" onClick={() => void call({ type: "browser.close", tabId: active.id })}>
                <Trash2 size={12} /> Close tab
              </Button>
            </div>
          )}
        </aside>
      </div>

      {scopedAgent && (
        <Modal
          open={vmModalOpen}
          onClose={() => setVmModalOpen(false)}
          title={`${scopedAgent.name} — Dedicated Virtual Machine`}
          width="max-w-3xl"
        >
          <AgentEnvironmentPanel agent={scopedAgent} defaultSection="vm" />
        </Modal>
      )}

      {/* Save Learned Browser Skill Modal */}
      <Modal
        open={saveSkillModalOpen}
        onClose={() => setSaveSkillModalOpen(false)}
        title={`Save Learned Browser Skill · ${browserTeaching?.agentName ?? "Agent"}`}
        width="max-w-xl"
      >
        <div className="space-y-3">
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3 py-2 text-xs text-emerald-200 flex items-center gap-2">
            <Sparkles size={14} className="text-emerald-300 shrink-0" />
            <span>
              Captured <strong>{learnedStepsDraft.length}</strong> browser step{learnedStepsDraft.length === 1 ? "" : "s"}.{" "}
              {browserTeaching?.agentName} will save this as a reusable Skill and run it autonomously next time.
            </span>
          </div>
          <div>
            <label className="text-[11px] font-medium text-ink-300 block mb-1">Skill name</label>
            <Input
              value={learnedSkillName}
              onChange={(e) => setLearnedSkillName(e.target.value)}
              placeholder="e.g., Export weekly analytics report"
            />
          </div>
          <div>
            <label className="text-[11px] font-medium text-ink-300 block mb-1">Goal / context</label>
            <Textarea
              rows={2}
              value={learnedSkillGoal}
              onChange={(e) => setLearnedSkillGoal(e.target.value)}
              placeholder="Describe what this browser workflow accomplishes and how to verify completion…"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-medium text-ink-300">Recorded steps ({learnedStepsDraft.length})</label>
              <button
                type="button"
                onClick={() =>
                  setLearnedStepsDraft((prev) => [
                    ...prev,
                    {
                      id: `rstep_${Date.now()}`,
                      order: prev.length + 1,
                      kind: "note",
                      title: "Verify final page result",
                      at: new Date().toISOString(),
                    },
                  ])
                }
                className="text-[11px] text-[var(--color-accent-soft)] hover:underline"
              >
                + Add verification note
              </button>
            </div>
            <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
              {learnedStepsDraft.length === 0 ? (
                <div className="text-xs text-ink-500 py-4 text-center border border-dashed border-[var(--line-subtle)] rounded-xl">
                  No steps recorded yet — add a quick note or record actions on the page first.
                </div>
              ) : (
                learnedStepsDraft.map((step, idx) => (
                  <div
                    key={step.id}
                    className="flex items-start justify-between gap-2 rounded-lg bg-[var(--chip-bg)] border border-[var(--line-subtle)] px-2.5 py-1.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-ink-800 text-ink-300">
                          {idx + 1}. {step.kind}
                        </span>
                        <span className="font-medium text-ink-100 truncate">{step.title}</span>
                      </div>
                      {(step.selector || step.url || step.detail) && (
                        <div className="text-[10px] text-ink-400 font-mono truncate mt-0.5">
                          {[step.selector, step.url, step.detail].filter(Boolean).join(" · ")}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setLearnedStepsDraft((prev) => prev.filter((item) => item.id !== step.id))
                      }
                      className="text-ink-500 hover:text-red-300 shrink-0 mt-0.5"
                      title="Remove step"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-ink-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={returnToChatAfterSave}
              onChange={(e) => setReturnToChatAfterSave(e.target.checked)}
              className="rounded border-ink-600"
            />
            Return to {browserTeaching?.agentName}&apos;s main chat after saving
          </label>
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setSaveSkillModalOpen(false)}>
              Keep recording
            </Button>
            <Button
              variant="primary"
              disabled={savingSkill || !learnedSkillName.trim()}
              onClick={() => void saveLearnedBrowserSkill()}
            >
              {savingSkill ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
              Learn &amp; Attach Skill
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function Header({ status }: { status: BrowserStatus | null }) {
  return (
    <div className="flex items-center gap-3.5">
      <Section3DIcon name="browser" size="lg" active />
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Virtual Browser</h1>
        <p className="text-sm text-ink-400">
          A real Chromium your agents can drive. Watch tabs live, inspect requests, and take over when needed.
        </p>
      </div>
      {status?.runtime === "electron" && <Badge tone="purple"><MousePointer2 size={10} /> Electron</Badge>}
    </div>
  );
}