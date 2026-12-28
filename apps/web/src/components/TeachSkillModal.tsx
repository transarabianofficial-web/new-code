import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  Captions,
  Clock3,
  FileText,
  LoaderCircle,
  Monitor,
  Pause,
  Play,
  Plus,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Video,
  Volume2,
} from "lucide-react";
import { normalizeSocialVideoSourceUrl } from "@opencrew/contracts";
import type {
  CopilotServerStatus,
  SkillDraft,
  SkillLearningCue,
  SkillLearningFrame,
  SkillLearningVisionMode,
} from "@opencrew/contracts";
import { Button, Input, Modal, Select, Textarea } from "./ui";
import { useStore } from "../lib/store";
import { parseCaptionText, sampleLocalVideo, selectRepresentativeFrames } from "../lib/skill-learning";
import { cx } from "../lib/format";

const QUICK_APPS = ["YouTube", "Instagram", "TikTok", "Facebook", "X", "Figma", "Canva", "Premiere Pro", "DaVinci Resolve", "FFmpeg", "Browser", "Notion", "Slack"];
const MAX_CAPTURE_FRAMES = 120;
const MAX_ANALYSIS_FRAMES = 24;
const CAPTURE_INTERVAL_MS = 1_500;
const SKILL_GOAL_EXAMPLE = "Create a reusable step-by-step method for…";

type TeachMode = "video" | "live";
type VideoSourceMode = "local" | "youtube" | "social";
type CaptureKind = "youtube" | "social" | "live";

type SpeechResult = { isFinal?: boolean; 0?: { transcript?: string } };
type SpeechEvent = { resultIndex: number; results: ArrayLike<SpeechResult> };
type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(audioTrack: MediaStreamTrack): void;
  stop(): void;
  abort(): void;
};
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

export function TeachSkillModal({
  open,
  onClose,
  onDraft,
  preferredAgentId,
}: {
  open: boolean;
  onClose: () => void;
  onDraft: (draft: SkillDraft) => void;
  preferredAgentId?: string;
}) {
  const store = useStore();
  const plannerAgents = useMemo(
    () => store.agents.filter((agent) => !agent.teamOnly && (agent.provider !== "acp" || Boolean(agent.acpCommand))),
    [store.agents],
  );
  const [mode, setMode] = useState<TeachMode>("video");
  const [videoSourceMode, setVideoSourceMode] = useState<VideoSourceMode>("local");
  const [goal, setGoal] = useState("");
  const [targetApps, setTargetApps] = useState<string[]>([]);
  const [agentId, setAgentId] = useState("");
  const [visionMode, setVisionMode] = useState<SkillLearningVisionMode>("local-oss");
  const [copilotStatus, setCopilotStatus] = useState<CopilotServerStatus | null>(null);
  const [statusError, setStatusError] = useState("");
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [localVideoUrl, setLocalVideoUrl] = useState("");
  const [videoDuration, setVideoDuration] = useState(0);
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [socialVideoUrl, setSocialVideoUrl] = useState("");
  const [expectedChannel, setExpectedChannel] = useState("");
  const [videoFrames, setVideoFrames] = useState<SkillLearningFrame[]>([]);
  const [capturedFrames, setCapturedFrames] = useState<SkillLearningFrame[]>([]);
  const [captureStream, setCaptureStream] = useState<MediaStream | null>(null);
  const [uploadedCues, setUploadedCues] = useState<SkillLearningCue[]>([]);
  const [transcript, setTranscript] = useState("");
  const [transcriptSource, setTranscriptSource] = useState<"uploaded-captions" | "pasted-transcript" | "browser-speech">("pasted-transcript");
  const [speechCues, setSpeechCues] = useState<SkillLearningCue[]>([]);
  const [speechEnabled, setSpeechEnabled] = useState(false);
  const [audioMessage, setAudioMessage] = useState("");
  const [notes, setNotes] = useState<SkillLearningCue[]>([]);
  const [noteDraft, setNoteDraft] = useState("");
  const [capturingKind, setCapturingKind] = useState<CaptureKind | null>(null);
  const [capturePaused, setCapturePaused] = useState(false);
  const [captureStarting, setCaptureStarting] = useState(false);
  const [captureElapsed, setCaptureElapsed] = useState(0);
  const [captureError, setCaptureError] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [feedback, setFeedback] = useState("");

  const captionInputRef = useRef<HTMLInputElement>(null);
  const captureVideoRef = useRef<HTMLVideoElement>(null);
  const capturePreviewRef = useRef<HTMLVideoElement>(null);
  const localPreviewRef = useRef<HTMLVideoElement>(null);
  const captureStreamRef = useRef<MediaStream | null>(null);
  const captureTimerRef = useRef<number | null>(null);
  const captureGenerationRef = useRef(0);
  const capturePendingRef = useRef(false);
  const sourceGenerationRef = useRef(0);
  const captureStartedAtRef = useRef(0);
  const capturePausedRef = useRef(false);
  const capturePausedAtRef = useRef(0);
  const capturePausedTotalRef = useRef(0);
  const captureFramesRef = useRef<SkillLearningFrame[]>([]);
  const speechRef = useRef<SpeechRecognitionLike | null>(null);
  const speechOwnedStreamRef = useRef<MediaStream | null>(null);
  useEffect(() => {
    if (!open) return;
    void fetch("/api/copilot/status", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Visual-analysis status unavailable (HTTP ${response.status})`);
        return response.json() as Promise<CopilotServerStatus>;
      })
      .then((status) => {
        setCopilotStatus(status);
        setStatusError("");
      })
      .catch((error) => setStatusError(error instanceof Error ? error.message : "Could not load visual-analysis availability"));
  }, [open]);

  useEffect(() => {
    if (plannerAgents.length === 0) {
      setAgentId("");
      return;
    }
    if (!plannerAgents.some((agent) => agent.id === agentId)) {
      setAgentId(plannerAgents.find((agent) => agent.id === preferredAgentId)?.id ?? plannerAgents[0]!.id);
    }
  }, [plannerAgents, agentId, preferredAgentId]);

  useEffect(() => {
    if (!localFile) {
      setLocalVideoUrl("");
      return;
    }
    const objectUrl = URL.createObjectURL(localFile);
    setLocalVideoUrl(objectUrl);
    setVideoFrames([]);
    setVideoDuration(0);
    return () => URL.revokeObjectURL(objectUrl);
  }, [localFile]);

  useEffect(() => {
    const preview = capturePreviewRef.current;
    if (!preview) return;
    preview.srcObject = captureStream;
    if (captureStream) void preview.play().catch(() => undefined);
    return () => {
      if (preview.srcObject === captureStream) preview.srcObject = null;
    };
  }, [captureStream]);

  const stopSpeech = () => {
    const recognition = speechRef.current;
    speechRef.current = null;
    if (recognition) {
      try { recognition.stop(); } catch { recognition.abort(); }
    }
    const ownedStream = speechOwnedStreamRef.current;
    speechOwnedStreamRef.current = null;
    ownedStream?.getTracks().forEach((track) => track.stop());
  };

  const releaseCapture = () => {
    if (captureTimerRef.current !== null) window.clearInterval(captureTimerRef.current);
    captureTimerRef.current = null;
    stopSpeech();
    const stream = captureStreamRef.current;
    captureStreamRef.current = null;
    capturePausedRef.current = false;
    captureStartedAtRef.current = 0;
    setCaptureStream(null);
    stream?.getTracks().forEach((track) => track.stop());
    const video = captureVideoRef.current;
    if (video) video.srcObject = null;
  };

  const stopCapture = () => {
    captureGenerationRef.current += 1;
    capturePendingRef.current = false;
    setCaptureStarting(false);
    releaseCapture();
    setCapturingKind(null);
    setCapturePaused(false);
  };

  useEffect(() => () => {
    captureGenerationRef.current += 1;
    capturePendingRef.current = false;
    if (captureTimerRef.current !== null) window.clearInterval(captureTimerRef.current);
    captureTimerRef.current = null;
    speechRef.current?.abort();
    speechOwnedStreamRef.current?.getTracks().forEach((track) => track.stop());
    speechOwnedStreamRef.current = null;
    captureStreamRef.current?.getTracks().forEach((track) => track.stop());
    captureStreamRef.current = null;
  }, []);

  useEffect(() => {
    if (open) return;
    stopCapture();
  }, [open]);

  const toggleApp = (app: string) => setTargetApps((previous) => previous.includes(app) ? previous.filter((item) => item !== app) : [...previous, app]);
  const clearSourceEvidence = () => {
    sourceGenerationRef.current += 1;
    setExtracting(false);
    setVideoFrames([]);
    setCapturedFrames([]);
    captureFramesRef.current = [];
    setUploadedCues([]);
    setSpeechCues([]);
    setTranscript("");
    setNotes([]);
    setFeedback("");
    setCaptureError("");
    setAudioMessage("");
    setCaptureElapsed(0);
  };
  const clearTeachSession = () => {
    stopCapture();
    clearSourceEvidence();
    setLocalFile(null);
    setYoutubeUrl("");
    setSocialVideoUrl("");
    setExpectedChannel("");
    setVideoDuration(0);
    setNoteDraft("");
    setAudioMessage("");
    setSpeechEnabled(false);
    setVideoSourceMode("local");
    setMode("video");
  };

  const formatTime = (seconds: number) => {
    const safe = Math.max(0, Math.floor(seconds));
    const hours = Math.floor(safe / 3_600);
    const minutes = Math.floor((safe % 3_600) / 60);
    const rest = safe % 60;
    return hours > 0
      ? `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`
      : `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
  };

  const captureNowSeconds = () => {
    if (captureStartedAtRef.current) {
      const stopAt = capturePausedRef.current ? capturePausedAtRef.current : Date.now();
      return Math.max(0, (stopAt - captureStartedAtRef.current - capturePausedTotalRef.current) / 1_000);
    }
    return captureElapsed;
  };

  const startSpeechRecognition = (audioTrack: MediaStreamTrack, readClock: () => number, ownedStream?: MediaStream) => {
    const browser = window as Window & {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const SpeechApi = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!SpeechApi) {
      setAudioMessage("This browser does not support speech recognition from a shared audio track. Add captions or a transcript instead.");
      return false;
    }
    stopSpeech();
    const recognition = new SpeechApi();
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = navigator.language || "en-US";
    speechRef.current = recognition;
    speechOwnedStreamRef.current = ownedStream ?? null;
    recognition.onresult = (event) => {
      const newCues: SkillLearningCue[] = [];
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const text = result?.[0]?.transcript?.trim();
        if (result?.isFinal && text) newCues.push({ timestampSeconds: Math.max(0, readClock()), text: text.slice(0, 1_000) });
      }
      if (newCues.length) {
        setSpeechCues((previous) => [...previous, ...newCues].slice(-1_200));
        setTranscriptSource("browser-speech");
        setAudioMessage("Browser speech recognition is transcribing the selected audio track. Review the transcript before using it.");
      }
    };
    recognition.onerror = (event) => {
      setAudioMessage(`Browser speech recognition stopped${event.error ? ` (${event.error})` : ""}. Use captions or paste a transcript if needed.`);
    };
    recognition.onend = () => {
      if (speechRef.current === recognition) speechRef.current = null;
      if (ownedStream && speechOwnedStreamRef.current === ownedStream) {
        speechOwnedStreamRef.current = null;
        ownedStream.getTracks().forEach((track) => track.stop());
      }
    };
    try {
      // Never call start() without the selected media track: this must not fall back to microphone capture.
      recognition.start(audioTrack);
      setAudioMessage("Speech recognition started for the selected media/system audio track. Browser speech services may process this audio outside OpenCrew.");
      return true;
    } catch {
      speechRef.current = null;
      if (ownedStream && speechOwnedStreamRef.current === ownedStream) {
        speechOwnedStreamRef.current = null;
        ownedStream.getTracks().forEach((track) => track.stop());
      }
      setAudioMessage("This browser cannot transcribe a supplied media audio track. Add captions or a transcript instead.");
      return false;
    }
  };

  const sampleCaptureFrame = () => {
    if (!captureStreamRef.current || capturePausedRef.current) return;
    const video = captureVideoRef.current;
    if (!video || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
    if (captureFramesRef.current.length >= MAX_CAPTURE_FRAMES) {
      setCaptureError(`Reached the ${MAX_CAPTURE_FRAMES}-frame safety cap. Stop the session or analyze the frames already captured.`);
      stopCapture();
      return;
    }
    const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) {
      setCaptureError("Could not sample the screen-share frame in this browser.");
      stopCapture();
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const capturedAt = new Date().toISOString();
    const elapsed = Math.max(0, (Date.now() - captureStartedAtRef.current) / 1_000 - capturePausedTotalRef.current / 1_000);
    const frame: SkillLearningFrame = { dataUrl: canvas.toDataURL("image/jpeg", 0.48), timestampSeconds: elapsed, capturedAt };
    captureFramesRef.current = [...captureFramesRef.current, frame];
    setCapturedFrames(captureFramesRef.current);
    setCaptureElapsed(elapsed);
  };

  const startScreenCapture = async (kind: CaptureKind) => {
    if (capturePendingRef.current || captureStreamRef.current) return;
    setCaptureError("");
    setAudioMessage("");
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setCaptureError("Screen sharing is not supported in this browser or page context. Use the Electron desktop app or a supported secure browser.");
      return;
    }

    const generation = ++captureGenerationRef.current;
    capturePendingRef.current = true;
    setCaptureStarting(true);
    setCapturingKind(kind);
    setCapturedFrames([]);
    captureFramesRef.current = [];
    setCaptureElapsed(0);
    capturePausedTotalRef.current = 0;
    capturePausedRef.current = false;
    captureStartedAtRef.current = 0;

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 1, max: 2 }, cursor: "always" } as MediaTrackConstraints,
        audio: speechEnabled,
      } as DisplayMediaStreamOptions);
      if (generation !== captureGenerationRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      if (!stream.getVideoTracks().length) {
        stream.getTracks().forEach((track) => track.stop());
        throw new Error("The selected share did not provide a video track.");
      }
      const video = captureVideoRef.current;
      if (!video) {
        stream.getTracks().forEach((track) => track.stop());
        throw new Error("The screen-share preview is not available.");
      }
      captureStreamRef.current = stream;
      setCaptureStream(stream);
      video.srcObject = stream;
      video.muted = true;
      await video.play().catch(() => undefined);
      if (generation !== captureGenerationRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        if (captureStreamRef.current === stream) captureStreamRef.current = null;
        return;
      }
      capturePendingRef.current = false;
      setCaptureStarting(false);
      captureStartedAtRef.current = Date.now();
      capturePausedRef.current = false;
      setCapturePaused(false);
      const track = stream.getVideoTracks()[0]!;
      track.addEventListener("ended", () => {
        if (captureStreamRef.current === stream) stopCapture();
      }, { once: true });
      const audioTrack = stream.getAudioTracks()[0];
      if (speechEnabled && audioTrack) startSpeechRecognition(audioTrack, captureNowSeconds);
      else if (speechEnabled) setAudioMessage("No shared audio track was available from that selection. Your screen frames are still being sampled; use captions or a transcript for spoken content.");
      else setAudioMessage("Shared audio is off. No speech was transcribed from this session.");
      window.setTimeout(sampleCaptureFrame, 500);
      captureTimerRef.current = window.setInterval(sampleCaptureFrame, CAPTURE_INTERVAL_MS);
    } catch (error) {
      if (generation !== captureGenerationRef.current) return;
      capturePendingRef.current = false;
      setCaptureStarting(false);
      releaseCapture();
      setCapturingKind(null);
      setCapturePaused(false);
      setCaptureError(error instanceof Error ? error.message : "Could not start screen sharing. Check browser permissions and try again.");
    }
  };

  const togglePauseCapture = () => {
    if (!captureStreamRef.current) return;
    const nextPaused = !capturePaused;
    const now = Date.now();
    for (const track of captureStreamRef.current.getTracks()) track.enabled = !nextPaused;
    if (nextPaused) {
      capturePausedRef.current = true;
      capturePausedAtRef.current = now;
      stopSpeech();
      setCapturePaused(true);
      setAudioMessage("Paused: no new frames or speech segments are being added by OpenCrew.");
      return;
    }
    capturePausedTotalRef.current += now - capturePausedAtRef.current;
    capturePausedRef.current = false;
    setCapturePaused(false);
    const audioTrack = captureStreamRef.current.getAudioTracks()[0];
    if (speechEnabled && audioTrack) startSpeechRecognition(audioTrack, captureNowSeconds);
    setAudioMessage(speechEnabled
      ? "Capture resumed. Speech transcription resumes only if the selected share has an audio track and the browser supports it."
      : "Capture resumed. Shared audio remains off.");
  };

  const startLocalAudioTranscription = () => {
    const video = localPreviewRef.current;
    if (!video) return;
    const mediaVideo = video as HTMLVideoElement & { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream };
    const stream = mediaVideo.captureStream?.() ?? mediaVideo.mozCaptureStream?.();
    const audioTrack = stream?.getAudioTracks()[0];
    if (!audioTrack) {
      setAudioMessage("The browser did not expose an audio track from this local video. Upload captions or paste a transcript instead.");
      return;
    }
    const started = startSpeechRecognition(audioTrack, () => video.currentTime || 0, stream);
    if (started) {
      void video.play().catch(() => setAudioMessage("Press Play on the video preview to transcribe its audio track."));
    }
  };

  const extractLocalFrames = async () => {
    if (!localVideoUrl) return;
    const sourceGeneration = sourceGenerationRef.current;
    const sourceUrl = localVideoUrl;
    setExtracting(true);
    setFeedback("");
    try {
      const result = await sampleLocalVideo(sourceUrl, MAX_ANALYSIS_FRAMES);
      if (sourceGeneration !== sourceGenerationRef.current) return;
      setVideoFrames(result.frames);
      setVideoDuration(result.durationSeconds);
      if (result.embeddedCaptions.length > 0 && uploadedCues.length === 0) {
        setUploadedCues(result.embeddedCaptions);
        setTranscriptSource("uploaded-captions");
        setFeedback(`Extracted ${result.frames.length} local keyframes and found ${result.embeddedCaptions.length} embedded caption cue(s).`);
      } else {
        setFeedback(`Extracted ${result.frames.length} local keyframes. The original video file remains in your browser; only sampled frames and selected text are sent for analysis.`);
      }
    } catch (error) {
      if (sourceGeneration === sourceGenerationRef.current) {
        setCaptureError(error instanceof Error ? error.message : "Could not extract keyframes from this video.");
      }
    } finally {
      if (sourceGeneration === sourceGenerationRef.current) setExtracting(false);
    }
  };

  const importCaptionFile = async (file: File) => {
    if (file.size > 2 * 1024 * 1024) {
      setCaptureError("Caption or transcript files must be 2 MB or smaller.");
      return;
    }
    try {
      const text = await file.text();
      const cues = parseCaptionText(text);
      if (cues.length > 0) {
        setUploadedCues(cues);
        setTranscriptSource("uploaded-captions");
        setFeedback(`Loaded ${cues.length} timecoded cue(s) from ${file.name}.`);
      } else {
        setUploadedCues([]);
        setTranscript(text.slice(0, 80_000));
        setTranscriptSource("pasted-transcript");
        setFeedback(`Loaded transcript text from ${file.name}. It did not contain readable timecoded cues.`);
      }
      setCaptureError("");
    } catch {
      setCaptureError(`Could not read ${file.name}. Try a UTF-8 .vtt, .srt, or .txt file.`);
    }
  };

  const changeYoutubeUrl = (value: string) => {
    if (value !== youtubeUrl) {
      stopCapture();
      clearSourceEvidence();
    }
    setYoutubeUrl(value);
  };

  const changeSocialVideoUrl = (value: string) => {
    if (value !== socialVideoUrl) {
      stopCapture();
      clearSourceEvidence();
    }
    setSocialVideoUrl(value);
  };

  const addNote = () => {
    const text = noteDraft.trim();
    if (!text) return;
    const previewTime = localPreviewRef.current?.currentTime;
    const timestampSeconds = mode === "live" || videoSourceMode !== "local"
      ? captureNowSeconds()
      : Number.isFinite(previewTime) ? previewTime! : undefined;
    setNotes((previous) => [...previous, { timestampSeconds, text: text.slice(0, 2_000) }].slice(-100));
    setNoteDraft("");
  };

  const currentFrames = mode === "live" || videoSourceMode !== "local"
    ? capturedFrames
    : videoFrames;
  const currentCapturedCount = mode === "live" || videoSourceMode !== "local"
    ? capturedFrames.length
    : videoFrames.length;
  const youtubeVideoId = youtubeIdFromUrl(youtubeUrl);
  const safeSocialVideoUrl = useMemo(() => {
    try {
      return normalizeSocialVideoSourceUrl(socialVideoUrl);
    } catch {
      return "";
    }
  }, [socialVideoUrl]);
  const currentAgent = plannerAgents.find((agent) => agent.id === agentId);

  const submitLearning = async () => {
    if (!goal.trim() || !agentId) return;
    setProcessing(true);
    setCaptureError("");
    setFeedback("");
    try {
      const sourceKind = mode === "live"
        ? "live-demo"
        : videoSourceMode === "youtube"
          ? "youtube"
          : videoSourceMode === "social"
            ? "social-video"
            : "local-video";
      const shouldSendFrames = visionMode !== "none";
      const selectedFrames = shouldSendFrames
        ? selectRepresentativeFrames(currentFrames, MAX_ANALYSIS_FRAMES)
        : [];
      const cues = [...uploadedCues, ...speechCues].slice(0, 1_200);
      const hasBothCaptionSources = (uploadedCues.length > 0 && speechCues.length > 0) ||
        (cues.length > 0 && Boolean(transcript.trim()));
      const effectiveTranscriptSource = hasBothCaptionSources
        ? "mixed"
        : uploadedCues.length > 0
          ? "uploaded-captions"
          : speechCues.length > 0
            ? "browser-speech"
            : transcriptSource;
      const source: {
        kind: "local-video" | "youtube" | "social-video" | "live-demo";
        title?: string;
        sourceName?: string;
        url?: string;
        expectedChannel?: string;
        durationSeconds?: number;
        capturedFrameCount?: number;
        startedAt?: string;
        endedAt?: string;
      } = {
        kind: sourceKind,
        capturedFrameCount: currentCapturedCount,
      };
      if (sourceKind === "local-video") {
        source.title = localFile?.name;
        source.sourceName = localFile?.name;
        source.durationSeconds = videoDuration || undefined;
      } else if (sourceKind === "youtube") {
        if (!youtubeVideoId) throw new Error("Enter a valid YouTube video link before learning from it.");
        source.url = youtubeUrl.trim();
        source.expectedChannel = expectedChannel.trim() || undefined;
      } else if (sourceKind === "social-video") {
        source.url = normalizeSocialVideoSourceUrl(socialVideoUrl);
        const host = new URL(source.url).hostname;
        source.title = `Social video · ${host}`;
        source.sourceName = host;
      } else {
        source.title = "Live desktop demonstration";
        source.startedAt = capturedFrames[0]?.capturedAt;
        source.endedAt = capturedFrames.at(-1)?.capturedAt;
        source.durationSeconds = captureElapsed || undefined;
      }
      const draft = await store.request<SkillDraft>({
        type: "skill.learn",
        goal: goal.trim(),
        targetApps,
        agentId,
        visionMode,
        source,
        frames: selectedFrames,
        captions: cues,
        transcript: transcript.trim() || undefined,
        transcriptSource: effectiveTranscriptSource,
        notes,
      });
      clearTeachSession();
      onDraft(draft);
      onClose();
    } catch (error) {
      setCaptureError(error instanceof Error ? error.message : "Could not create a skill draft from this learning session.");
    } finally {
      setProcessing(false);
    }
  };

  const closeModal = () => {
    if (processing) return;
    clearTeachSession();
    onClose();
  };

  const switchMode = (next: TeachMode) => {
    if (next === mode) return;
    stopCapture();
    setMode(next);
    clearSourceEvidence();
  };

  return (
    <Modal open={open} onClose={closeModal} title="Teach a Skill" width="max-w-4xl">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => switchMode("video")}
            className={cx("inline-flex h-9 items-center gap-2 rounded-xl border px-3 text-xs font-medium transition-colors", mode === "video" ? "border-[var(--color-accent)]/45 bg-[var(--color-accent)]/15 text-ink-100" : "border-[var(--line-subtle)] bg-[var(--chip-bg)] text-ink-400 hover:text-ink-100")}
          >
            <Video size={14} /> Learn from video
          </button>
          <button
            type="button"
            onClick={() => switchMode("live")}
            className={cx("inline-flex h-9 items-center gap-2 rounded-xl border px-3 text-xs font-medium transition-colors", mode === "live" ? "border-[var(--color-accent)]/45 bg-[var(--color-accent)]/15 text-ink-100" : "border-[var(--line-subtle)] bg-[var(--chip-bg)] text-ink-400 hover:text-ink-100")}
          >
            <Monitor size={14} /> PC / screen demo
          </button>
          <span className="ml-auto text-[10.5px] text-ink-500">Draft only · nothing is saved or assigned until review</span>
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          <div className="space-y-2">
            <label className="block text-xs font-medium text-ink-300" htmlFor="teach-goal">What reusable skill should this teach?</label>
            <Textarea id="teach-goal" rows={2} value={goal} onChange={(event) => setGoal(event.target.value)} placeholder={SKILL_GOAL_EXAMPLE} className="text-xs" />
          </div>
          <div className="space-y-2">
            <label className="block text-xs font-medium text-ink-300" htmlFor="teach-planner">Planner teammate</label>
            <Select id="teach-planner" value={agentId} onChange={(event) => setAgentId(event.target.value)} className="w-full" disabled={plannerAgents.length === 0}>
              {plannerAgents.length === 0
                ? <option value="">No available planner teammate</option>
                : plannerAgents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name} · {agent.provider} / {agent.model}</option>)}
            </Select>
            <p className="text-[10.5px] leading-relaxed text-ink-500">The selected teammate's provider receives the text evidence and visual descriptions to draft the skill. It does not receive raw frames from this page.</p>
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-[10.5px] font-medium text-ink-400">Apps or tools to consider (not proof they are installed or connected)</div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_APPS.map((app) => {
              const active = targetApps.includes(app);
              return <button key={app} type="button" onClick={() => toggleApp(app)} className={cx("h-6 rounded-full border px-2 text-[10.5px]", active ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200" : "border-[var(--line-subtle)] bg-[var(--chip-bg)] text-ink-500 hover:text-ink-200")}>{active ? "✓ " : "+ "}{app}</button>;
            })}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--line-subtle)] bg-[var(--chip-bg)] p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-ink-100">Visual analysis</div>
            <Select aria-label="Visual analysis mode" value={visionMode} onChange={(event) => setVisionMode(event.target.value as SkillLearningVisionMode)} className="h-8 text-xs">
              <option value="local-oss">Local Ollama · {copilotStatus?.localVisionModel ?? "Qwen3-VL"}</option>
              <option value="cloud-roboflow" disabled={!copilotStatus?.roboflowConfigured}>Cloud Roboflow · {copilotStatus?.roboflowVisionModel ?? "not configured"}</option>
              <option value="none">Skip visual analysis</option>
            </Select>
          </div>
          <p className="text-[10.5px] leading-relaxed text-ink-400">
            {visionMode === "local-oss"
              ? "Selected keyframes are sent to the local Ollama endpoint configured on the OpenCrew server. Ollama and its vision model must already be running/installed; OpenCrew will not download one."
              : visionMode === "cloud-roboflow"
                ? "Selected keyframes are sent to the server-configured Roboflow cloud vision service. This is an explicit cloud-processing choice."
                : "No keyframes are sent for visual interpretation. A draft can use captions, transcript, and notes only; captured-frame counts remain as provenance."}
          </p>
          {statusError && <p className="mt-1 text-[10.5px] text-amber-300">Could not verify server vision availability: {statusError}</p>}
        </div>

        {mode === "video" ? (
          <div className="space-y-3 rounded-2xl border border-sky-400/20 bg-sky-500/[0.035] p-3">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => { if (videoSourceMode !== "local") { stopCapture(); clearSourceEvidence(); setVideoSourceMode("local"); } }} className={cx("inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px]", videoSourceMode === "local" ? "border-sky-400/40 bg-sky-500/15 text-sky-100" : "border-[var(--line-subtle)] bg-[var(--chip-bg)] text-ink-400")}>Local video</button>
              <button type="button" onClick={() => { if (videoSourceMode !== "youtube") { stopCapture(); clearSourceEvidence(); setVideoSourceMode("youtube"); } }} className={cx("inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px]", videoSourceMode === "youtube" ? "border-sky-400/40 bg-sky-500/15 text-sky-100" : "border-[var(--line-subtle)] bg-[var(--chip-bg)] text-ink-400")}>YouTube</button>
              <button type="button" onClick={() => { if (videoSourceMode !== "social") { stopCapture(); clearSourceEvidence(); setVideoSourceMode("social"); } }} className={cx("inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[11px]", videoSourceMode === "social" ? "border-sky-400/40 bg-sky-500/15 text-sky-100" : "border-[var(--line-subtle)] bg-[var(--chip-bg)] text-ink-400")}>Social video</button>
            </div>

            {videoSourceMode === "local" ? (
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-ink-300" htmlFor="teach-local-video">Choose a local video</label>
                  <Input id="teach-local-video" type="file" accept="video/*,.mp4,.webm,.mov,.m4v,.mkv" className="h-auto py-2 text-xs" onChange={(event) => {
                    const selected = event.target.files?.[0] ?? null;
                    setLocalFile(selected);
                    clearSourceEvidence();
                    setVideoDuration(0);
                    if (selected) setFeedback(`${selected.name} stays in this browser; OpenCrew samples still frames instead of uploading the full video.`);
                    event.currentTarget.value = "";
                  }} />
                  {localFile && <div className="mt-1 text-[10.5px] text-ink-500">{localFile.name} · {formatFileSize(localFile.size)}{videoDuration ? ` · ${formatTime(videoDuration)}` : ""}</div>}
                </div>
                {localVideoUrl && (
                  <div className="grid gap-2 sm:grid-cols-[1.2fr_1fr]">
                    <video ref={localPreviewRef} src={localVideoUrl} controls playsInline className="max-h-56 w-full rounded-xl border border-[var(--line-subtle)] bg-black" onLoadedMetadata={(event) => setVideoDuration(event.currentTarget.duration || 0)} />
                    <div className="space-y-2 rounded-xl border border-[var(--line-subtle)] bg-black/10 p-2.5">
                      <Button size="sm" variant="secondary" onClick={() => void extractLocalFrames()} disabled={extracting} className="w-full">
                        {extracting ? <LoaderCircle size={13} className="animate-spin" /> : <Camera size={13} />}
                        {extracting ? "Extracting keyframes…" : `Extract local keyframes${videoFrames.length ? ` (${videoFrames.length})` : ""}`}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={startLocalAudioTranscription} className="w-full">
                        <Volume2 size={13} /> Transcribe video audio (if supported)
                      </Button>
                      <p className="text-[10px] leading-relaxed text-ink-500">Audio is not sent by default. Starting speech recognition is a separate opt-in and may use your browser's configured recognition service.</p>
                    </div>
                  </div>
                )}
                {videoFrames.length > 0 && <div className="text-[10.5px] text-emerald-300">{videoFrames.length} keyframes sampled locally, with source-video timestamps.</div>}
              </div>
              ) : videoSourceMode === "youtube" ? (
              <div className="space-y-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-ink-300" htmlFor="teach-youtube-url">YouTube video URL</label>
                    <Input id="teach-youtube-url" type="url" value={youtubeUrl} onChange={(event) => changeYoutubeUrl(event.target.value)} placeholder="https://www.youtube.com/watch?v=…" className="text-xs" />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-ink-300" htmlFor="teach-youtube-channel">Expected channel (optional)</label>
                    <Input id="teach-youtube-channel" value={expectedChannel} onChange={(event) => setExpectedChannel(event.target.value)} placeholder="Channel name, @handle, or channel URL" className="text-xs" />
                  </div>
                </div>
                <p className="text-[10.5px] leading-relaxed text-ink-500">Paste the exact video link. OpenCrew will try to read public channel metadata and captions. To learn from the visuals, play the embedded video and explicitly share this tab/screen below; channel hints are checked against available metadata and surfaced for review.</p>
                {youtubeVideoId && (
                  <div className="grid gap-3 sm:grid-cols-[1.2fr_1fr]">
                    <iframe
                      title="YouTube learning source preview"
                      src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(youtubeVideoId)}?rel=0&playsinline=1`}
                      className="aspect-video w-full rounded-xl border border-[var(--line-subtle)] bg-black"
                      referrerPolicy="strict-origin-when-cross-origin"
                      allow="encrypted-media; picture-in-picture; fullscreen"
                      allowFullScreen
                    />
                    <div className="space-y-2 rounded-xl border border-[var(--line-subtle)] bg-black/10 p-2.5">
                      <Button size="sm" variant="secondary" onClick={() => void startScreenCapture("youtube")} disabled={Boolean(capturingKind) || !goal.trim() || capturedFrames.length > 0} className="w-full">
                        <Camera size={13} /> {capturingKind === "youtube" ? captureStarting ? "Choose a tab/screen…" : "Sampling shared tab…" : "Share tab/screen to sample visuals"}
                      </Button>
                      <label className="inline-flex cursor-pointer items-start gap-1.5 text-[10px] leading-relaxed text-ink-400">
                        <input type="checkbox" checked={speechEnabled} onChange={(event) => setSpeechEnabled(event.target.checked)} disabled={Boolean(capturingKind)} className="mt-0.5 accent-[var(--color-accent)]" />
                        <span>Request shared tab audio and browser speech recognition if available</span>
                      </label>
                      <p className="text-[10px] leading-relaxed text-ink-500">Choose the tab playing this video in the browser's sharing picker. Shared screen/audio are sampled only while this session is active. Video timecodes are capture-relative, not verified playback time.</p>
                      {capturedFrames.length > 0 && <div className="text-[10.5px] text-emerald-300">{capturedFrames.length} frames captured · up to {Math.min(MAX_ANALYSIS_FRAMES, capturedFrames.length)} will be sent for visual analysis.</div>}
                      {capturedFrames.length > 0 && !capturingKind && <Button size="sm" variant="ghost" onClick={clearSourceEvidence} className="w-full"><Trash2 size={12} /> Discard captured sample</Button>}
                    </div>
                  </div>
                )}
                {capturingKind === "youtube" && (captureStarting
                  ? <CaptureStartingControls onCancel={stopCapture} />
                  : <CaptureControls count={capturedFrames.length} elapsed={captureElapsed} paused={capturePaused} onPause={togglePauseCapture} onStop={stopCapture} />)}
              </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-ink-300" htmlFor="teach-social-video-url">Social-media video URL</label>
                    <Input id="teach-social-video-url" type="url" value={socialVideoUrl} onChange={(event) => changeSocialVideoUrl(event.target.value)} placeholder="https://www.instagram.com/reel/…" className="text-xs" />
                    {safeSocialVideoUrl && <a href={safeSocialVideoUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block break-all text-[10.5px] text-sky-300 underline underline-offset-2">Open video link in a new tab</a>}
                    {socialVideoUrl.trim() && !safeSocialVideoUrl && <p className="mt-1 text-[10px] text-amber-300">Use a valid HTTPS link without login credentials.</p>}
                  </div>
                  <div className="space-y-2 rounded-xl border border-[var(--line-subtle)] bg-black/10 p-2.5">
                    <p className="text-[10.5px] leading-relaxed text-ink-400">Open and play the post in another browser tab, then choose that tab or screen in the share picker. OpenCrew does not fetch social-platform video, metadata, or captions; access depends on what you can open yourself. Add a subtitle file or transcript below, or opt in to speech recognition from shared audio.</p>
                    <Button size="sm" variant="secondary" onClick={() => void startScreenCapture("social")} disabled={!safeSocialVideoUrl || Boolean(capturingKind) || !goal.trim() || capturedFrames.length > 0} className="w-full">
                      <Camera size={13} /> {capturingKind === "social" ? captureStarting ? "Choose a tab/screen…" : "Sampling shared tab…" : "Share tab/screen to sample visuals"}
                    </Button>
                    <label className="inline-flex cursor-pointer items-start gap-1.5 text-[10px] leading-relaxed text-ink-400">
                      <input type="checkbox" checked={speechEnabled} onChange={(event) => setSpeechEnabled(event.target.checked)} disabled={Boolean(capturingKind)} className="mt-0.5 accent-[var(--color-accent)]" />
                      <span>Request shared tab audio and browser speech recognition if available</span>
                    </label>
                    <p className="text-[10px] leading-relaxed text-ink-500">Choose the tab playing the video. Capture samples are still images with capture-relative timestamps; spoken audio is transcribed only if the browser supports the opt-in feature.</p>
                    {capturedFrames.length > 0 && <div className="text-[10.5px] text-emerald-300">{capturedFrames.length} frames captured · up to {Math.min(MAX_ANALYSIS_FRAMES, capturedFrames.length)} will be sent for visual analysis.</div>}
                    {capturedFrames.length > 0 && !capturingKind && <Button size="sm" variant="ghost" onClick={clearSourceEvidence} className="w-full"><Trash2 size={12} /> Discard captured sample</Button>}
                  </div>
                  {capturingKind === "social" && (captureStarting
                    ? <CaptureStartingControls onCancel={stopCapture} />
                    : <CaptureControls count={capturedFrames.length} elapsed={captureElapsed} paused={capturePaused} onPause={togglePauseCapture} onStop={stopCapture} />)}
                </div>
              )}
          </div>
        ) : (
          <div className="space-y-3 rounded-2xl border border-violet-400/20 bg-violet-500/[0.035] p-3">
            <div className="flex items-start gap-2">
              <Monitor size={15} className="mt-0.5 text-violet-300" />
              <div>
                <div className="text-xs font-semibold text-ink-100">Opt-in PC / screen demonstration capture</div>
                <p className="mt-0.5 text-[10.5px] leading-relaxed text-ink-400">You choose the screen or tab in the browser/OS picker. OpenCrew samples JPEG frames locally every ~1.5 seconds for up to 3 minutes; it does not save a video recording. The cursor is included only if your platform exposes it in shared frames.</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!capturingKind ? (
                <Button size="sm" variant="primary" onClick={() => void startScreenCapture("live")} disabled={!goal.trim() || capturedFrames.length > 0}>
                  <Play size={13} /> {capturedFrames.length > 0 ? "Discard prior session to restart" : "Start screen capture"}
                </Button>
              ) : captureStarting ? (
                <CaptureStartingControls onCancel={stopCapture} />
              ) : (
                <CaptureControls count={capturedFrames.length} elapsed={captureElapsed} paused={capturePaused} onPause={togglePauseCapture} onStop={stopCapture} />
              )}
              <label className="inline-flex cursor-pointer items-start gap-1.5 text-[10.5px] leading-relaxed text-ink-400">
                <input type="checkbox" checked={speechEnabled} onChange={(event) => setSpeechEnabled(event.target.checked)} disabled={Boolean(capturingKind)} className="mt-0.5 accent-[var(--color-accent)]" />
                <span>Request tab/system audio and browser speech recognition if available</span>
              </label>
            </div>
            <div className={cx("space-y-2 rounded-lg border border-[var(--line-subtle)] bg-black/10 p-2 text-[10.5px]", capturingKind !== "live" && "hidden")}>
              <div className="flex items-center gap-1.5 text-ink-300"><Clock3 size={12} /> {formatTime(captureElapsed)} · {capturedFrames.length}/{MAX_CAPTURE_FRAMES} samples</div>
              <p className="text-[10px] leading-relaxed text-ink-500">No raw keystrokes or typed characters are captured. You can mark steps below or narrate them into the optional audio track. Avoid passwords, personal data, or other private content.</p>
            </div>
            {capturedFrames.length > 0 && <div className="text-[10.5px] text-emerald-300">{capturedFrames.length} sampled screen frame(s); up to {Math.min(MAX_ANALYSIS_FRAMES, capturedFrames.length)} will be sent for visual analysis.</div>}
          </div>
        )}

        {captureStream && (
          <div className="space-y-1.5 rounded-xl border border-[var(--line-subtle)] bg-[var(--chip-bg)] p-2.5">
            <div className="flex items-center gap-1.5 text-[10.5px] font-medium text-ink-300"><Monitor size={12} /> Shared screen/tab preview · {capturePaused ? "paused" : "capturing"}</div>
            <video ref={capturePreviewRef} muted autoPlay playsInline className="max-h-56 w-full rounded-lg border border-[var(--line-subtle)] bg-black" />
            <p className="text-[10px] leading-relaxed text-ink-500">Check that the selected source shows the intended demonstration before creating a draft. OpenCrew samples still frames only; no video file is saved.</p>
          </div>
        )}

        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-[var(--line-subtle)] bg-[var(--chip-bg)] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-ink-200"><Captions size={13} /> Captions or transcript</div>
              <Button size="sm" variant="ghost" onClick={() => captionInputRef.current?.click()}><Upload size={12} /> Add .vtt / .srt / .txt</Button>
              <input ref={captionInputRef} type="file" accept=".vtt,.srt,.txt,text/vtt,text/plain" className="hidden" onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importCaptionFile(file);
                event.currentTarget.value = "";
              }} />
            </div>
            <Textarea rows={4} value={transcript} onChange={(event) => { setTranscript(event.target.value.slice(0, 80_000)); setTranscriptSource("pasted-transcript"); }} placeholder="Paste a transcript or subtitles here. If no captions/transcript are supplied or available, spoken content is not analyzed." className="text-xs" />
            {uploadedCues.length > 0 && <p className="text-[10px] text-emerald-300">{uploadedCues.length} timecoded caption cue(s) loaded.</p>}
            <p className="text-[10px] leading-relaxed text-ink-500">{audioMessage || (videoSourceMode === "youtube"
              ? "Public YouTube captions are attempted at analysis time. Speech is not inferred from silent frames."
              : videoSourceMode === "social"
                ? "Social-platform captions are not fetched; upload/paste them or enable speech recognition for shared audio. Speech is not inferred from silent frames."
                : "Embedded captions may be read from local video. Speech transcription is opt-in and browser-dependent; silent frames do not reveal narration.")}</p>
          </div>

          <div className="space-y-2 rounded-xl border border-[var(--line-subtle)] bg-[var(--chip-bg)] p-3">
            <div className="flex items-center gap-1.5 text-xs font-medium text-ink-200"><FileText size={13} /> Step notes</div>
            <div className="flex gap-2">
              <Input value={noteDraft} onChange={(event) => setNoteDraft(event.target.value)} placeholder="Mark an observed step or decision…" className="h-8 text-xs" onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addNote(); } }} />
              <Button size="sm" variant="secondary" onClick={addNote} disabled={!noteDraft.trim()} aria-label="Add timestamped step note"><Plus size={13} /></Button>
            </div>
            {notes.length > 0 ? (
              <ul className="max-h-28 space-y-1 overflow-y-auto">
                {notes.map((note, index) => <li key={`${index}-${note.text}`} className="flex items-start gap-1.5 text-[10px] leading-relaxed text-ink-300"><span className="shrink-0 font-mono text-sky-300">{note.timestampSeconds === undefined ? "—" : formatTime(note.timestampSeconds)}</span><span className="min-w-0 flex-1">{note.text}</span><button type="button" title="Remove note" onClick={() => setNotes((previous) => previous.filter((_, itemIndex) => itemIndex !== index))} className="text-ink-500 hover:text-rose-300"><Trash2 size={11} /></button></li>)}
              </ul>
            ) : <p className="text-[10px] text-ink-500">Notes become reviewable text evidence; they do not save the draft.</p>}
          </div>
        </div>

        {speechCues.length > 0 && <div className="rounded-lg border border-emerald-400/20 bg-emerald-500/5 px-2.5 py-2 text-[10.5px] text-emerald-100">Speech recognition captured {speechCues.length} timecoded segment(s). Review/edit the skill draft; this transcript can contain mistakes.</div>}

        {feedback && <div className="rounded-lg border border-sky-400/20 bg-sky-500/5 px-2.5 py-2 text-[10.5px] leading-relaxed text-sky-100">{feedback}</div>}
        {captureError && <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-400/25 bg-rose-500/5 px-2.5 py-2 text-[10.5px] leading-relaxed text-rose-200"><AlertTriangle size={13} className="mt-0.5 shrink-0" />{captureError}</div>}

        <div className="rounded-lg border border-amber-400/20 bg-amber-500/5 p-2.5 text-[10px] leading-relaxed text-amber-100/80">
          <div className="mb-1 flex items-center gap-1.5 font-semibold text-amber-100"><AlertTriangle size={12} /> Privacy and signal limits</div>
          {mode === "live"
            ? "Screen frames and any explicitly enabled shared-audio transcript are sent only when you create the draft. No raw keystrokes or typed characters are captured; visible text on shared screens may be read by visual analysis. Pause/stop or discard at any time."
            : videoSourceMode === "social"
              ? "Social videos are not downloaded or fetched by OpenCrew. You explicitly choose the tab/screen to sample; only selected still frames, captions/transcript, and notes are sent for draft creation. Media is not saved or assigned automatically, and platform metadata/captions are not integrated."
              : "A local video file is sampled in the browser; it is not uploaded as a full video. YouTube visuals require you to select a tab/screen share. Only selected still frames, captions/transcript, and notes are sent for draft creation. No media is saved or assigned automatically."}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line-subtle)] pt-3">
          <div className="text-[10.5px] text-ink-500">{currentAgent ? `Planner: ${currentAgent.provider} / ${currentAgent.model}` : "No planner selected"} · {currentCapturedCount} frame(s) captured · {uploadedCues.length + speechCues.length} caption/speech cue(s)</div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={closeModal} disabled={processing}>Cancel</Button>
            {mode === "live" && capturedFrames.length > 0 && !capturingKind && <Button variant="ghost" onClick={clearSourceEvidence}>Discard session</Button>}
            <Button variant="primary" onClick={() => void submitLearning()} disabled={!goal.trim() || !agentId || processing || extracting || Boolean(capturingKind)}>
              {processing ? <><LoaderCircle size={13} className="animate-spin" /> Analyzing evidence…</> : <><Sparkles size={13} /> Create draft for review</>}
            </Button>
          </div>
        </div>
        {processing && <p className="text-right text-[10px] text-ink-500">Vision analysis may take several minutes for multiple keyframes. The result will open in the review step; it is not saved yet.</p>}
      </div>
      <video ref={captureVideoRef} muted autoPlay playsInline className="hidden" />
    </Modal>
  );
}

function CaptureStartingControls({ onCancel }: { onCancel: () => void }) {
  return (
    <div className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-amber-400/25 bg-amber-500/5 px-2 py-1.5">
      <span className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-amber-100"><LoaderCircle size={12} className="animate-spin" />Waiting for screen/tab selection</span>
      <Button size="sm" variant="ghost" onClick={onCancel}>Cancel request</Button>
    </div>
  );
}

function CaptureControls({
  count,
  elapsed,
  paused,
  onPause,
  onStop,
}: {
  count: number;
  elapsed: number;
  paused: boolean;
  onPause: () => void;
  onStop: () => void;
}) {
  return (
    <div className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-rose-400/25 bg-rose-500/5 px-2 py-1.5">
      <span className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-rose-200"><span className="h-2 w-2 animate-pulse rounded-full bg-rose-400" />{paused ? "Paused" : "Learning live"} · {formatShortTime(elapsed)} · {count} frames</span>
      <Button size="sm" variant="secondary" onClick={onPause}>{paused ? <Play size={12} /> : <Pause size={12} />}{paused ? "Resume" : "Pause"}</Button>
      <Button size="sm" variant="danger" onClick={onStop}><Square size={11} /> Stop</Button>
    </div>
  );
}

function formatShortTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

function youtubeIdFromUrl(value: string): string {
  try {
    const url = new URL(value.trim());
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    if (url.username || url.password) return "";
    let id = "";
    if (host === "youtu.be") id = url.pathname.split("/").filter(Boolean)[0] ?? "";
    else if (["youtube.com", "m.youtube.com", "music.youtube.com"].includes(host)) {
      if (url.pathname === "/watch") id = url.searchParams.get("v") ?? "";
      else {
        const parts = url.pathname.split("/").filter(Boolean);
        if (["shorts", "embed", "live", "v"].includes(parts[0] ?? "")) id = parts[1] ?? "";
      }
    }
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : "";
  } catch {
    return "";
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1_024) return `${bytes} B`;
  if (bytes < 1_048_576) return `${(bytes / 1_024).toFixed(1)} KB`;
  return `${(bytes / 1_048_576).toFixed(1)} MB`;
}
