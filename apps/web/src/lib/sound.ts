// Web Audio sound cues + desktop notifications matching Settings > Notifications & Voice.

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) audioCtx = new Ctor();
  if (audioCtx.state === "suspended") void audioCtx.resume().catch(() => undefined);
  return audioCtx;
}

export function playTone(kind: "classic" | "chime" | "subtle" | "off"): void {
  if (kind === "off") return;
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const notes =
    kind === "classic"
      ? [
          { freq: 587.33, start: 0, dur: 0.14, gain: 0.08 },
          { freq: 880, start: 0.11, dur: 0.22, gain: 0.09 },
        ]
      : kind === "chime"
        ? [
            { freq: 523.25, start: 0, dur: 0.14, gain: 0.06 },
            { freq: 659.25, start: 0.09, dur: 0.16, gain: 0.06 },
            { freq: 783.99, start: 0.18, dur: 0.25, gain: 0.07 },
          ]
        : [{ freq: 740, start: 0, dur: 0.045, gain: 0.03 }];

  for (const note of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(note.freq, now + note.start);
    gain.gain.setValueAtTime(0.001, now + note.start);
    gain.gain.exponentialRampToValueAtTime(note.gain, now + note.start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + note.start);
    osc.stop(now + note.start + note.dur + 0.02);
  }
}

export function sendBrowserNotification(title: string, body?: string): boolean {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (Notification.permission === "granted") {
    new Notification(title, { body });
    return true;
  }
  if (Notification.permission === "default") {
    void Notification.requestPermission().then((perm) => {
      if (perm === "granted") new Notification(title, { body });
    });
  }
  return false;
}

export function speakReply(text: string, options: { voiceName?: string; rate?: number } = {}): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const clean = text.replace(/```[\s\S]*?```/g, "code block").replace(/[#*`_]/g, "").slice(0, 800);
  if (!clean.trim()) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(clean);
  utter.rate = options.rate ?? 1;
  if (options.voiceName && options.voiceName !== "default") {
    const match = window.speechSynthesis.getVoices().find((v) => v.name === options.voiceName);
    if (match) utter.voice = match;
  }
  window.speechSynthesis.speak(utter);
}
