import type { SkillLearningCue, SkillLearningFrame } from "@opencrew/contracts";

const MAX_CLIENT_FRAMES = 24;
const MAX_CAPTION_CUES = 1_200;
const MAX_CAPTION_CHARS = 80_000;

export function parseCaptionText(value: string): SkillLearningCue[] {
  const text = value.replace(/^\uFEFF/, "").replace(/\r/g, "").trim();
  if (!text) return [];
  const lines = text.split("\n");
  const cues: SkillLearningCue[] = [];
  const timestamp = /(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{1,3})\s*-->\s*(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{1,3})/;
  let charCount = 0;
  for (let index = 0; index < lines.length; index += 1) {
    const match = timestamp.exec(lines[index] ?? "");
    if (!match) continue;
    const timestampSeconds = (Number(match[1] ?? 0) * 3_600) + (Number(match[2]) * 60) + Number(match[3]) + Number(`0.${match[4]}`);
    const body: string[] = [];
    for (index += 1; index < lines.length && lines[index]!.trim(); index += 1) body.push(lines[index]!);
    const cueText = decodeEntities(body.join(" ").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim().slice(0, 1_000);
    if (!cueText) continue;
    if (cues.length >= MAX_CAPTION_CUES || charCount + cueText.length > MAX_CAPTION_CHARS) break;
    cues.push({ timestampSeconds, text: cueText });
    charCount += cueText.length;
  }
  return cues;
}

function decodeEntities(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

export async function sampleLocalVideo(
  fileUrl: string,
  maximumFrames = MAX_CLIENT_FRAMES,
): Promise<{ frames: SkillLearningFrame[]; durationSeconds: number; embeddedCaptions: SkillLearningCue[] }> {
  const video = document.createElement("video");
  video.preload = "auto";
  video.muted = true;
  video.playsInline = true;
  video.src = fileUrl;
  try {
    await waitForVideoMetadata(video);
    const durationSeconds = Number.isFinite(video.duration) ? video.duration : 0;
    if (!durationSeconds || durationSeconds <= 0) throw new Error("This video has no readable duration or is not supported by this browser.");
    const embeddedCaptions = readEmbeddedCaptions(video);
    const frameCount = Math.min(MAX_CLIENT_FRAMES, Math.max(1, Math.min(maximumFrames, Math.ceil(durationSeconds / 4))));
    const times = Array.from({ length: frameCount }, (_, index) => {
      const sample = durationSeconds * (index + 0.5) / frameCount;
      return Math.min(Math.max(0, durationSeconds - 0.05), sample);
    });
    const frames: SkillLearningFrame[] = [];
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("This browser could not create a local video frame canvas.");
    for (const timestampSeconds of times) {
      await seekVideo(video, timestampSeconds);
      const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      frames.push({
        dataUrl: canvas.toDataURL("image/jpeg", 0.48),
        timestampSeconds,
        capturedAt: new Date().toISOString(),
      });
    }
    return { frames, durationSeconds, embeddedCaptions };
  } finally {
    video.removeAttribute("src");
    video.load();
  }
}

export function selectRepresentativeFrames(frames: SkillLearningFrame[], maximum = MAX_CLIENT_FRAMES): SkillLearningFrame[] {
  if (frames.length <= maximum) return frames;
  if (maximum <= 1) return [frames[0]!];
  return Array.from({ length: maximum }, (_, index) => frames[Math.round(index * (frames.length - 1) / (maximum - 1))]!).filter(Boolean);
}

function waitForVideoMetadata(video: HTMLVideoElement): Promise<void> {
  if (video.readyState >= HTMLMediaElement.HAVE_METADATA) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const onReady = () => { cleanup(); resolve(); };
    const onError = () => { cleanup(); reject(new Error("Could not load video metadata. Try another file format or a browser-supported codec.")); };
    const cleanup = () => {
      video.removeEventListener("loadedmetadata", onReady);
      video.removeEventListener("error", onError);
    };
    video.addEventListener("loadedmetadata", onReady, { once: true });
    video.addEventListener("error", onError, { once: true });
    video.load();
  });
}

function seekVideo(video: HTMLVideoElement, seconds: number): Promise<void> {
  if (Math.abs(video.currentTime - seconds) < 0.02 && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => { cleanup(); reject(new Error("Timed out seeking the local video to a sample frame.")); }, 15_000);
    const onSeeked = () => { cleanup(); resolve(); };
    const onError = () => { cleanup(); reject(new Error("The browser could not decode a requested video frame.")); };
    const cleanup = () => {
      window.clearTimeout(timeout);
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
    };
    video.addEventListener("seeked", onSeeked, { once: true });
    video.addEventListener("error", onError, { once: true });
    video.currentTime = seconds;
  });
}

function readEmbeddedCaptions(video: HTMLVideoElement): SkillLearningCue[] {
  const tracks = Array.from(video.textTracks ?? []);
  const previousModes = tracks.map((track) => track.mode);
  const cues: SkillLearningCue[] = [];
  try {
    for (const track of tracks) {
      track.mode = "hidden";
      for (const cue of Array.from(track.cues ?? [])) {
        const text = "text" in cue ? String((cue as VTTCue).text ?? "") : "";
        if (text.trim()) cues.push({ timestampSeconds: cue.startTime, text: text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() });
      }
    }
  } catch {
    // Some browser decoders expose the text-track list but not its cue payloads.
  } finally {
    tracks.forEach((track, index) => { track.mode = previousModes[index] ?? "disabled"; });
  }
  return cues.slice(0, MAX_CAPTION_CUES);
}
