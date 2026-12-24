import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  Check,
  CircleStop,
  Download,
  ExternalLink,
  Globe2,
  Hand,
  Loader2,
  LockKeyhole,
  Mic,
  MicOff,
  Monitor,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import type {
  BrowserFrame,
  BrowserStatus,
  BrowserTab,
  CopilotActionResult,
  CopilotActionResultStatus,
  CopilotActionPolicy,
  CopilotActionProposal,
  CopilotAutomationPace,
  CopilotPerceptionMode,
  CopilotServerStatus,
  ComputerAction,
  DesktopCopilotMode,
  NativeDesktopStatus,
  NativeScreenFrame,
  NativeScreenSource,
} from "@opencrew/contracts";
import { Badge, Button, Card, Select, Textarea } from "../components/ui";
import { useStore } from "../lib/store";
import { localCopilotMockReply } from "@opencrew/core/copilot/mock";
import { cx } from "../lib/format";

type SessionState = "idle" | "connecting" | "ready";
type MessageRole = "user" | "assistant" | "system";
interface ChatLine { id: string; role: MessageRole; text: string; streaming?: boolean }
interface LocalModelDownload {
  state: "idle" | "downloading" | "complete" | "error";
  status: string;
  percent?: number;
}
interface FramePreview {
  mode: DesktopCopilotMode;
  targetId: string;
  label: string;
  dataUrl: string;
  mimeType: "image/jpeg" | "image/png";
  width: number;
  height: number;
  capturedAt: string;
}
interface MicGraph {
  stream: MediaStream;
  context: AudioContext;
  source: MediaStreamAudioSourceNode;
  processor: ScriptProcessorNode;
  mute: GainNode;
}
type LiveFrameRate = "0.5" | "1" | "2";
interface LiveVideoControl {
  stopped: boolean;
  paused: boolean;
  intervalMs: number;
  timeout: ReturnType<typeof setTimeout> | null;
  schedule: (delayMs: number) => void;
  tick: () => Promise<void>;
}
interface ActionFeedback {
  proposal: CopilotActionProposal;
  status: "proposed" | CopilotActionResultStatus | "expired";
  detail: string;
  updatedAt: number;
}

const LIVE_VIDEO_FRAME_INTERVALS: Record<LiveFrameRate, number> = {
  "0.5": 2_000,
  "1": 1_000,
  "2": 500,
};
const MAX_LIVE_VIDEO_BUFFERED_BYTES = 1_000_000;

export function CopilotView({ compact = false }: { compact?: boolean } = {}) {
  const {
    agents,
    browserTabs,
    browserStatus,
    connected,
    request,
    syncBrowserStatus,
    syncBrowserFrame,
    setView,
  } = useStore();
  const [mode, setMode] = useState<DesktopCopilotMode>(() => {
    const stored = localStorage.getItem("opencrew.copilot.mode");
    return stored === "native" || stored === "browser" ? stored : compact ? "native" : "browser";
  });
  const [perceptionMode, setPerceptionMode] = useState<CopilotPerceptionMode>(() => {
    const stored = localStorage.getItem("opencrew.copilot.perception");
    return stored === "cloud-gemini" || stored === "cloud-roboflow" || stored === "local-oss" ? stored : "cloud-gemini";
  });
  const [actionPolicy, setActionPolicy] = useState<CopilotActionPolicy>(() => localStorage.getItem("opencrew.copilot.actionPolicy") === "manual" ? "manual" : "assisted");
  const [automationPace, setAutomationPace] = useState<CopilotAutomationPace>(() => {
    const stored = localStorage.getItem("opencrew.copilot.automationPace");
    return stored === "careful" || stored === "fast" ? stored : "balanced";
  });
  const [takenOver, setTakenOver] = useState(false);
  const [liveFrameRate, setLiveFrameRate] = useState<LiveFrameRate>("2");
  const [voiceRepliesEnabled, setVoiceRepliesEnabled] = useState(false);
  const [activeAction, setActiveAction] = useState<CopilotActionProposal | null>(null);
  const [lastActionFeedback, setLastActionFeedback] = useState<ActionFeedback | null>(null);
  const [plannerAgentId, setPlannerAgentId] = useState("");
  const [browserTabId, setBrowserTabId] = useState("");
  const [nativeStatus, setNativeStatus] = useState<NativeDesktopStatus | null>(null);
  const [nativeScreens, setNativeScreens] = useState<NativeScreenSource[]>([]);
  const [nativeScreenId, setNativeScreenId] = useState("");
  const [nativeAvailable, setNativeAvailable] = useState(Boolean(window.openCrewDesktop));
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<FramePreview | null>(null);
  const [copilotStatus, setCopilotStatus] = useState<CopilotServerStatus | null>(null);
  const [modelDownload, setModelDownload] = useState<LocalModelDownload>({ state: "idle", status: "" });
  const [sessionState, setSessionState] = useState<SessionState>("idle");
  const [plannerBusy, setPlannerBusy] = useState(false);
  const [latestObservation, setLatestObservation] = useState<{ text: string; capturedAt: string; liveVideo: boolean } | null>(null);
  const [speechTranscript, setSpeechTranscript] = useState("");
  const [mockActive, setMockActive] = useState(false);
  const [microphoneActive, setMicrophoneActive] = useState(false);
  const [speechFinalizing, setSpeechFinalizing] = useState(false);
  const [liveVideoActive, setLiveVideoActive] = useState(false);
  const [liveVideoPaused, setLiveVideoPaused] = useState(false);
  const [messages, setMessages] = useState<ChatLine[]>([]);
  const [pendingActions, setPendingActions] = useState<CopilotActionProposal[]>([]);
  const [prompt, setPrompt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const modelDownloadAbortRef = useRef<AbortController | null>(null);
  const previewRef = useRef<FramePreview | null>(null);
  const micRef = useRef<MicGraph | null>(null);
  const liveVideoRef = useRef<LiveVideoControl | null>(null);
  const liveVideoActionIdsRef = useRef(new Set<string>());
  const sessionModeRef = useRef<DesktopCopilotMode | null>(null);
  const sessionPerceptionRef = useRef<CopilotPerceptionMode | null>(null);
  const voiceRepliesRef = useRef(false);
  const takenOverRef = useRef(false);
  const assistantReplyRef = useRef("");
  const chatEndRef = useRef<HTMLDivElement>(null);

  const selectedBrowserTab = useMemo(
    () => browserTabs.find((tab) => tab.id === browserTabId) ?? browserTabs[0] ?? null,
    [browserTabs, browserTabId],
  );
  const plannerAgents = useMemo(
    () => agents.filter((agent) => !agent.teamOnly && (agent.provider !== "acp" || Boolean(agent.acpCommand))),
    [agents],
  );
  const selectedPlanner = plannerAgents.find((agent) => agent.id === plannerAgentId) ?? plannerAgents[0] ?? null;
  const sessionBusy = sessionState !== "idle" || mockActive;
  const perceptionConfigured = perceptionMode === "cloud-gemini"
    ? Boolean(copilotStatus?.geminiLiveConfigured)
    : perceptionMode === "cloud-roboflow"
      ? Boolean(copilotStatus?.roboflowConfigured)
      : true;
  const perceptionMissingMessage = perceptionMode === "cloud-gemini"
    ? "Gemini Live cloud perception needs a Gemini API key. Add a Gemini API-key account or set GEMINI_API_KEY, then restart the local server."
    : "Roboflow cloud perception needs a server-side ROBOFLOW_API_KEY. Add it to the server environment and restart the local server.";

  const addMessage = useCallback((role: MessageRole, text: string) => {
    setMessages((previous) => [...previous, { id: `${Date.now()}-${Math.random()}`, role, text }].slice(-80));
  }, []);

  const postToLive = useCallback((value: unknown) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    socket.send(JSON.stringify(value));
    return true;
  }, []);

  const sendActionResult = useCallback((result: CopilotActionResult) => {
    postToLive({ type: "action-result", ...result, approved: result.status === "dispatched" });
  }, [postToLive]);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/copilot/status", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Status request failed (${response.status})`);
        return response.json() as Promise<CopilotServerStatus>;
      })
      .then((status) => { if (!cancelled) setCopilotStatus(status); })
      .catch(() => { if (!cancelled) setCopilotStatus({ geminiLiveConfigured: false, geminiLiveModel: "gemini-2.0-flash-live-001", roboflowConfigured: false, roboflowVisionModel: "qwen3vl-2b-instruct", localVisionModel: "qwen3-vl:2b", localSpeechConfigured: false }); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!connected) return;
    let cancelled = false;
    void request<BrowserStatus>({ type: "browser.status" })
      .then((next) => { if (!cancelled) syncBrowserStatus(next); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [connected, request, syncBrowserStatus]);

  useEffect(() => {
    if (!browserTabId && browserTabs[0]) setBrowserTabId(browserTabs[0].id);
    if (browserTabId && !browserTabs.some((tab) => tab.id === browserTabId)) setBrowserTabId(browserTabs[0]?.id ?? "");
  }, [browserTabs, browserTabId]);

  useEffect(() => {
    if (!plannerAgentId || !plannerAgents.some((agent) => agent.id === plannerAgentId)) {
      setPlannerAgentId(plannerAgents[0]?.id ?? "");
    }
  }, [plannerAgentId, plannerAgents]);

  useEffect(() => { localStorage.setItem("opencrew.copilot.mode", mode); }, [mode]);
  useEffect(() => { localStorage.setItem("opencrew.copilot.perception", perceptionMode); }, [perceptionMode]);
  useEffect(() => { localStorage.setItem("opencrew.copilot.actionPolicy", actionPolicy); }, [actionPolicy]);
  useEffect(() => { localStorage.setItem("opencrew.copilot.automationPace", automationPace); }, [automationPace]);
  useEffect(() => {
    if (!lastActionFeedback) return;
    const feedbackKey = lastActionFeedback.updatedAt;
    const remaining = Math.max(0, 15_000 - (Date.now() - feedbackKey));
    const timeout = setTimeout(() => {
      setLastActionFeedback((current) => current?.updatedAt === feedbackKey ? null : current);
    }, remaining);
    return () => clearTimeout(timeout);
  }, [lastActionFeedback]);
  useEffect(() => {
    voiceRepliesRef.current = voiceRepliesEnabled;
    if (!voiceRepliesEnabled) window.speechSynthesis?.cancel();
  }, [voiceRepliesEnabled]);

  useEffect(() => {
    if (mode !== "native") return;
    const bridge = window.openCrewDesktop;
    setNativeAvailable(Boolean(bridge));
    setNativeStatus(null);
    setNativeScreens([]);
    setNativeScreenId("");
    if (!bridge) return;
    let cancelled = false;
    void Promise.all([bridge.status(), bridge.listScreens()])
      .then(([status, screens]) => {
        if (cancelled) return;
        setNativeStatus(status);
        setNativeScreens(screens);
        setNativeScreenId((current) => screens.some((source) => source.id === current) ? current : screens[0]?.id ?? "");
      })
      .catch((reason) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason));
      });
    return () => { cancelled = true; };
  }, [mode]);

  useEffect(() => {
    previewRef.current = null;
    setPreview(null);
    setLatestObservation(null);
  }, [mode, browserTabId, nativeScreenId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages, pendingActions]);

  const stopMicrophone = useCallback(async () => {
    const graph = micRef.current;
    micRef.current = null;
    setMicrophoneActive(false);
    if (!graph) return;
    if (sessionPerceptionRef.current === "local-oss" || sessionPerceptionRef.current === "cloud-roboflow") setSpeechFinalizing(true);
    postToLive({ type: "audio-end" });
    graph.processor.onaudioprocess = null;
    graph.source.disconnect();
    graph.processor.disconnect();
    graph.mute.disconnect();
    for (const track of graph.stream.getTracks()) track.stop();
    await graph.context.close().catch(() => undefined);
  }, [postToLive]);

  const stopLiveVideo = useCallback((notify = true) => {
    const stream = liveVideoRef.current;
    liveVideoRef.current = null;
    liveVideoActionIdsRef.current.clear();
    if (stream) {
      stream.stopped = true;
      if (stream.timeout) clearTimeout(stream.timeout);
      stream.timeout = null;
    }
    setLiveVideoActive(false);
    setLiveVideoPaused(false);
    if (notify && stream) setNotice("Live video stopped. No more screen frames are being sent.");
  }, []);

  const pauseLiveVideoForAction = useCallback((callId: string, requiresApproval: boolean) => {
    const stream = liveVideoRef.current;
    if (!stream || stream.stopped) return;
    liveVideoActionIdsRef.current.add(callId);
    if (stream.paused) return;
    stream.paused = true;
    if (stream.timeout) clearTimeout(stream.timeout);
    stream.timeout = null;
    setLiveVideoActive(false);
    setLiveVideoPaused(true);
    setNotice(requiresApproval
      ? "Live screen sharing paused while you review the proposed action. It resumes after your decision."
      : "Live screen sharing paused briefly while Copilot dispatches a routine action; it resumes for result verification.");
  }, []);

  const finishLiveVideoAction = useCallback((callId: string, willContinue = false) => {
    liveVideoActionIdsRef.current.delete(callId);
    const stream = liveVideoRef.current;
    if (liveVideoActionIdsRef.current.size > 0) return;
    if (!stream || !stream.paused || stream.stopped) {
      if (willContinue) setNotice("Routine action dispatched. Capture and share a fresh frame so Copilot can observe the result before continuing.");
      return;
    }
    stream.paused = false;
    setLiveVideoPaused(false);
    setLiveVideoActive(true);
    setNotice(willContinue
      ? "Routine action dispatched. Live screen sharing resumed; Copilot will observe the result before continuing."
      : "Action decision recorded. Live screen sharing resumed and will send a fresh frame.");
    void stream.tick();
  }, []);

  const stopSession = useCallback(() => {
    stopLiveVideo();
    void stopMicrophone();
    window.speechSynthesis?.cancel();
    assistantReplyRef.current = "";
    const socket = socketRef.current;
    socketRef.current = null;
    if (socket) {
      if (socket.readyState === WebSocket.OPEN) {
        try { socket.send(JSON.stringify({ type: "stop" })); } catch { /* socket may already be closing */ }
      }
      socket.close();
    }
    sessionModeRef.current = null;
    sessionPerceptionRef.current = null;
    setSessionState("idle");
    setPlannerBusy(false);
    setSpeechFinalizing(false);
    setMockActive(false);
    takenOverRef.current = false;
    setTakenOver(false);
    setPendingActions([]);
    setActiveAction(null);
    setLastActionFeedback(null);
  }, [stopLiveVideo, stopMicrophone]);

  useEffect(() => () => {
    window.speechSynthesis?.cancel();
    modelDownloadAbortRef.current?.abort();
    modelDownloadAbortRef.current = null;
    const liveVideo = liveVideoRef.current;
    liveVideoRef.current = null;
    if (liveVideo) {
      liveVideo.stopped = true;
      if (liveVideo.timeout) clearTimeout(liveVideo.timeout);
    }
    liveVideoActionIdsRef.current.clear();
    const socket = socketRef.current;
    socketRef.current = null;
    if (socket) socket.close();
    const graph = micRef.current;
    if (graph) {
      graph.processor.onaudioprocess = null;
      graph.stream.getTracks().forEach((track) => track.stop());
      void graph.context.close().catch(() => undefined);
    }
  }, []);

  const openBrowserTab = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await request<{ tab: BrowserTab }>({ type: "browser.open", url: "about:blank" });
      setBrowserTabId(result.tab.id);
      const status = await request<BrowserStatus>({ type: "browser.status" });
      syncBrowserStatus(status);
      setNotice("A new Virtual Browser tab is ready. Navigate it in the Browser view, then capture a frame here.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };

  const captureSelectedSurface = async (): Promise<{ preview: FramePreview; browserFrame?: BrowserFrame }> => {
    if (mode === "browser") {
      if (!selectedBrowserTab) throw new Error("Open a Virtual Browser tab before capturing a frame.");
      const frame = await request<BrowserFrame>({ type: "browser.screenshot", tabId: selectedBrowserTab.id });
      return {
        browserFrame: frame,
        preview: {
          mode,
          targetId: selectedBrowserTab.id,
          label: selectedBrowserTab.title || selectedBrowserTab.url || "Virtual Browser tab",
          dataUrl: frame.dataUrl,
          mimeType: "image/jpeg",
          width: frame.width,
          height: frame.height,
          capturedAt: frame.at,
        },
      };
    }
    const bridge = window.openCrewDesktop;
    if (!bridge) throw new Error("Native desktop capture is available only in the installed Electron app, not in a hosted/browser preview.");
    if (!nativeScreenId) throw new Error("No native display is available. Check the desktop capture permission.");
    const frame: NativeScreenFrame = await bridge.capture(nativeScreenId);
    return {
      preview: {
        mode,
        targetId: frame.id,
        label: frame.name,
        dataUrl: frame.dataUrl,
        mimeType: frame.dataUrl.startsWith("data:image/png") ? "image/png" : "image/jpeg",
        width: frame.width,
        height: frame.height,
        capturedAt: frame.capturedAt,
      },
    };
  };

  const captureFrame = async () => {
    if (liveVideoRef.current) {
      setError("Stop the live frame stream before taking a separate still.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const captured = await captureSelectedSurface();
      if (captured.browserFrame) syncBrowserFrame(captured.browserFrame);
      previewRef.current = captured.preview;
      setPreview(captured.preview);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };

  const shareFrame = () => {
    if (liveVideoRef.current) {
      setError("Stop the live frame stream before sharing a separate still.");
      return;
    }
    if (!preview || preview.mode !== mode) {
      setError("Capture a fresh frame from the selected surface before sharing it.");
      return;
    }
    if (mockActive) {
      setNotice("The offline mock never reads or shares screen pixels. Stop it and connect a cloud or local Copilot session before sharing a frame.");
      return;
    }
    if (sessionState !== "ready" || sessionModeRef.current !== mode) {
      setError("Connect a Copilot session in this surface mode before sharing a frame.");
      return;
    }
    const data = preview.dataUrl.split(",", 2)[1] ?? "";
    const sent = postToLive({
      type: "frame",
      targetId: preview.targetId,
      mimeType: preview.mimeType,
      data,
      width: preview.width,
      height: preview.height,
      capturedAt: preview.capturedAt,
    });
    if (!sent) {
      setError("Copilot is not connected.");
      return;
    }
    setNotice(`Shared one still frame from ${preview.label}.`);
  };

  const changeLiveFrameRate = (rate: LiveFrameRate) => {
    setLiveFrameRate(rate);
    const stream = liveVideoRef.current;
    if (!stream) return;
    stream.intervalMs = LIVE_VIDEO_FRAME_INTERVALS[rate];
    if (stream.timeout && !stream.paused) stream.schedule(stream.intervalMs);
  };

  const changeAutomationPace = (pace: CopilotAutomationPace) => {
    setAutomationPace(pace);
    if (sessionState === "ready" && !postToLive({ type: "set-automation-pace", pace })) {
      setError("The Copilot connection was lost before the automation pace could be updated.");
      return;
    }
    if (sessionState !== "ready") setNotice(`Automation pace set to ${pace}. It only changes delays between Assisted steps.`);
  };

  const startLiveVideo = () => {
    if (liveVideoRef.current) return;
    if (sessionState !== "ready" || sessionModeRef.current !== mode || mockActive) {
      setError("Connect a Copilot session in the selected surface mode before starting the live frame stream.");
      return;
    }
    if (mode === "browser" && !selectedBrowserTab) {
      setError("Open a Virtual Browser tab before starting live video.");
      return;
    }
    if (mode === "native" && (!window.openCrewDesktop || !nativeScreenId)) {
      setError("Native live video requires the Electron app and a selected display.");
      return;
    }

    setError(null);
    setNotice(`Live screen sharing is on: sampled JPEG frames are sent at ${liveFrameRate} fps (up to 2 fps). Stop it at any time.`);
    const stream: LiveVideoControl = {
      stopped: false,
      paused: false,
      intervalMs: LIVE_VIDEO_FRAME_INTERVALS[liveFrameRate],
      timeout: null,
      schedule: () => undefined,
      tick: async () => undefined,
    };
    stream.schedule = (delayMs) => {
      if (stream.timeout) clearTimeout(stream.timeout);
      stream.timeout = setTimeout(() => {
        stream.timeout = null;
        void stream.tick();
      }, delayMs);
    };
    const tick = async () => {
      if (stream.stopped || stream.paused || liveVideoRef.current !== stream) return;
      try {
        const socket = socketRef.current;
        if (!socket || socket.readyState !== WebSocket.OPEN) throw new Error("Copilot disconnected; live video stopped.");
        if (socket.bufferedAmount <= MAX_LIVE_VIDEO_BUFFERED_BYTES) {
          const captured = await captureSelectedSurface();
          if (stream.stopped || stream.paused || liveVideoRef.current !== stream || socketRef.current !== socket) return;
          if (socket.bufferedAmount > MAX_LIVE_VIDEO_BUFFERED_BYTES) {
            stream.schedule(stream.intervalMs);
            return;
          }
          const data = captured.preview.dataUrl.split(",", 2)[1] ?? "";
          const sent = postToLive({
            type: "frame",
            liveVideo: true,
            targetId: captured.preview.targetId,
            mimeType: captured.preview.mimeType,
            data,
            width: captured.preview.width,
            height: captured.preview.height,
            capturedAt: captured.preview.capturedAt,
          });
          if (!sent) throw new Error("Copilot disconnected; live video stopped.");
          previewRef.current = captured.preview;
          setPreview(captured.preview);
        }
        if (!stream.stopped && !stream.paused && liveVideoRef.current === stream) {
          stream.schedule(stream.intervalMs);
        }
      } catch (reason) {
        if (liveVideoRef.current === stream) {
          stopLiveVideo(false);
          setError(reason instanceof Error ? reason.message : String(reason));
        }
      }
    };
    stream.tick = tick;
    liveVideoRef.current = stream;
    liveVideoActionIdsRef.current.clear();
    setLiveVideoActive(true);
    setLiveVideoPaused(false);
    void stream.tick();
  };

  const cancelLocalVisionDownload = () => {
    modelDownloadAbortRef.current?.abort();
  };

  const downloadLocalVisionModel = async () => {
    if (perceptionMode !== "local-oss") {
      setError("Select Local OSS perception before downloading its vision model.");
      return;
    }
    if (!copilotStatus?.sessionToken) {
      setError("The same-origin Copilot session token is unavailable. Reload OpenCrew and try again.");
      return;
    }
    if (modelDownloadAbortRef.current) return;

    const controller = new AbortController();
    modelDownloadAbortRef.current = controller;
    setError(null);
    setNotice(null);
    setModelDownload({ state: "downloading", status: "Connecting to loopback Ollama…" });
    try {
      const response = await fetch("/api/copilot/local-model/pull", {
        method: "POST",
        headers: { authorization: `Bearer ${copilotStatus.sessionToken}` },
        signal: controller.signal,
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(body?.error || `Local model download failed (${response.status})`);
      }
      if (!response.body) throw new Error("The local model download did not return a progress stream.");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let completed = false;
      const readProgress = (line: string) => {
        if (!line.trim()) return;
        const event = JSON.parse(line) as Record<string, unknown>;
        if (event.status === "error" || typeof event.error === "string") {
          throw new Error(typeof event.error === "string" ? event.error : "Ollama could not download the model.");
        }
        const status = typeof event.status === "string" ? event.status : "Downloading model assets…";
        const total = Number(event.total);
        const downloaded = Number(event.completed);
        const percent = Number.isFinite(total) && total > 0 && Number.isFinite(downloaded)
          ? Math.max(0, Math.min(99, Math.floor(downloaded / total * 100)))
          : undefined;
        if (event.done === true || status === "success") {
          completed = true;
          setModelDownload({ state: "complete", status: "Model download complete", percent: 100 });
          return;
        }
        setModelDownload({ state: "downloading", status, percent });
      };
      try {
        for (;;) {
          const { done, value } = await reader.read();
          buffer += decoder.decode(value, { stream: !done });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? "";
          for (const line of lines) readProgress(line);
          if (done) break;
        }
        if (buffer.trim()) readProgress(buffer);
      } catch (reason) {
        await reader.cancel().catch(() => undefined);
        throw reason;
      } finally {
        reader.releaseLock();
      }
      if (!completed) throw new Error("The local model download ended without a success confirmation.");
      setNotice(`${copilotStatus.localVisionModel} is downloaded. Ollama will load it only when you share a screen frame.`);
    } catch (reason) {
      if (controller.signal.aborted) {
        setModelDownload({ state: "idle", status: "Download cancelled" });
        setNotice("Download stream cancelled. Ollama may keep partial layers; local perception was not started.");
      } else {
        const message = reason instanceof Error ? reason.message : String(reason);
        setModelDownload({ state: "error", status: message });
        setError(message);
      }
    } finally {
      if (modelDownloadAbortRef.current === controller) modelDownloadAbortRef.current = null;
    }
  };

  const startCopilotSession = () => {
    if (!selectedPlanner) {
      setError("Create or select an OpenCrew agent to use as the Copilot text planner.");
      return;
    }
    if (!perceptionConfigured) {
      setError(perceptionMissingMessage);
      return;
    }
    setError(null);
    setNotice(null);
    setMessages([]);
    setPendingActions([]);
    setLatestObservation(null);
    setActiveAction(null);
    setLastActionFeedback(null);
    takenOverRef.current = false;
    setTakenOver(false);
    setSpeechTranscript("");
    assistantReplyRef.current = "";
    window.speechSynthesis?.cancel();
    setPlannerBusy(false);
    setSpeechFinalizing(false);
    sessionModeRef.current = mode;
    sessionPerceptionRef.current = perceptionMode;
    setSessionState("connecting");
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(`${protocol}//${window.location.host}/api/copilot/live`);
    let handshakeComplete = false;
    socketRef.current = socket;
    socket.onopen = () => socket.send(JSON.stringify({
      type: "start",
      mode,
      perception: perceptionMode,
      plannerAgentId: selectedPlanner.id,
      actionPolicy,
      automationPace,
      token: copilotStatus?.sessionToken,
    }));
    socket.onmessage = (event) => {
      let message: Record<string, unknown>;
      try { message = JSON.parse(String(event.data)) as Record<string, unknown>; }
      catch { setError("The Copilot server returned an unreadable message."); return; }
      switch (message.type) {
        case "ready": {
          handshakeComplete = true;
          setSessionState("ready");
          const perceptionName = perceptionMode === "cloud-gemini"
            ? `Gemini Live perception · ${String(message.model ?? copilotStatus?.geminiLiveModel ?? "")}`
            : perceptionMode === "cloud-roboflow"
              ? `Roboflow Qwen3-VL perception · ${String(message.visionModel ?? copilotStatus?.roboflowVisionModel ?? "qwen3vl-2b-instruct")}`
              : `Local OSS perception · ${String(message.visionModel ?? copilotStatus?.localVisionModel ?? "Qwen3-VL")}`;
          const actionMode = message.actionPolicy === "assisted" ? "safe Assisted actions" : "manual action approval";
          addMessage("system", `${perceptionName} · text planner ${selectedPlanner.name} (${selectedPlanner.provider}/${selectedPlanner.model}) · ${mode === "browser" ? "Virtual Browser" : "Native Desktop"} · ${actionMode} · ${String(message.automationPace ?? automationPace)} automation pace.`);
          if (perceptionMode === "local-oss") {
            setNotice("Local OSS session ready. No model was downloaded; local models are requested only when you share a frame or enable the microphone.");
          } else if (perceptionMode === "cloud-roboflow") {
            setNotice("Roboflow Qwen3-VL is ready. Share a still, then send a text or local sherpa-onnx speech prompt to analyze that image; microphone audio stays on the local recognizer.");
          }
          break;
        }
        case "planning":
          assistantReplyRef.current = "";
          setPlannerBusy(true);
          break;
        case "turn-interrupting":
          setNotice("Interrupting the current turn and switching to your new instruction…");
          break;
        case "turn-interrupted":
          setPlannerBusy(false);
          assistantReplyRef.current = "";
          setMessages((previous) => previous.map((line, index) => index === previous.length - 1 ? { ...line, streaming: false } : line));
          setNotice(takenOverRef.current
            ? "Planner turn stopped. Manual control is active; no queued automatic continuation will run."
            : message.redirected === true
              ? "Previous turn stopped. Continuing with your latest instruction."
              : "Current turn stopped. You can redirect Copilot with a new instruction.");
          break;
        case "automation-pace":
          if (message.pace === "careful" || message.pace === "balanced" || message.pace === "fast") {
            setAutomationPace(message.pace);
            setNotice(`Automation pace set to ${message.pace}; assisted continuation still waits for a fresh screen observation.`);
          }
          break;
        case "control-state":
          takenOverRef.current = message.takenOver === true;
          setTakenOver(takenOverRef.current);
          if (message.takenOver === true) {
            setNotice("Manual control is active. Automatic actions and continuation are paused; any input already dispatched may finish.");
          } else {
            setNotice(message.actionPolicy === "assisted"
              ? "Copilot assistance resumed. Future actions follow the Assisted safety policy."
              : "Copilot resumed in Manual mode; each proposed action still needs your approval.");
          }
          break;
        case "auto-action-limit":
          setNotice(`Assisted mode stopped after ${Number(message.maxActions) || 8} automatic steps. Review the screen and send the next instruction to continue.`);
          break;
        case "speech-transcript":
          if (typeof message.text === "string") {
            setSpeechTranscript(message.text);
            if (message.final === true) {
              window.speechSynthesis?.cancel();
              addMessage("user", message.text);
            }
          }
          break;
        case "speech-finalizing":
          setSpeechFinalizing(true);
          setNotice("Finishing the local speech transcript. You can enable the microphone again when this is complete.");
          break;
        case "speech-ready":
          setSpeechFinalizing(false);
          break;
        case "perception":
          if (typeof message.text === "string" && typeof message.capturedAt === "string") {
            const liveVideo = message.liveVideo === true;
            setLatestObservation({ text: message.text, capturedAt: message.capturedAt, liveVideo });
            if (perceptionMode === "cloud-roboflow") {
              setNotice("Roboflow Qwen3-VL returned its visual response; your selected text planner is using it now.");
            } else if (!liveVideo) {
              setNotice("Screen description is ready. Ask your selected text planner about this frame.");
            }
          }
          break;
        case "text":
          if (typeof message.text === "string") {
            assistantReplyRef.current += message.text;
            setMessages((previous) => {
              const last = previous.at(-1);
              if (last?.role === "assistant" && last.streaming) {
                return [...previous.slice(0, -1), { ...last, text: last.text + message.text }];
              }
              const next: ChatLine = { id: `${Date.now()}-${Math.random()}`, role: "assistant", text: message.text as string, streaming: true };
              return [...previous, next].slice(-80);
            });
          }
          break;
        case "turn-complete": {
          setPlannerBusy(false);
          setMessages((previous) => previous.map((line, index) => index === previous.length - 1 ? { ...line, streaming: false } : line));
          const reply = assistantReplyRef.current.trim();
          assistantReplyRef.current = "";
          if (voiceRepliesRef.current && reply && typeof SpeechSynthesisUtterance !== "undefined") {
            window.speechSynthesis?.cancel();
            const utterance = new SpeechSynthesisUtterance(reply);
            utterance.lang = navigator.language || "en";
            window.speechSynthesis?.speak(utterance);
          }
          break;
        }
        case "action-proposal":
          if (message.proposal && typeof message.proposal === "object") {
            const proposal = message.proposal as CopilotActionProposal;
            pauseLiveVideoForAction(proposal.callId, proposal.requiresApproval !== false);
            setActiveAction(proposal);
            setLastActionFeedback({
              proposal,
              status: "proposed",
              detail: proposal.requiresApproval === false ? "Routine action passed the server policy check and is being dispatched." : proposal.approvalReason || "Waiting for user approval.",
              updatedAt: Date.now(),
            });
            if (proposal.requiresApproval === false && actionPolicy === "assisted" && !takenOverRef.current) {
              setNotice(`Auto-running routine ${describeAction(proposal.action)}. The next step will wait for a fresh screen observation.`);
              void approveAction(proposal);
            } else {
              setPendingActions((previous) => [...previous, proposal]);
            }
          }
          break;
        case "action-resolved":
          if ((message.status === "dispatched" || message.approved === true) && message.autoContinue === true) {
            setNotice("Routine action dispatched; its effect is unverified. Copilot is waiting for a fresh screen observation before continuing.");
          } else if (message.status === "failed") {
            setNotice("Action dispatch failed; whether any part took effect is unknown. Capture a fresh screen before continuing.");
          }
          break;
        case "action-rejected":
          setError(typeof message.message === "string" ? message.message : "The planner's action was rejected because it was not safe to approve.");
          break;
        case "action-expired": {
          const callId = typeof message.callId === "string" ? message.callId : "";
          setPendingActions((previous) => previous.filter((proposal) => proposal.callId !== callId));
          setActiveAction((current) => current?.callId === callId ? null : current);
          setLastActionFeedback((current) => current?.proposal.callId === callId ? {
            ...current,
            status: "expired",
            detail: "This proposal expired without approval; no action was dispatched.",
            updatedAt: Date.now(),
          } : current);
          if (callId) {
            addMessage("system", "An action proposal expired without approval; no action was dispatched.");
            finishLiveVideoAction(callId);
          }
          break;
        }
        case "frame-shared":
          setNotice(perceptionMode === "cloud-roboflow"
            ? `Shared frame from ${String(message.mode) === "native" ? "Native Desktop" : "Virtual Browser"} is ready. Roboflow will receive it with your next text prompt.`
            : `${perceptionMode === "cloud-gemini" ? "Gemini Live" : "Local perception"} received a still frame from ${String(message.mode) === "native" ? "Native Desktop" : "Virtual Browser"}.`);
          break;
        case "vision-processing":
          setPlannerBusy(true);
          setNotice(`Sending the shared image and your prompt to Roboflow Qwen3-VL (${String(message.model ?? "qwen3vl-2b-instruct")})…`);
          break;
        case "vision-complete":
          setPlannerBusy(false);
          break;
        case "frame-stale":
          setNotice("The shared frame is older than two minutes and was not sent to Roboflow. Share a fresh still before asking about the screen.");
          break;
        case "frame-skipped":
          setNotice(message.reason === "local-vision-busy"
            ? "A local vision frame was skipped while Qwen3-VL is still processing the previous frame."
            : message.reason === "vision-busy"
              ? "A Roboflow live frame was skipped while Qwen3-VL is analyzing the previous image and prompt."
              : "A live frame was skipped to keep the stream within its sampling limit.");
          break;
        case "error":
          setPlannerBusy(false);
          setError(typeof message.message === "string" ? message.message : "The Copilot server returned an error.");
          if (!handshakeComplete) {
            setSessionState("idle");
            sessionModeRef.current = null;
            sessionPerceptionRef.current = null;
            if (socketRef.current === socket) socketRef.current = null;
            socket.close();
          }
          break;
        case "closed":
          takenOverRef.current = false;
          setTakenOver(false);
          setSessionState("idle");
          setPlannerBusy(false);
          setSpeechFinalizing(false);
          sessionModeRef.current = null;
          sessionPerceptionRef.current = null;
          stopLiveVideo(false);
          void stopMicrophone();
          break;
        default:
          break;
      }
    };
    socket.onerror = () => setError("Could not reach the Copilot WebSocket. Check the local server and network connection.");
    socket.onclose = () => {
      if (socketRef.current === socket) {
        socketRef.current = null;
        takenOverRef.current = false;
        setTakenOver(false);
        setSessionState("idle");
        setPlannerBusy(false);
        setSpeechFinalizing(false);
        sessionModeRef.current = null;
        sessionPerceptionRef.current = null;
        stopLiveVideo(false);
        void stopMicrophone();
      }
    };
  };

  const startOfflineMock = () => {
    stopSession();
    setMessages([{ id: `${Date.now()}-mock`, role: "system", text: `Offline demo started for ${mode === "browser" ? "Virtual Browser" : "Native Desktop"}. This mock does not capture screens, use a microphone, contact a model, or execute actions.` }]);
    setError(null);
    setNotice("Offline mock is text-only. It exercises the conversation UI without sending data anywhere.");
    setMockActive(true);
  };

  const startMicrophone = async () => {
    if (sessionState !== "ready" || mockActive || speechFinalizing) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Microphone capture requires a secure browser context and a supported audio device.");
      return;
    }
    try {
      setError(null);
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      const context = new AudioContext({ sampleRate: 16_000 });
      await context.resume();
      const source = context.createMediaStreamSource(stream);
      const processor = context.createScriptProcessor(4_096, 1, 1);
      const mute = context.createGain();
      mute.gain.value = 0;
      const socket = socketRef.current;
      processor.onaudioprocess = (event) => {
        if (!socket || socket.readyState !== WebSocket.OPEN || socket.bufferedAmount > 256_000) return;
        const pcm = encodePcm16(event.inputBuffer.getChannelData(0), context.sampleRate);
        socket.send(JSON.stringify({ type: "audio", data: pcm }));
      };
      source.connect(processor);
      processor.connect(mute);
      mute.connect(context.destination);
      micRef.current = { stream, context, source, processor, mute };
      setMicrophoneActive(true);
      setNotice(sessionPerceptionRef.current === "cloud-gemini"
        ? "Microphone audio is streaming to Gemini Live for transcription. Screen frames remain a separate opt-in stream."
        : "Microphone audio is streaming to the local sherpa-onnx recognizer. Screen frames remain a separate opt-in stream.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const sendPrompt = (event: React.FormEvent) => {
    event.preventDefault();
    const text = prompt.trim();
    if (!text) return;
    const userLine: ChatLine = { id: `${Date.now()}-user`, role: "user", text };
    setMessages((previous) => [...previous, userLine].slice(-80));
    setPrompt("");
    setError(null);
    window.speechSynthesis?.cancel();
    if (mockActive) {
      setTimeout(() => addMessage("assistant", localCopilotMockReply(text, mode)), 120);
      return;
    }
    if (sessionState !== "ready" || !postToLive({ type: "text", text })) {
      setError("Connect a Copilot session before sending a prompt.");
    } else if (plannerBusy) {
      setNotice("Interrupting the current turn and redirecting with your new instruction…");
    }
  };

  const performBrowserAction = async (proposal: CopilotActionProposal) => {
    const action: ComputerAction = proposal.action;
    const target = browserTabs.find((tab) => tab.id === proposal.targetId);
    if (!target) throw new Error("That Virtual Browser tab was closed. Capture a fresh frame before trying again.");
    if (action.type === "click" || action.type === "doubleClick") {
      await request({ type: "browser.clickAt", tabId: proposal.targetId, x: action.x, y: action.y });
      if (action.type === "doubleClick") {
        await new Promise((resolve) => setTimeout(resolve, 90));
        await request({ type: "browser.clickAt", tabId: proposal.targetId, x: action.x, y: action.y });
      }
      return;
    }
    if (action.type === "scroll") {
      await request({ type: "browser.wheel", tabId: proposal.targetId, x: action.x, y: action.y, deltaX: 0, deltaY: action.deltaY });
      return;
    }
    if (action.type === "typeText") {
      await request({ type: "browser.key", tabId: proposal.targetId, key: "", text: action.text });
      return;
    }
    if (action.key.includes("+")) throw new Error("Key chords are supported in Native Desktop mode only; this browser input API sends one key at a time.");
    await request({ type: "browser.key", tabId: proposal.targetId, key: action.key, text: action.key.length === 1 ? action.key : undefined });
  };

  const approveAction = async (proposal: CopilotActionProposal) => {
    if (proposal.mode !== mode || proposal.mode !== sessionModeRef.current) {
      declineAction(proposal, "refused", "The proposal belongs to a different Copilot mode or session; no action was dispatched.");
      setError("This proposal belongs to a different Copilot mode and was refused.");
      return;
    }
    const currentPreview = previewRef.current;
    const frameAge = Date.now() - Date.parse(proposal.frameCapturedAt);
    if (!currentPreview || currentPreview.mode !== proposal.mode || currentPreview.targetId !== proposal.targetId ||
        currentPreview.capturedAt !== proposal.frameCapturedAt || !Number.isFinite(frameAge) || frameAge < -30_000 || frameAge > 120_000) {
      declineAction(proposal, "refused", "The proposal's shared frame is stale or no longer selected; no action was dispatched.");
      setError("The proposal's shared frame is stale or no longer selected. It was refused; capture and share a fresh frame.");
      return;
    }
    setBusy(true);
    setError(null);
    const automatic = proposal.requiresApproval === false && actionPolicy === "assisted" && !takenOverRef.current;
    try {
      if (proposal.mode === "browser") {
        await performBrowserAction(proposal);
      } else {
        const bridge = window.openCrewDesktop;
        if (!bridge) throw new Error("Native desktop control is available only in the installed Electron app.");
        await bridge.performAction(proposal.action, proposal.targetId, {
          width: proposal.frameWidth,
          height: proposal.frameHeight,
        });
      }
      sendActionResult({
        callId: proposal.callId,
        status: "dispatched",
        detail: "Action dispatched; the resulting screen state has not been verified.",
      });
      addMessage("system", automatic
        ? `Automatically dispatched routine ${describeAction(proposal.action)}. The resulting screen state has not been verified.`
        : `Approved and dispatched ${describeAction(proposal.action)}. No result verification was performed.`);
      setLastActionFeedback({
        proposal,
        status: "dispatched",
        detail: automatic
          ? "Routine action dispatched; Copilot will wait for a fresh observation before continuing."
          : "Action dispatched; the resulting screen state has not been semantically verified.",
        updatedAt: Date.now(),
      });
      setPendingActions((previous) => previous.filter((item) => item.callId !== proposal.callId));
    } catch (reason) {
      const detail = reason instanceof Error ? reason.message : String(reason);
      sendActionResult({ callId: proposal.callId, status: "failed", detail });
      setError(detail);
      setLastActionFeedback({ proposal, status: "failed", detail: `Dispatch failed: ${detail}`, updatedAt: Date.now() });
      setPendingActions((previous) => previous.filter((item) => item.callId !== proposal.callId));
    } finally {
      setBusy(false);
      setActiveAction(null);
      finishLiveVideoAction(proposal.callId);
    }
  };

  const declineAction = (
    proposal: CopilotActionProposal,
    status: Extract<CopilotActionResultStatus, "declined" | "refused"> = "declined",
    detail = status === "declined" ? "Declined by the user." : "OpenCrew refused the action; no action was dispatched.",
  ) => {
    sendActionResult({ callId: proposal.callId, status, detail });
    setPendingActions((previous) => previous.filter((item) => item.callId !== proposal.callId));
    setActiveAction((current) => current?.callId === proposal.callId ? null : current);
    setLastActionFeedback({
      proposal,
      status,
      detail: status === "declined" ? "Declined by the user; no action was dispatched." : detail,
      updatedAt: Date.now(),
    });
    finishLiveVideoAction(proposal.callId);
  };

  const takeOverControl = () => {
    if (sessionState !== "ready" || mockActive) return;
    if (takenOver) {
      if (!postToLive({ type: "resume-control", actionPolicy })) {
        setError("The Copilot connection was lost before control could resume; the session was stopped safely.");
        stopSession();
        return;
      }
      takenOverRef.current = false;
      setTakenOver(false);
      setNotice(actionPolicy === "assisted"
        ? "Resuming Copilot assistance with the Assisted safety policy."
        : "Resuming Copilot in Manual mode; every proposed action will need approval.");
      return;
    }
    takenOverRef.current = true;
    for (const proposal of pendingActions) declineAction(proposal);
    if (!postToLive({ type: "takeover" })) {
      takenOverRef.current = false;
      setError("The Copilot connection was lost before control could be taken; the session was stopped safely.");
      stopSession();
      return;
    }
    setTakenOver(true);
    setNotice("You have control. Copilot planning and automatic continuation are paused; an input already dispatched may finish.");
  };

  const createBrowserTab = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await request<{ tab: BrowserTab }>({ type: "browser.open", url: "about:blank" });
      setBrowserTabId(result.tab.id);
      const status = await request<BrowserStatus>({ type: "browser.status" });
      syncBrowserStatus(status);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cx("h-full overflow-y-auto", compact && "bg-ink-950/95")}>
      <div className={cx("max-w-6xl mx-auto px-6 py-7 space-y-5", compact && "max-w-none px-3 py-3 space-y-3")}>
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="h-11 w-11 rounded-2xl bevel-tile flex items-center justify-center text-violet-300"><Sparkles size={21} /></div>
            <div>
              <h1 className={cx("font-semibold tracking-tight", compact ? "text-base" : "text-xl")}>Live Copilot</h1>
              {!compact && <p className="mt-1 text-sm text-ink-400">Provider-neutral real-time perception, voice/text planning, and desktop control.</p>}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {window.openCrewDesktop?.toggleCopilotOverlay && (
              <Button variant="secondary" title="Toggle the always-on-top panel with Ctrl/Command+Shift+Space" onClick={() => window.openCrewDesktop?.toggleCopilotOverlay()}>
                <Monitor size={14} /> {compact ? "Hide panel" : "Floating Copilot"}
              </Button>
            )}
            {sessionBusy ? (
              <>
                {sessionState === "ready" && !mockActive && (
                  <Button variant={takenOver ? "secondary" : "danger"} title="Stops planning and automatic continuation. An input already dispatched may finish." onClick={takeOverControl}>
                    <Hand size={14} /> {takenOver ? actionPolicy === "assisted" ? "Resume assistance" : "Resume Copilot" : "Take control"}
                  </Button>
                )}
                <Button variant="danger" onClick={stopSession}><CircleStop size={14} /> Stop session</Button>
              </>
            ) : (
              <>
                {!compact && <Button variant="secondary" onClick={startOfflineMock}><Sparkles size={14} /> Try offline mock</Button>}
                <Button variant="primary" disabled={!selectedPlanner || modelDownload.state === "downloading" || !perceptionConfigured} onClick={startCopilotSession}>
                  {perceptionMode === "local-oss" ? <Sparkles size={14} /> : <Globe2 size={14} />}
                  Start {perceptionMode === "local-oss" ? "local OSS" : perceptionMode === "cloud-roboflow" ? "Roboflow cloud" : "Gemini cloud"} Copilot
                </Button>
              </>
            )}
          </div>
        </header>

        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-ink-400">Choose one surface</div>
              <div className="mt-1 text-xs text-ink-500">Switching is disabled during a session so browser actions cannot be mistaken for desktop actions.</div>
            </div>
            <div className="flex items-center gap-1 rounded-xl border border-ink-800 bg-ink-950/50 p-1">
              <button disabled={sessionBusy} onClick={() => setMode("browser")} className={cx("inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-medium transition-colors disabled:opacity-50", mode === "browser" ? "bg-ink-800 text-ink-100" : "text-ink-400 hover:text-ink-100")}>
                <Globe2 size={14} /> Virtual Browser
              </button>
              <button disabled={sessionBusy} onClick={() => setMode("native")} className={cx("inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-medium transition-colors disabled:opacity-50", mode === "native" ? "bg-ink-800 text-ink-100" : "text-ink-400 hover:text-ink-100")}>
                <Monitor size={14} /> Native Desktop
              </button>
            </div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-ink-400">Perception and planner</div>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="block min-w-0 text-[11px] font-medium text-ink-400">
              Perception mode
              <Select value={perceptionMode} onChange={(event) => {
                const next = event.target.value as CopilotPerceptionMode;
                if (next !== "local-oss") cancelLocalVisionDownload();
                setPerceptionMode(next);
              }} className="mt-1 block w-full min-w-0 max-w-full" disabled={sessionBusy}>
                <option value="cloud-gemini">Cloud · Gemini Live</option>
                <option value="cloud-roboflow">Cloud · Roboflow Qwen3-VL</option>
                <option value="local-oss">Local OSS · Qwen3-VL + sherpa-onnx</option>
              </Select>
            </label>
            <label className="block min-w-0 text-[11px] font-medium text-ink-400">
              Text planner · standalone agent
              <Select value={plannerAgentId} onChange={(event) => setPlannerAgentId(event.target.value)} className="mt-1 block w-full min-w-0 max-w-full" disabled={sessionBusy || plannerAgents.length === 0}>
                {plannerAgents.length === 0 ? <option value="">No standalone agents available</option> : plannerAgents.map((agent) => (
                  <option key={agent.id} value={agent.id}>{agent.name} · {agent.provider}/{agent.model}</option>
                ))}
              </Select>
              {plannerAgents.length === 0 && (
                <span className="mt-1 block text-[10px] leading-relaxed text-ink-500">Create a standalone agent to enable planner selection; team-only agents stay within their workflows.</span>
              )}
            </label>
            <label className="block min-w-0 text-[11px] font-medium text-ink-400">
              Action execution
              <Select value={actionPolicy} onChange={(event) => setActionPolicy(event.target.value as CopilotActionPolicy)} className="mt-1 block w-full min-w-0 max-w-full" disabled={sessionBusy}>
                <option value="assisted">Assisted · auto-run routine</option>
                <option value="manual">Manual · approve each action</option>
              </Select>
            </label>
            <label className="block min-w-0 text-[11px] font-medium text-ink-400">
              Assisted run pace
              <Select value={automationPace} onChange={(event) => changeAutomationPace(event.target.value as CopilotAutomationPace)} className="mt-1 block w-full min-w-0 max-w-full" disabled={sessionState === "connecting" || mockActive}>
                <option value="careful">Careful · 1.5s hold</option>
                <option value="balanced">Balanced · 0.5s hold</option>
                <option value="fast">Fast · next fresh frame</option>
              </Select>
            </label>
          </div>
          {sessionBusy && <p className="mt-2 text-[10px] text-ink-500">Stop the session to change perception, planner, or action policy. Automation pace and live sample rate can be adjusted while connected.</p>}
          {!compact && <div className="mt-3 rounded-lg border border-ink-800/70 bg-ink-950/40 p-3 text-[11px] leading-relaxed text-ink-400">
            {perceptionMode === "cloud-gemini" ? (
              <>
                Gemini Live handles screen description and speech transcription only; your selected OpenCrew agent does the text planning. Captions, transcripts, and prompts are sent to that planner, which may itself be a cloud model. Gemini Live requires an API key; OAuth-only Gemini CLI login is not a Live API credential.
              </>
            ) : perceptionMode === "cloud-roboflow" ? (
              <>
                <p>
                  Screen understanding uses {copilotStatus?.roboflowVisionModel ?? "qwen3vl-2b-instruct"} on Roboflow Serverless Cloud. Set <code className="font-mono">ROBOFLOW_API_KEY</code> in the server environment and restart the server; the key is never sent to browser code. Share a still or start live video, then send a text prompt: the server sends the latest shared image and your prompt to Roboflow, and passes its response through the existing screen-description and selected-planner flow. The latest shared image is held in session memory until replaced or the session closes.
                </p>
                <p className="mt-2">
                  Microphone audio is not sent to Roboflow. If enabled, it goes only to the optional local sherpa-onnx recognizer at {copilotStatus?.localSpeechConfigured ? "your configured local WebSocket URL" : "ws://127.0.0.1:6006 by default"}. Its final text transcript can be sent to Roboflow with the latest shared image as the vision prompt, and it is also sent to the selected OpenCrew planner. Install/run sherpa-onnx and its model files separately.
                </p>
              </>
            ) : (
              <>
                <p>
                  Screen descriptions use {copilotStatus?.localVisionModel ?? "qwen3-vl:2b"} through loopback Ollama. The default Qwen3-VL 2B checkpoint is the lightweight choice and uses less memory than larger variants; CPU-only inference works but can be slower. Click Download to fetch it into Ollama. Nothing downloads automatically, and Ollama loads the vision model only after you share a frame; it is allowed to unload after 60 seconds without frames.
                </p>
                <p className="mt-2">
                  Optional local speech recognition connects to sherpa-onnx at {copilotStatus?.localSpeechConfigured ? "your configured local WebSocket URL" : "ws://127.0.0.1:6006 by default"} only when you enable the microphone. Install/run that ASR service and its model files separately. Raw images/audio stay on local services, but text descriptions, transcripts, and prompts go to the chosen planner (use a local Ollama/LM Studio agent to keep planning local too).
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {modelDownload.state === "downloading" ? (
                    <Button size="sm" variant="danger" onClick={cancelLocalVisionDownload}><X size={12} /> Cancel download</Button>
                  ) : (
                    <Button size="sm" variant="secondary" disabled={sessionBusy || !copilotStatus?.sessionToken} onClick={() => void downloadLocalVisionModel()}>
                      {modelDownload.state === "complete" ? <Check size={12} /> : <Download size={12} />}
                      {modelDownload.state === "complete" ? "Download again" : `Download ${copilotStatus?.localVisionModel ?? "qwen3-vl:2b"}`}
                    </Button>
                  )}
                  {modelDownload.status && <span className="text-[10px] text-ink-400">{modelDownload.status}{modelDownload.percent !== undefined ? ` · ${modelDownload.percent}%` : ""}</span>}
                </div>
                {modelDownload.state === "downloading" && modelDownload.percent !== undefined && (
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-800" role="progressbar" aria-label="Local vision model download progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={modelDownload.percent}>
                    <div className="h-full bg-violet-400 transition-[width]" style={{ width: `${modelDownload.percent}%` }} />
                  </div>
                )}
              </>
            )}
          </div>}
          <div className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-[11px] leading-relaxed text-ink-400">
            {takenOver
              ? "Manual control is active: Copilot stopped its in-flight planner turn, cancelled queued continuation, and requires approval for any new action. An input already dispatched may finish; use the session stop button for a full disconnect."
              : actionPolicy === "assisted"
                ? `Assisted mode auto-runs scrolling and exact-label routine navigation only. Typing, key presses, ambiguous clicks, and actions involving sending, saving, deleting, purchasing, sharing, permissions, or private data still require approval. The ${automationPace} pace adds ${automationPace === "careful" ? "1.5" : automationPace === "balanced" ? "0.5" : "0"} seconds between a routine dispatch and continuation; every continuation still waits for a fresh screen observation. Automatic task continuation stops after eight routine steps; you can interrupt, take control, or redirect it at any time.`
                : "Manual mode waits for your approval before every click, scroll, keystroke, or text entry. You can take control to pause planning, or redirect an in-flight turn by sending a new instruction."}
          </div>
        </Card>

        <div className={cx("grid grid-cols-1 gap-3", !compact && "xl:grid-cols-[minmax(0,1.05fr)_minmax(360px,0.95fr)]")}>
          <Card className={cx("p-3 flex flex-col", compact ? "min-h-[320px]" : "min-h-[560px]")}>
            <div className="flex items-center justify-between gap-3 border-b border-ink-800/70 pb-3">
              <div className="flex items-center gap-2">
                {mode === "browser" ? <Globe2 size={15} className="text-sky-300" /> : <Monitor size={15} className="text-violet-300" />}
                <div>
                  <div className="text-sm font-semibold">{mode === "browser" ? "Virtual Browser" : "Native Desktop"}</div>
                  <div className="text-[11px] text-ink-500">{mode === "browser" ? "Browser tabs only · no host desktop access" : "Host screen capture and OS input · Electron desktop only"}</div>
                </div>
              </div>
              {mode === "browser" ? (
                <Badge tone={browserStatus?.connected ? "green" : "neutral"}>{browserStatus?.runtime ?? "browser"}</Badge>
              ) : (
                <Badge tone={nativeAvailable && nativeStatus?.inputAvailable ? "green" : "yellow"}>{nativeStatus?.inputBackend ?? (nativeAvailable ? "checking desktop" : "Electron app required")}</Badge>
              )}
            </div>

            {mode === "browser" ? (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Select value={selectedBrowserTab?.id ?? ""} onChange={(event) => setBrowserTabId(event.target.value)} className="min-w-[180px] max-w-full flex-1" disabled={browserTabs.length === 0 || sessionBusy}>
                  {browserTabs.length === 0 ? <option value="">No Virtual Browser tabs</option> : browserTabs.map((tab) => <option key={tab.id} value={tab.id}>{tab.title || tab.url || "New tab"}</option>)}
                </Select>
                <Button size="sm" variant="secondary" disabled={busy} onClick={createBrowserTab}><Globe2 size={13} /> New tab</Button>
                <Button size="sm" variant="ghost" onClick={() => setView({ kind: "browser" })}>Open Browser view <ExternalLink size={12} /></Button>
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Select value={nativeScreenId} onChange={(event) => setNativeScreenId(event.target.value)} className="min-w-[180px] max-w-full flex-1" disabled={!nativeScreens.length || sessionBusy}>
                  {nativeScreens.length === 0 ? <option value="">No native displays detected</option> : nativeScreens.map((screen) => <option key={screen.id} value={screen.id}>{screen.name}</option>)}
                </Select>
                {nativeStatus && <Badge tone={nativeStatus.capture === "available" ? "green" : "yellow"}>Capture: {nativeStatus.capture}</Badge>}
              </div>
            )}

            <div className={cx("mt-3 flex flex-1 items-center justify-center overflow-hidden rounded-xl border border-ink-800 bg-ink-950/80", compact ? "min-h-[180px]" : "min-h-[300px]")}>
              {preview && preview.mode === mode ? (
                <div className={cx("relative flex w-full items-center justify-center", compact ? "max-h-[280px]" : "max-h-[480px]")}>
                  <img src={preview.dataUrl} alt={`${preview.label} ${liveVideoActive ? "live frame" : "still frame"}`} className={cx("w-full object-contain", compact ? "max-h-[280px]" : "max-h-[480px]")} />
                  {(() => {
                    const feedback = lastActionFeedback;
                    const proposal = activeAction ?? feedback?.proposal ?? null;
                    if (!proposal || proposal.mode !== mode || proposal.targetId !== preview.targetId) return null;
                    const exactFrame = proposal.frameCapturedAt === preview.capturedAt;
                    const recentResult = feedback?.proposal.callId === proposal.callId && feedback.status !== "proposed" &&
                      Date.now() - feedback.updatedAt <= 15_000 && proposal.frameWidth > 0 && proposal.frameHeight > 0;
                    if (!exactFrame && !recentResult) return null;
                    const cursorAction = "x" in proposal.action ? proposal.action : null;
                    const hasCursorPoint = cursorAction !== null;
                    const x = cursorAction ? cursorAction.x * preview.width / proposal.frameWidth : preview.width / 2;
                    const y = cursorAction ? cursorAction.y * preview.height / proposal.frameHeight : preview.height / 2;
                    const label = activeAction
                      ? proposal.requiresApproval === false ? "Auto action" : "Review action"
                      : feedback?.status === "dispatched" ? "Dispatched · unverified"
                        : feedback?.status === "declined" ? "Declined"
                          : feedback?.status === "refused" ? "Refused"
                            : feedback?.status === "failed" ? "Dispatch failed"
                              : "Approval expired";
                    const labelWidth = Math.min(190, Math.max(112, label.length * 8 + 22));
                    const labelX = Math.max(0, Math.min(preview.width - labelWidth, x - labelWidth / 2));
                    const labelY = Math.max(24, y - 54);
                    return (
                      <svg viewBox={`0 0 ${preview.width} ${preview.height}`} preserveAspectRatio="xMidYMid meet" className="pointer-events-none absolute inset-0 h-full w-full" role="img" aria-label={`${label} cursor annotation`}>
                        {hasCursorPoint && <>
                          <circle cx={x} cy={y} r={38} fill="rgba(124,58,237,0.12)" stroke="#c4b5fd" strokeWidth={4} className={activeAction ? "animate-pulse" : undefined} />
                          <circle cx={x} cy={y} r={10} fill="#a78bfa" stroke="#fff" strokeWidth={3} />
                          <path d={`M ${x} ${y} l -9 -29 l 25 21 l -12 1 l 7 11 l -6 4 l -7 -11 z`} fill="#fff" stroke="#6d28d9" strokeWidth={3} strokeLinejoin="round" />
                        </>}
                        <rect x={labelX} y={labelY} width={labelWidth} height={26} rx={8} fill="#18181b" stroke={feedback?.status === "failed" ? "#fca5a5" : "#c4b5fd"} strokeWidth={2} />
                        <text x={labelX + labelWidth / 2} y={labelY + 17} textAnchor="middle" fill="#fff" fontSize={14} fontWeight={700}>{label}</text>
                      </svg>
                    );
                  })()}
                </div>
              ) : mode === "browser" && !selectedBrowserTab ? (
                <div className="max-w-sm px-5 text-center">
                  <Globe2 size={24} className="mx-auto text-sky-300" />
                  <div className="mt-3 text-sm font-medium">No Virtual Browser tab yet</div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-500">Create a tab, open a page in the Browser view, then capture a still frame here. This mode does not see the host desktop.</p>
                  <Button size="sm" variant="secondary" className="mt-4" disabled={busy} onClick={openBrowserTab}><Globe2 size={13} /> Create Virtual Browser tab</Button>
                </div>
              ) : mode === "native" && !nativeAvailable ? (
                <div className="max-w-sm px-5 text-center">
                  <Monitor size={24} className="mx-auto text-violet-300" />
                  <div className="mt-3 text-sm font-medium">Electron desktop app required</div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-500">A hosted browser preview cannot capture or control your local desktop. OpenCrew's Electron app exposes a narrow, permission-gated desktop bridge.</p>
                </div>
              ) : mode === "native" && nativeScreens.length === 0 ? (
                <div className="max-w-sm px-5 text-center">
                  <Monitor size={24} className="mx-auto text-violet-300" />
                  <div className="mt-3 text-sm font-medium">No screen source available</div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-500">Check Screen Recording permission and the active display session. Capture stays off until you request a frame.</p>
                  {nativeStatus?.detail && <p className="mt-2 text-[11px] text-amber-300">{nativeStatus.detail}</p>}
                </div>
              ) : (
                <div className="px-5 text-center text-xs text-ink-500">Capture and share a still manually, or start the opt-in live frame stream after Copilot connects.</div>
              )}
            </div>

            {lastActionFeedback && (
              <div className={cx("mt-3 rounded-lg border p-3", lastActionFeedback.status === "failed" ? "border-red-500/20 bg-red-500/5" : "border-violet-500/20 bg-violet-500/5")}>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wide text-violet-200">
                  <span>Cursor annotation · {lastActionFeedback.status}</span>
                  <span className="font-normal normal-case text-ink-500">{new Date(lastActionFeedback.updatedAt).toLocaleTimeString()}</span>
                </div>
                <p className="mt-1 text-xs text-ink-200">{describeAction(lastActionFeedback.proposal.action)}</p>
                <p className="mt-1 text-[10px] leading-relaxed text-ink-400">{lastActionFeedback.detail} Marker coordinates refer to the captured frame; they are not a verified live cursor position.</p>
              </div>
            )}

            {latestObservation && (
              <div className="mt-3 rounded-lg border border-sky-500/20 bg-sky-500/5 p-3">
                <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wide text-sky-200">
                  <span>{perceptionMode === "cloud-roboflow" ? "Roboflow Qwen3-VL response" : "Latest screen description"}</span>
                  <span className="font-normal normal-case text-ink-500">{new Date(latestObservation.capturedAt).toLocaleTimeString()}</span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-ink-300">{latestObservation.text}</p>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] text-ink-500">
                {liveVideoActive
                  ? `Live screen samples · ${liveFrameRate} fps · last frame ${preview ? new Date(preview.capturedAt).toLocaleTimeString() : "starting"}`
                  : liveVideoPaused
                    ? `Paused during action · ${preview ? `frame ${new Date(preview.capturedAt).toLocaleTimeString()}` : "waiting for frame"}`
                    : preview
                      ? `Still captured ${new Date(preview.capturedAt).toLocaleTimeString()} · ${preview.width} × ${preview.height}`
                      : "Manual stills by default · live frame streaming starts only when you opt in"}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-2 text-[10px] text-ink-400">
                  Sample rate
                  <Select aria-label="Live screen sample rate" value={liveFrameRate} onChange={(event) => changeLiveFrameRate(event.target.value as LiveFrameRate)} className="w-24">
                    <option value="0.5">0.5 fps</option>
                    <option value="1">1 fps</option>
                    <option value="2">2 fps</option>
                  </Select>
                </label>
                {liveVideoActive || liveVideoPaused ? (
                  <Button size="sm" variant="danger" onClick={() => stopLiveVideo()}><CircleStop size={13} /> Stop live video</Button>
                ) : (
                  <Button size="sm" variant="primary" disabled={sessionState !== "ready" || mockActive || busy || (mode === "browser" ? !selectedBrowserTab : !nativeAvailable || !nativeScreenId)} onClick={startLiveVideo}>
                    <Camera size={13} /> Start live screen · {liveFrameRate} fps
                  </Button>
                )}
                <Button size="sm" variant="secondary" disabled={busy || liveVideoActive || liveVideoPaused || (mode === "browser" ? !selectedBrowserTab : !nativeAvailable || !nativeScreenId)} onClick={() => void captureFrame()}>
                  {busy ? <Loader2 size={13} className="animate-spin" /> : <Camera size={13} />} Capture still
                </Button>
                <Button size="sm" variant="secondary" disabled={!preview || preview.mode !== mode || sessionState !== "ready" || mockActive || liveVideoActive || liveVideoPaused} onClick={shareFrame}>
                  <ShieldCheck size={13} /> Share still
                </Button>
              </div>
            </div>
            {mode === "native" && nativeStatus?.detail && <p className="mt-2 text-[11px] leading-relaxed text-amber-300">{nativeStatus.detail}</p>}
          </Card>

          <Card className={cx("p-3 flex flex-col", compact ? "min-h-[360px]" : "min-h-[560px]")}>
            <div className="flex items-center justify-between border-b border-ink-800/70 pb-3">
              <div className="flex items-center gap-2"><Sparkles size={15} className="text-violet-300" /><div className="text-sm font-semibold">Copilot conversation</div></div>
              <div className="flex items-center gap-2">
                {mockActive ? <Badge tone="yellow">Offline mock</Badge> : sessionState === "ready" ? <Badge tone="green">{perceptionMode === "cloud-gemini" ? "Gemini Cloud" : perceptionMode === "cloud-roboflow" ? "Roboflow Cloud" : "Local OSS"}</Badge> : sessionState === "connecting" ? <Badge tone="blue">Connecting</Badge> : <Badge>Not connected</Badge>}
                {sessionState === "ready" && <Badge tone={takenOver ? "yellow" : actionPolicy === "assisted" ? "green" : "blue"}>{takenOver ? "Manual control" : actionPolicy === "assisted" ? "Assisted" : "Manual"}</Badge>}
                {sessionState === "ready" && selectedPlanner && <span className="hidden sm:inline text-[10px] text-ink-500">Planner: {selectedPlanner.provider}/{selectedPlanner.model}</span>}
              </div>
            </div>

            {!perceptionConfigured && !mockActive && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs text-amber-200">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                {perceptionMode === "cloud-gemini" ? (
                  <div><b>Gemini Live cloud perception is not configured.</b> Add a Gemini API key to an API-key account or set <code className="font-mono">GEMINI_API_KEY</code> / <code className="font-mono">GOOGLE_API_KEY</code> for the local server. OAuth-only Gemini CLI login is not a Live API key. You can select another perception mode instead.</div>
                ) : (
                  <div><b>Roboflow cloud perception is not configured.</b> Set <code className="font-mono">ROBOFLOW_API_KEY</code> in the server environment and restart it. You can select Gemini Live or Local OSS instead.</div>
                )}
              </div>
            )}

            <div className="mt-3 flex-1 space-y-3 overflow-y-auto rounded-xl border border-ink-800/60 bg-ink-950/35 p-3" aria-live="polite">
              {messages.length === 0 && <div className="py-8 text-center text-xs leading-relaxed text-ink-500">Connect a cloud or local perception session, then ask the selected OpenCrew agent. Screen frames and microphone audio are separate, opt-in streams; speech transcripts are planned as text.</div>}
              {messages.map((line) => (
                <div key={line.id} className={cx("max-w-[92%] rounded-xl px-3 py-2 text-xs leading-relaxed", line.role === "user" ? "ml-auto bg-violet-500/15 text-violet-100" : line.role === "system" ? "mx-auto border border-ink-800 bg-ink-900/60 text-ink-400" : "bg-ink-900 text-ink-200")}>
                  <div className="mb-1 text-[9px] font-semibold uppercase tracking-wide opacity-60">{line.role === "user" ? "You" : line.role === "system" ? "Status" : "Copilot"}</div>
                  <div className="whitespace-pre-wrap break-words">{line.text}{line.streaming ? <span className="ml-1 animate-pulse">▍</span> : null}</div>
                </div>
              ))}
              {pendingActions.map((proposal) => (
                <div key={proposal.callId} className="rounded-xl border border-amber-400/30 bg-amber-500/5 p-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-200"><ShieldCheck size={14} /> {actionPolicy === "assisted" && !takenOver ? "Confirm sensitive action" : "Approval required"}</div>
                  <p className="mt-2 text-xs text-ink-200">{describeAction(proposal.action)}</p>
                  {proposal.approvalReason && <p className="mt-1 text-[10px] leading-relaxed text-amber-100/75">{proposal.approvalReason}</p>}
                  <p className="mt-1 text-[10px] text-ink-500">{proposal.mode === "browser" ? "Virtual Browser tab" : "Native host desktop"} · frame captured {new Date(proposal.frameCapturedAt).toLocaleTimeString()} · coordinates are bound to that still frame.</p>
                  <div className="mt-3 flex gap-2">
                    <Button size="sm" variant="primary" disabled={busy || proposal.mode !== mode} onClick={() => void approveAction(proposal)}><Check size={12} /> Approve &amp; dispatch</Button>
                    <Button size="sm" variant="ghost" onClick={() => declineAction(proposal)}><X size={12} /> Decline</Button>
                  </div>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            <form className="mt-3" onSubmit={sendPrompt}>
              <Textarea rows={3} value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder={mockActive ? "Ask the offline mock (text stays local)…" : plannerBusy ? "Type a new instruction to interrupt and redirect…" : "Talk or type to the selected OpenCrew planner…"} className="min-h-[74px]" disabled={sessionState !== "ready" && !mockActive} />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {microphoneActive ? (
                    <Button size="sm" variant="danger" onClick={() => void stopMicrophone()}><MicOff size={13} /> Stop mic</Button>
                  ) : speechFinalizing ? (
                    <Button size="sm" variant="secondary" disabled><Loader2 size={13} className="animate-spin" /> Finishing transcript</Button>
                  ) : (
                    <Button size="sm" variant="secondary" disabled={sessionState !== "ready" || mockActive} onClick={() => void startMicrophone()}><Mic size={13} /> Enable mic</Button>
                  )}
                  <Button size="sm" variant={voiceRepliesEnabled ? "primary" : "secondary"} onClick={() => setVoiceRepliesEnabled((value) => !value)}>
                    <Sparkles size={13} /> Voice replies {voiceRepliesEnabled ? "on" : "off"}
                  </Button>
                  <span className="text-[10px] text-ink-500">{speechFinalizing ? "Waiting for the local transcript to finish." : "Input audio streams only while enabled; speech replies use your system voice."}</span>
                </div>
                <Button size="sm" variant={plannerBusy ? "danger" : "primary"} type="submit" disabled={!prompt.trim() || (sessionState !== "ready" && !mockActive)}>
                  {plannerBusy ? <CircleStop size={13} /> : <Send size={13} />}
                  {plannerBusy ? "Interrupt & redirect" : "Send"}
                </Button>
              </div>
              {speechTranscript && (
                <div className="mt-2 rounded-lg border border-ink-800/70 bg-ink-950/40 px-3 py-2 text-[11px] leading-relaxed text-ink-400">
                  <span className="font-semibold text-ink-300">Speech transcript:</span> {speechTranscript}
                  {microphoneActive && <span className="ml-1 text-emerald-300">· listening</span>}
                  <div className="mt-1 text-[10px] text-ink-500">Final utterances are sent to your selected planner as text.</div>
                </div>
              )}
            </form>
          </Card>
        </div>

        {(error || notice) && (
          <div className={cx("flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs", error ? "border-red-500/25 bg-red-500/5 text-red-200" : "border-emerald-500/20 bg-emerald-500/5 text-emerald-200")}>
            {error ? <AlertTriangle size={14} className="mt-0.5 shrink-0" /> : <ShieldCheck size={14} className="mt-0.5 shrink-0" />}
            <span className="flex-1 leading-relaxed">{error ?? notice}</span>
            <button onClick={() => { setError(null); setNotice(null); }} aria-label="Dismiss" className="text-current opacity-70 hover:opacity-100"><X size={14} /></button>
          </div>
        )}

        <Card className="p-4">
          <div className="flex items-start gap-3">
            <LockKeyhole size={16} className="mt-0.5 shrink-0 text-emerald-300" />
            <div className="space-y-1 text-[11px] leading-relaxed text-ink-400">
              <div className="font-semibold text-ink-200">Privacy and action boundaries</div>
              <p>Perception and planning stay provider-neutral: Gemini Live can receive explicitly shared frames and enabled microphone audio; Roboflow receives the latest shared frame with each request; Local OSS sends frames to loopback Ollama/Qwen3-VL. In Roboflow and Local OSS modes, enabled raw microphone audio goes only to loopback sherpa-onnx and its final transcript becomes text. The selected OpenCrew planner receives text context and may be a cloud model. Optional spoken replies use the device's system speech-synthesis voice.</p>
              <p>Screen capture and microphone streaming are separate opt-ins. Live screen sharing sends sampled JPEG frames at the selected 0.5, 1, or 2 fps rate, not raw video, and continues until stopped; audio streams only while the mic is enabled. The screenshot preview overlays the proposed cursor/target and brief action feedback on the captured frame; it is not a verified live OS cursor. Sharing a screen never grants action approval.</p>
              <p>In Assisted mode the server auto-dispatches only scrolling and exact-label routine navigation; typing, key presses, ambiguous clicks, and actions in sensitive or consequential context still require confirmation. Automatic continuation waits for a fresh observation and stops after eight steps. Manual mode requires approval for every action. The planner has no MCP or computer-control tools; dispatch acknowledgement is not semantic verification.</p>
              <p>Virtual Browser actions target only the selected OpenCrew tab. Native Desktop capture/control requires the Electron app, OS permissions, and a supported input backend. The Electron shell includes an always-on-top Copilot panel toggled with Ctrl/Command+Shift+Space; screen captures are not guaranteed to exclude the panel.</p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

function describeAction(action: ComputerAction): string {
  switch (action.type) {
    case "click": return `Click at (${action.x}, ${action.y})`;
    case "doubleClick": return `Double-click at (${action.x}, ${action.y})`;
    case "scroll": return `Scroll ${action.deltaY < 0 ? "up" : "down"} ${Math.abs(action.deltaY)} px at (${action.x}, ${action.y})`;
    case "typeText": return `Type “${action.text.slice(0, 120)}${action.text.length > 120 ? "…" : ""}” into the focused control`;
    case "pressKey": return `Press ${action.key}`;
  }
}

function encodePcm16(samples: Float32Array, sourceRate: number): string {
  const ratio = sourceRate / 16_000;
  const outputLength = Math.max(1, Math.floor(samples.length / ratio));
  const bytes = new Uint8Array(outputLength * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < outputLength; i++) {
    const sample = samples[Math.min(samples.length - 1, Math.floor(i * ratio))] ?? 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  let binary = "";
  for (let start = 0; start < bytes.length; start += 8_192) {
    binary += String.fromCharCode(...bytes.subarray(start, Math.min(start + 8_192, bytes.length)));
  }
  return btoa(binary);
}
