import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Cpu,
  FileText,
  Film,
  FolderOpen,
  HardDrive,
  Keyboard,
  Laptop,
  Loader2,
  MousePointer2,
  Play,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Upload,
  Video,
  Wand2,
  X,
} from "lucide-react";
import type { ComputerUseFrame, RecordedSkillStep, Skill } from "@opencrew/contracts";
import { Avatar, Badge, Button, Card, EmptyState, IconButton, Input, Modal, Select, Textarea } from "../components/ui";
import { Section3DIcon, SubSectionIcon } from "../components/Bevel3DIcons";
import { useStore } from "../lib/store";
import { cx, formatBytes, timeAgo } from "../lib/format";

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

type InspectedDesktopTarget = {
  windowId: string;
  appName: string;
  controlLabel: string;
  kind: RecordedSkillStep["kind"];
  path?: string;
  confidence: number;
};

export function ComputerUseView() {
  const {
    agents,
    computerFrames,
    connected,
    view,
    request,
    computerTeaching,
    startComputerTeaching,
    setComputerTeachingRecording,
    recordComputerTeachingStep,
    clearComputerTeaching,
    pushToast,
    setView,
  } = useStore();

  const initialAgentId =
    (view.kind === "computer" && view.agentId) ||
    computerTeaching?.agentId ||
    agents[0]?.id ||
    "";

  const [selectedAgentId, setSelectedAgentId] = useState<string>(initialAgentId);
  const [rightTab, setRightTab] = useState<"steps" | "video" | "apps">(
    view.kind === "computer" && view.tab === "video" ? "video" : "steps",
  );
  const [busy, setBusy] = useState(false);
  const [typeText, setTypeText] = useState("");
  const [cmdText, setCmdText] = useState("");
  const [inspectedTarget, setInspectedTarget] = useState<InspectedDesktopTarget | null>(null);

  // Save Computer-Use Skill Modal
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [skillName, setSkillName] = useState("");
  const [skillGoal, setSkillGoal] = useState("");
  const [stepsDraft, setStepsDraft] = useState<RecordedSkillStep[]>([]);
  const [savingSkill, setSavingSkill] = useState(false);
  const [returnToChat, setReturnToChat] = useState(true);

  // Parallel Video & Local Machine Knowledge Learner state
  const [videoSkillName, setVideoSkillName] = useState("");
  const [videoGoal, setVideoGoal] = useState("");
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [subtitleFile, setSubtitleFile] = useState<File | null>(null);
  const [videoLocalPath, setVideoLocalPath] = useState("");
  const [subtitleText, setSubtitleText] = useState("");
  const [transcriptText, setTranscriptText] = useState("");
  const [localKnowledgePaths, setLocalKnowledgePaths] = useState("");
  const [learningVideo, setLearningVideo] = useState(false);
  const [lastVideoReport, setLastVideoReport] = useState<{
    skill: Skill;
    streams: { visionCount: number; subtitleCount: number; voiceCount: number; parallelDurationMs: number; durationSec: number };
  } | null>(null);

  const screenImgRef = useRef<HTMLImageElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const subInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (view.kind === "computer") {
      if (view.agentId) setSelectedAgentId(view.agentId);
      if (view.tab === "video") setRightTab("video");
    }
  }, [view]);

  useEffect(() => {
    if (!selectedAgentId && agents[0]?.id) {
      setSelectedAgentId(agents[0].id);
    }
  }, [agents, selectedAgentId]);

  const activeAgent = useMemo(
    () => agents.find((a) => a.id === selectedAgentId) ?? agents[0],
    [agents, selectedAgentId],
  );
  const frame: ComputerUseFrame | undefined = activeAgent ? computerFrames[activeAgent.id] : undefined;

  const refreshScreen = useCallback(async () => {
    if (!connected || !activeAgent) return;
    setBusy(true);
    try {
      await request<ComputerUseFrame>({ type: "computer.screen", agentId: activeAgent.id });
    } catch {
      // ignore if offline
    } finally {
      setBusy(false);
    }
  }, [connected, activeAgent, request]);

  useEffect(() => {
    if (connected && activeAgent) {
      void refreshScreen();
    }
  }, [connected, activeAgent?.id, refreshScreen]);

  const activeTeaching =
    computerTeaching && (!activeAgent || computerTeaching.agentId === activeAgent.id)
      ? computerTeaching
      : null;
  const isRecording = Boolean(activeTeaching?.recording);

  const runDesktopAction = async (
    payload: Record<string, unknown>,
    explicitRecord = true,
  ) => {
    if (!activeAgent) return;
    setBusy(true);
    try {
      const res = await request<{
        frame: ComputerUseFrame;
        recordedStep: RecordedSkillStep;
        commandResult?: { exitCode?: number; stdout?: string };
      }>({
        type: "computer.action",
        agentId: activeAgent.id,
        ...payload,
      } as never);
      if (isRecording && explicitRecord && res?.recordedStep) {
        recordComputerTeachingStep({
          kind: res.recordedStep.kind,
          title: res.recordedStep.title,
          appName: res.recordedStep.appName,
          selector: res.recordedStep.selector,
          text: res.recordedStep.text,
          path: res.recordedStep.path,
          x: res.recordedStep.x,
          y: res.recordedStep.y,
          detail: res.recordedStep.detail,
          confidence: res.recordedStep.confidence,
        });
      }
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : "Computer action failed");
    } finally {
      setBusy(false);
    }
  };

  const toScreenCoords = (e: React.MouseEvent<HTMLElement>): { x: number; y: number } => {
    const rect = (screenImgRef.current ?? e.currentTarget).getBoundingClientRect();
    const w = frame?.width || 1280;
    const h = frame?.height || 760;
    const x = Math.round(((e.clientX - rect.left) / Math.max(rect.width, 1)) * w);
    const y = Math.round(((e.clientY - rect.top) / Math.max(rect.height, 1)) * h);
    return {
      x: Math.max(0, Math.min(w, x)),
      y: Math.max(0, Math.min(h, y)),
    };
  };

  const handleScreenClick = async (e: React.MouseEvent<HTMLDivElement>, dbl = false) => {
    if (!activeAgent) return;
    const pt = toScreenCoords(e);
    try {
      const hit = await request<InspectedDesktopTarget>({
        type: "computer.inspectPoint",
        agentId: activeAgent.id,
        point: pt,
      });
      setInspectedTarget(hit);
    } catch {
      // non-fatal
    }
    await runDesktopAction({ action: dbl ? "double_click" : "click", x: pt.x, y: pt.y });
  };

  const toggleRecording = () => {
    if (!activeAgent) return;
    if (!activeTeaching) {
      startComputerTeaching(activeAgent);
      setComputerTeachingRecording(true);
      pushToast("info", `Recording live Computer Use steps for ${activeAgent.name}…`);
      return;
    }
    if (!activeTeaching.recording) {
      setComputerTeachingRecording(true);
      pushToast("info", `Recording live Computer Use steps for ${activeAgent.name}…`);
      return;
    }
    // Stop -> open review/save modal
    setComputerTeachingRecording(false);
    const steps = activeTeaching.steps;
    setStepsDraft(steps);
    setSkillName(steps[0]?.appName ? `${steps[0].appName} Computer Task` : `${activeAgent.name} Desktop Task`);
    setSkillGoal(
      steps.length > 0
        ? `Replay ${steps.length} recorded local desktop step(s) for ${activeAgent.name}.`
        : "",
    );
    setSaveModalOpen(true);
  };

  const saveLearnedComputerSkill = async () => {
    if (!activeAgent || !skillName.trim()) return;
    setSavingSkill(true);
    try {
      const created = await request<Skill>({
        type: "skill.learnFromSteps",
        name: skillName.trim(),
        description: skillGoal.trim() || undefined,
        source: "computer-use",
        steps: stepsDraft,
        agentId: activeAgent.id,
        targetApps: ["Desktop GUI", "VM Terminal"],
      });
      setSaveModalOpen(false);
      const returnConvId = activeTeaching?.conversationId;
      clearComputerTeaching();
      pushToast(
        "success",
        `Compiled "${created.name}" (${created.tokenMetrics?.savingsPct ?? 0}% token reduction) into Skill Factory!`,
      );
      if (returnToChat && returnConvId) {
        setView({ kind: "chat", conversationId: returnConvId });
      }
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : "Failed to save skill");
    } finally {
      setSavingSkill(false);
    }
  };

  const handleLearnVideoParallel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAgent) return;
    if (!videoSkillName.trim() && !videoFile && !videoLocalPath.trim()) {
      pushToast("error", "Provide a video file, local path, or skill title.");
      return;
    }
    setLearningVideo(true);
    try {
      const dataBase64 = videoFile ? await readFileAsBase64(videoFile) : undefined;
      const subtitleBase64 = subtitleFile ? await readFileAsBase64(subtitleFile) : undefined;
      const res = await request<{
        skill: Skill;
        streams: { visionCount: number; subtitleCount: number; voiceCount: number; parallelDurationMs: number; durationSec: number };
      }>({
        type: "skill.learnFromVideo",
        name: videoSkillName.trim() || videoFile?.name.replace(/\.[^.]+$/, "") || "Video Course Skill",
        description: videoGoal.trim() || undefined,
        videoPath: videoLocalPath.trim() || undefined,
        dataBase64,
        filename: videoFile?.name,
        subtitleBase64,
        subtitleText: subtitleText.trim() || undefined,
        transcriptText: transcriptText.trim() || undefined,
        agentId: activeAgent.id,
      });
      setLastVideoReport({ skill: res.skill, streams: res.streams });
      pushToast(
        "success",
        `Learned "${res.skill.name}" via 3 parallel streams (Vision ${res.streams.visionCount} + Sub ${res.streams.subtitleCount} + Voice ${res.streams.voiceCount})!`,
      );
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : "Parallel video learning failed");
    } finally {
      setLearningVideo(false);
    }
  };

  const handleLearnLocalPaths = async () => {
    if (!activeAgent || !localKnowledgePaths.trim()) return;
    const paths = localKnowledgePaths
      .split(/\r?\n|,/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!paths.length) return;
    setLearningVideo(true);
    try {
      const res = await request<{ skills: Skill[]; processedFiles: string[] }>({
        type: "skill.learnFromLocalKnowledge",
        paths,
        agentId: activeAgent.id,
      });
      if (res.skills[0]) {
        setLastVideoReport({
          skill: res.skills[0],
          streams: {
            visionCount: res.skills[0].learnedSteps?.filter((s) => s.kind === "vision").length ?? 0,
            subtitleCount: res.skills[0].learnedSteps?.filter((s) => s.kind === "subtitle").length ?? 0,
            voiceCount: res.skills[0].learnedSteps?.filter((s) => s.kind === "voice").length ?? 0,
            parallelDurationMs: 0,
            durationSec: 0,
          },
        });
      }
      pushToast("success", `Distilled ${res.skills.length} skill(s) from ${res.processedFiles.length} local file(s).`);
      setLocalKnowledgePaths("");
    } catch (err) {
      pushToast("error", err instanceof Error ? err.message : "Failed reading local paths");
    } finally {
      setLearningVideo(false);
    }
  };

  return (
    <div className="h-full flex flex-col min-w-0 overflow-hidden bg-ink-950/60">
      {/* Top Bar */}
      <header className="h-14 shrink-0 border-b bevel-panel px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Section3DIcon name="agents" size="sm" active />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-ink-100 truncate">
                {activeAgent ? `${activeAgent.name} · Live Computer Use` : "Live Computer Use"}
              </span>
              {frame && (
                <Badge tone={frame.mode === "virtual-desktop" ? "blue" : "green"}>
                  {frame.mode}
                </Badge>
              )}
              {frame && (
                <Badge tone={frame.vmStatus === "running" ? "green" : "neutral"}>
                  VM: {frame.vmStatus}
                </Badge>
              )}
            </div>
            <div className="text-[11px] text-ink-400 truncate">
              Demonstrate desktop GUI tasks, execute isolated commands, or teach from parallel course videos &amp; local files.
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-400 hidden md:inline">
            AGENT COMPUTER USE SPACE:
          </span>
          <Select
            value={activeAgent?.id ?? ""}
            onChange={(e) => setSelectedAgentId(e.target.value)}
            className="h-8 text-xs max-w-[220px]"
          >
            {agents.map((ag) => (
              <option key={ag.id} value={ag.id}>
                {ag.name} — {ag.role}
              </option>
            ))}
          </Select>

          <Button size="sm" variant="secondary" onClick={() => void refreshScreen()} disabled={busy}>
            <RefreshCw size={12} className={busy ? "animate-spin" : ""} /> Capture
          </Button>
          <Button
            size="sm"
            variant={rightTab === "video" ? "primary" : "secondary"}
            onClick={() => setRightTab((t) => (t === "video" ? "steps" : "video"))}
          >
            <Film size={12} /> Video &amp; Local Learner
          </Button>
        </div>
      </header>

      {/* Teaching Banner (mirrors Browser Teaching Banner cleanly) */}
      <div
        data-testid="computer-teaching-banner"
        className={cx(
          "shrink-0 px-4 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-xs transition-colors",
          isRecording
            ? "bg-emerald-500/12 border-emerald-400/35"
            : "bg-rose-500/8 border-rose-400/25",
        )}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className={cx("h-2.5 w-2.5 rounded-full shrink-0", isRecording ? "bg-emerald-400 animate-pulse" : "bg-rose-400")} />
          <span className="text-ink-100">
            Show <strong>{activeAgent?.name ?? "this agent"}</strong> a task on this computer.{" "}
            {activeAgent?.name ?? "The agent"} learns every desktop click, command, and hotkey — optimizes it through all 5 AI engineering stages — and can replay it cleanly.
          </span>
          {activeTeaching && activeTeaching.steps.length > 0 && (
            <Badge tone="purple">{activeTeaching.steps.length} step{activeTeaching.steps.length === 1 ? "" : "s"} captured</Badge>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isRecording ? (
            <Button
              size="sm"
              variant="danger"
              data-testid="computer-start-recording-btn"
              onClick={toggleRecording}
            >
              <span className="h-2 w-2 rounded-full bg-white" /> Start recording
            </Button>
          ) : (
            <Button
              size="sm"
              variant="primary"
              data-testid="computer-stop-recording-btn"
              onClick={toggleRecording}
              className="!bg-emerald-600 hover:!bg-emerald-500"
            >
              <Square size={11} /> Stop &amp; Learn Skill ({activeTeaching?.steps.length ?? 0})
            </Button>
          )}
          {activeTeaching && (
            <IconButton
              label="Cancel teaching session"
              onClick={() => clearComputerTeaching()}
            >
              <X size={13} />
            </IconButton>
          )}
        </div>
      </div>

      {/* Main Split: Live Interactive Desktop Canvas + Right Studio Drawer */}
      <div className="flex-1 min-h-0 flex">
        {/* Left: Live Desktop Frame & Interactive Controls */}
        <div className="flex-1 min-w-0 flex flex-col p-3 gap-2.5 overflow-hidden">
          {/* Live Interactive Desktop Frame */}
          <div
            data-testid="computer-use-screen"
            onClick={(e) => void handleScreenClick(e, false)}
            onDoubleClick={(e) => void handleScreenClick(e, true)}
            onWheel={(e) => {
              if (!activeAgent) return;
              void runDesktopAction({ action: "scroll", deltaY: e.deltaY });
            }}
            className={cx(
              "relative flex-1 min-h-0 rounded-2xl overflow-hidden border bg-[#070a14] flex items-center justify-center cursor-crosshair select-none",
              isRecording ? "border-rose-500/70 shadow-[0_0_24px_rgba(244,63,94,0.18)]" : "border-[var(--line-strong)]",
            )}
          >
            {frame?.dataUrl ? (
              <img
                ref={screenImgRef}
                src={frame.dataUrl}
                alt="Agent live computer use screen"
                className="max-w-full max-h-full object-contain pointer-events-none"
              />
            ) : (
              <div className="flex flex-col items-center gap-2 text-xs text-ink-400">
                <Loader2 size={18} className="animate-spin text-[var(--color-accent-soft)]" />
                <span>Connecting to {activeAgent?.name ?? "agent"} live desktop…</span>
              </div>
            )}

            {/* Visioning Inspector Pill */}
            {inspectedTarget && (
              <div className="absolute bottom-2.5 left-3 px-2.5 py-1 rounded-full bg-ink-950/85 border border-[var(--line-strong)] text-[11px] text-ink-200 flex items-center gap-1.5 backdrop-blur-sm pointer-events-none">
                <MousePointer2 size={11} className="text-sky-400" />
                <span className="font-medium">{inspectedTarget.appName}</span>
                <span className="text-ink-400">· {inspectedTarget.controlLabel}</span>
                <span className="text-emerald-400 font-mono">{Math.round(inspectedTarget.confidence * 100)}%</span>
              </div>
            )}
          </div>

          {/* Interactive Keyboard + Terminal + Hotkeys Bar */}
          <div className="shrink-0 rounded-2xl bevel-card p-2.5 flex flex-wrap items-center gap-2">
            <form
              className="flex items-center gap-1.5 flex-1 min-w-[210px]"
              onSubmit={(e) => {
                e.preventDefault();
                if (!typeText.trim()) return;
                void runDesktopAction({ action: "type", text: typeText });
                setTypeText("");
              }}
            >
              <Keyboard size={13} className="text-ink-400 shrink-0" />
              <Input
                value={typeText}
                onChange={(e) => setTypeText(e.target.value)}
                placeholder="Type keystrokes into focused window…"
                className="h-7 text-xs flex-1"
              />
              <Button type="submit" size="sm" variant="secondary" disabled={!typeText.trim() || busy}>
                Type
              </Button>
            </form>

            <form
              className="flex items-center gap-1.5 flex-1 min-w-[210px]"
              onSubmit={(e) => {
                e.preventDefault();
                if (!cmdText.trim()) return;
                void runDesktopAction({ action: "command", command: cmdText });
                setCmdText("");
              }}
            >
              <Terminal size={13} className="text-emerald-400 shrink-0" />
              <Input
                value={cmdText}
                onChange={(e) => setCmdText(e.target.value)}
                placeholder="Run & record shell command in VM…"
                className="h-7 text-xs font-mono flex-1"
              />
              <Button type="submit" size="sm" variant="primary" disabled={!cmdText.trim() || busy}>
                Run
              </Button>
            </form>

            <div className="flex items-center gap-1 shrink-0">
              {[
                { label: "Ctrl+S", keys: ["Ctrl", "S"] },
                { label: "Ctrl+C", keys: ["Ctrl", "C"] },
                { label: "Alt+Tab", keys: ["Alt", "Tab"] },
              ].map((hk) => (
                <button
                  key={hk.label}
                  type="button"
                  onClick={() => void runDesktopAction({ action: "hotkey", keys: hk.keys })}
                  className="px-2 h-7 rounded-lg bg-[var(--chip-bg)] border border-[var(--line-subtle)] hover:border-[var(--color-accent)]/45 text-[10.5px] font-mono text-ink-200"
                >
                  {hk.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Drawer: Recorded Steps | Video & Local Knowledge | Local Apps */}
        <aside className="w-[370px] xl:w-[410px] shrink-0 border-l border-[var(--line-subtle)] flex flex-col bg-ink-950/75 overflow-hidden">
          <div className="h-11 shrink-0 border-b border-[var(--line-subtle)] px-2 flex items-center gap-1">
            {(
              [
                { id: "steps", label: `Steps (${activeTeaching?.steps.length ?? 0})` },
                { id: "video", label: "Video & Local Learn" },
                { id: "apps", label: "Desktop Apps" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setRightTab(t.id)}
                className={cx(
                  "px-2.5 h-7 rounded-lg text-xs font-medium transition-colors",
                  rightTab === t.id
                    ? "bg-[var(--color-accent)]/20 text-ink-100 border border-[var(--color-accent)]/40"
                    : "text-ink-400 hover:text-ink-100 hover:bg-[var(--chip-hover)]",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {rightTab === "steps" && (
              <>
                <div className="text-[11px] text-ink-400">
                  Every click, file open, hotkey, command, and typed input demonstrated while recording appears here in real time.
                </div>

                {(!activeTeaching || activeTeaching.steps.length === 0) ? (
                  <div className="rounded-2xl border border-dashed border-[var(--line-subtle)] p-6 text-center space-y-2">
                    <Laptop size={20} className="mx-auto text-ink-400" />
                    <div className="text-xs font-medium text-ink-200">No steps recorded yet</div>
                    <p className="text-[11px] text-ink-400">
                      Click <strong>Start recording</strong> above, then interact with the desktop screen, open files, press hotkeys, or run commands.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {activeTeaching.steps.map((s) => (
                      <div key={s.id} className="rounded-xl bevel-card p-2.5 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[var(--color-accent)]/20 text-[var(--color-accent-soft)] uppercase">
                            #{s.order} · {s.kind}
                          </span>
                          {s.appName && <span className="text-[10px] text-ink-400">{s.appName}</span>}
                        </div>
                        <div className="text-ink-100 font-medium">{s.title}</div>
                        {(s.path || s.selector || s.text) && (
                          <div className="text-[10.5px] font-mono text-ink-400 truncate">
                            {s.path || s.selector || s.text}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {activeTeaching && activeTeaching.steps.length > 0 && (
                  <Button
                    size="sm"
                    variant="primary"
                    className="w-full"
                    onClick={() => {
                      setComputerTeachingRecording(false);
                      setStepsDraft(activeTeaching.steps);
                      setSkillName(`${activeAgent?.name ?? "Agent"} Computer Skill`);
                      setSkillGoal(`Automate ${activeTeaching.steps.length} recorded desktop workflow step(s).`);
                      setSaveModalOpen(true);
                    }}
                  >
                    <Wand2 size={13} /> Compile &amp; Save to Skill Factory
                  </Button>
                )}
              </>
            )}

            {rightTab === "video" && (
              <div className="space-y-3" data-testid="video-learning-panel">
                <div className="rounded-2xl bevel-card p-3 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-ink-100">
                    <Video size={14} className="text-purple-400" />
                    <span>Parallel Course Video Learner</span>
                  </div>
                  <p className="text-[11px] text-ink-400 leading-relaxed">
                    Ingests <strong>Visual Keyframes</strong>, <strong>Subtitles (.srt/.vtt)</strong>, and <strong>Voice Transcript</strong> in parallel — then compiles through Context, Prompt, Loop, Orchestrator &amp; Harness engineering with zero media bloat.
                  </p>

                  <form onSubmit={(e) => void handleLearnVideoParallel(e)} className="space-y-2 pt-1">
                    <Input
                      value={videoSkillName}
                      onChange={(e) => setVideoSkillName(e.target.value)}
                      placeholder="Skill name (e.g. Kubernetes Deploy Course)"
                      className="h-8 text-xs"
                    />
                    <Input
                      value={videoGoal}
                      onChange={(e) => setVideoGoal(e.target.value)}
                      placeholder="Target task / what agent should execute…"
                      className="h-8 text-xs"
                    />

                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        ref={videoInputRef}
                        type="file"
                        accept=".mp4,.mkv,.mov,.webm,.avi,.m4v"
                        className="hidden"
                        onChange={(e) => setVideoFile(e.target.files?.[0] ?? null)}
                      />
                      <Button type="button" size="sm" variant="secondary" onClick={() => videoInputRef.current?.click()}>
                        <Film size={12} /> {videoFile ? videoFile.name.slice(0, 14) : "Pick video"}
                      </Button>

                      <input
                        ref={subInputRef}
                        type="file"
                        accept=".srt,.vtt,.ass,.txt"
                        className="hidden"
                        onChange={(e) => setSubtitleFile(e.target.files?.[0] ?? null)}
                      />
                      <Button type="button" size="sm" variant="secondary" onClick={() => subInputRef.current?.click()}>
                        <FileText size={12} /> {subtitleFile ? subtitleFile.name.slice(0, 14) : "Pick .srt/.vtt"}
                      </Button>
                    </div>

                    <Input
                      value={videoLocalPath}
                      onChange={(e) => setVideoLocalPath(e.target.value)}
                      placeholder="Or local machine video path (/path/to/course.mp4)"
                      className="h-7 text-[11px] font-mono"
                    />

                    <Textarea
                      value={subtitleText}
                      onChange={(e) => setSubtitleText(e.target.value)}
                      rows={2}
                      placeholder="Paste subtitles / timestamps (optional, e.g. 00:05 --> 00:12 Click Export)…"
                      className="text-[11px] font-mono"
                    />
                    <Textarea
                      value={transcriptText}
                      onChange={(e) => setTranscriptText(e.target.value)}
                      rows={2}
                      placeholder="Paste spoken voice transcript / audio notes (optional)…"
                      className="text-[11px] font-mono"
                    />

                    <Button type="submit" size="sm" variant="primary" className="w-full" disabled={learningVideo}>
                      {learningVideo ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                      {learningVideo ? "Extracting 3 Parallel Streams…" : "Learn Video in Parallel & Stock Skill"}
                    </Button>
                  </form>
                </div>

                {/* Local Machine Folder / Knowledge Ingestion */}
                <div className="rounded-2xl bevel-card p-3 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-ink-100">
                    <HardDrive size={14} className="text-sky-400" />
                    <span>Read Local Machine Knowledge</span>
                  </div>
                  <Textarea
                    value={localKnowledgePaths}
                    onChange={(e) => setLocalKnowledgePaths(e.target.value)}
                    rows={2}
                    placeholder="/Users/you/courses/module1&#10;/Users/you/notes/playbook.pdf"
                    className="text-[11px] font-mono"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    className="w-full"
                    disabled={!localKnowledgePaths.trim() || learningVideo}
                    onClick={() => void handleLearnLocalPaths()}
                  >
                    <FolderOpen size={12} /> Read &amp; Compile Local Knowledge
                  </Button>
                </div>

                {lastVideoReport && (
                  <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/8 p-3 space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between font-semibold text-emerald-300">
                      <span>Compiled: {lastVideoReport.skill.name}</span>
                      <span>-{lastVideoReport.skill.tokenMetrics?.savingsPct ?? 0}% tokens</span>
                    </div>
                    <div className="text-ink-300">
                      Streams fused: Vision ({lastVideoReport.streams.visionCount}) · Subtitles ({lastVideoReport.streams.subtitleCount}) · Voice ({lastVideoReport.streams.voiceCount})
                    </div>
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {(lastVideoReport.skill.engineeringSpec?.stages ?? []).map((st) => (
                        <Badge key={st} tone="green">{st}</Badge>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {rightTab === "apps" && (
              <div className="space-y-2">
                <div className="text-[11px] text-ink-400">
                  Launch or inspect local apps &amp; workspace files inside {activeAgent?.name ?? "agent"}'s desktop:
                </div>
                {(frame?.detectedApps ?? []).map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => void runDesktopAction({ action: "open_app", appName: app.name })}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl bevel-card hover:border-[var(--color-accent)]/45 text-xs text-left"
                  >
                    <span className="text-ink-100 font-medium">{app.name}</span>
                    <Badge tone={app.installed ? "green" : "neutral"}>
                      {app.installed ? "installed" : app.category}
                    </Badge>
                  </button>
                ))}
                <div className="pt-2 border-t border-[var(--line-subtle)] space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-400">Workspace Files</div>
                  {(frame?.workspaceFiles ?? []).map((f) => (
                    <button
                      key={f.path}
                      type="button"
                      onClick={() => void runDesktopAction({ action: "read_file", path: f.path })}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[var(--chip-hover)] text-[11px] text-ink-200 text-left"
                    >
                      <span className="truncate font-mono">{f.dir ? "📁" : "📄"} {f.path}</span>
                      <span className="text-ink-500 shrink-0">{formatBytes(f.size)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Save Learned Computer-Use Skill Modal */}
      <Modal
        open={saveModalOpen}
        onClose={() => setSaveModalOpen(false)}
        title={`Save Computer-Use Skill for ${activeAgent?.name ?? "Agent"}`}
        width="max-w-xl"
      >
        <div className="space-y-3">
          <div className="rounded-xl bg-[var(--chip-bg)] border border-[var(--line-subtle)] p-2.5 text-[11px] text-ink-300 flex items-center justify-between">
            <span>Auto-compiled via Context · Prompt · Loop · Orchestrator · Harness + Neural Q-Policy</span>
            <Badge tone="green">Token-Optimized</Badge>
          </div>
          <div>
            <label className="text-xs font-medium text-ink-300">Skill name</label>
            <Input
              value={skillName}
              onChange={(e) => setSkillName(e.target.value)}
              placeholder="e.g., Build & Verify Desktop Release"
              className="mt-1"
              autoFocus
            />
          </div>
          <div>
            <label className="text-xs font-medium text-ink-300">Goal / description</label>
            <Textarea
              value={skillGoal}
              onChange={(e) => setSkillGoal(e.target.value)}
              rows={2}
              className="mt-1 text-xs"
            />
          </div>
          <div className="max-h-40 overflow-y-auto space-y-1">
            {stepsDraft.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--chip-bg)] text-xs">
                <span className="truncate text-ink-200">
                  <strong className="font-mono text-[10px] text-[var(--color-accent-soft)] mr-1.5">#{s.order} {s.kind}</strong>
                  {s.title}
                </span>
                <button
                  type="button"
                  onClick={() => setStepsDraft((prev) => prev.filter((x) => x.id !== s.id))}
                  className="text-ink-500 hover:text-rose-400"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
          <label className="flex items-center gap-2 text-xs text-ink-300">
            <input
              type="checkbox"
              checked={returnToChat}
              onChange={(e) => setReturnToChat(e.target.checked)}
              className="rounded"
            />
            Return to {activeAgent?.name ?? "agent"} chat after saving
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setSaveModalOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => void saveLearnedComputerSkill()} disabled={!skillName.trim() || savingSkill}>
              {savingSkill ? "Compiling…" : "Save to Skill Factory"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
