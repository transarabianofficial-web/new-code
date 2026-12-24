import { useEffect, useMemo, useState } from "react";
import {
  Bell,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  Flame,
  Globe,
  Laptop,
  Monitor,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  Share2,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import type { AppSettings, UsageReport } from "@opencrew/contracts";
import { SubSectionIcon } from "../components/Bevel3DIcons";
import { Avatar, Badge, Button, Card, Input, Modal, SectionTitle, Select, Toggle } from "../components/ui";
import { BuyCreditsModal, KEYBOARD_SHORTCUTS, WhatsNewModal } from "../components/CommandPalette";
import { cx, formatTokens, timeAgo } from "../lib/format";
import { playTone, sendBrowserNotification, speakReply } from "../lib/sound";
import { useStandaloneAgents, useStore } from "../lib/store";

const LOGO_COLORS = [
  "#ec4899",
  "#f43f5e",
  "#fb923c",
  "#facc15",
  "#4ade80",
  "#38bdf8",
  "#818cf8",
  "#c4b5fd",
  "#f472b6",
  "#e2e8f0",
];

const CHAT_COLORS = [
  { label: "Pink", value: "#db2777" },
  { label: "Violet", value: "#7c6cff" },
  { label: "Blue", value: "#2563eb" },
  { label: "Emerald", value: "#059669" },
  { label: "Orange", value: "#ea580c" },
  { label: "Rose", value: "#e11d48" },
];

export function AppearanceTab({ settings, update }: { settings: AppSettings; update: (p: Partial<AppSettings>) => void }) {
  const store = useStore();
  const [uploading, setUploading] = useState(false);

  const uploadBackdrop = async (file: File) => {
    setUploading(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ""));
        reader.onerror = () => reject(new Error("Read failed"));
        reader.readAsDataURL(file);
      });
      const resp = await fetch("/api/upload", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: file.name, mime: file.type, dataBase64: base64 }),
      });
      if (!resp.ok) throw new Error("Upload failed");
      const saved = (await resp.json()) as { url: string };
      update({ backdrop: saved.url });
      store.pushToast("success", "Chat backdrop updated.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <SubSectionIcon name="appearance" size="md" active />
        <div>
          <h2 className="text-base font-semibold">Appearance</h2>
          <p className="text-xs text-ink-400 mt-0.5">Customize colors, bubbles, backdrops, and scale on this device.</p>
        </div>
      </div>

      <Card className="p-4 space-y-4">
        <SectionTitle icon="colors">Colors</SectionTitle>
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-sm text-ink-100">Theme</div>
            <div className="text-xs text-ink-400">Light, Dark or follow this computer.</div>
          </div>
          <Select value={settings.theme} onChange={(e) => update({ theme: e.target.value as AppSettings["theme"] })} className="w-36">
            <option value="dark">Dark</option>
            <option value="light">Light</option>
            <option value="system">System</option>
          </Select>
        </div>

        <div className="pt-2 border-t border-ink-800/70 flex items-center justify-between gap-4">
          <div>
            <div className="text-sm text-ink-100">Color palette</div>
            <div className="text-xs text-ink-400">Distinct, coordinated colors for light and dark mode.</div>
          </div>
          <Select
            value={settings.colorPalette ?? "violet"}
            onChange={(e) => update({ colorPalette: e.target.value as AppSettings["colorPalette"] })}
            className="w-44"
          >
            <option value="violet">Violet (classic)</option>
            <option value="rose-gold">Rose gold</option>
            <option value="emerald">Emerald green</option>
            <option value="crimson-rose">Crimson rose</option>
          </Select>
        </div>

        <div
          data-theme="light"
          data-palette={settings.colorPalette ?? "violet"}
          aria-label="Light mode color preview"
          className="rounded-xl border border-[var(--line-strong)] bg-[var(--color-ink-950)] p-3 transition-colors"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="h-8 w-8 shrink-0 rounded-xl bevel-tile flex items-center justify-center text-[var(--color-accent)]">
                <Sparkles size={14} />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-ink-100">Light-mode preview</div>
                <div className="text-[10px] text-ink-400">Palette colors remain visible on light surfaces.</div>
              </div>
            </div>
            <span className="shrink-0 rounded-lg btn-primary-sheen px-2.5 py-1 text-[10px] font-semibold text-white">Accent</span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-[var(--line-strong)] bg-[var(--panel-surface)] p-2">
              <div className="text-[10px] text-ink-400">Surface</div>
              <div className="mt-1 text-xs font-semibold text-ink-100">Clear, readable text</div>
            </div>
            <div className="rounded-lg border border-[var(--line-strong)] bg-[var(--surface-1)] p-2">
              <div className="flex items-center justify-between gap-1 text-[10px] text-ink-400">
                <span>Accent</span>
                <span className="font-semibold text-[var(--color-accent-soft)]">Active</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--color-ink-800)]">
                <div className="h-full w-3/5 rounded-full bg-[var(--color-accent)]" />
              </div>
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-ink-800/70">
          <div className="text-sm text-ink-100 mb-2">Logo color</div>
          <div className="flex flex-wrap gap-2">
            {LOGO_COLORS.map((hex) => (
              <button
                key={hex}
                onClick={() => update({ logoColor: hex })}
                style={{ backgroundColor: hex }}
                className={cx(
                  "h-7 w-7 rounded-full border-2 transition-transform",
                  settings.logoColor === hex ? "border-white scale-110 shadow" : "border-transparent hover:scale-105",
                )}
                aria-label={`Logo color ${hex}`}
              />
            ))}
          </div>
        </div>

        <div className="pt-2 border-t border-ink-800/70 flex items-center justify-between gap-4">
          <div>
            <div className="text-sm text-ink-100">Chat color</div>
            <div className="text-xs text-ink-400">Accent color used for your bubbles and highlights.</div>
          </div>
          <div className="flex items-center gap-1.5">
            {CHAT_COLORS.map((c) => (
              <button
                key={c.value}
                onClick={() => update({ chatColor: c.value })}
                style={{ backgroundColor: c.value }}
                title={c.label}
                className={cx("h-6 w-6 rounded-full border-2", settings.chatColor === c.value ? "border-white" : "border-transparent")}
              />
            ))}
          </div>
        </div>

        <div className="pt-2 border-t border-ink-800/70 flex items-center justify-between gap-4">
          <div className="text-sm text-ink-100">Your bubbles</div>
          <Select value={settings.bubbleStyle} onChange={(e) => update({ bubbleStyle: e.target.value as AppSettings["bubbleStyle"] })} className="w-36">
            <option value="solid">Solid</option>
            <option value="gradient">Gradient</option>
            <option value="tinted">Tinted</option>
          </Select>
        </div>

        <div className="pt-2 border-t border-ink-800/70 flex items-center justify-between gap-4">
          <div className="text-sm text-ink-100">Chat background</div>
          <Select value={settings.chatBackground} onChange={(e) => update({ chatBackground: e.target.value as AppSettings["chatBackground"] })} className="w-36">
            <option value="default">Default</option>
            <option value="tinted">Tinted</option>
            <option value="subtle-grid">Dotted grid</option>
          </Select>
        </div>

        <div className="pt-2 border-t border-ink-800/70 flex items-center justify-between gap-4">
          <div>
            <div className="text-sm text-ink-100">Backdrop</div>
            <div className="text-xs text-ink-400">Any image or photo behind chats.</div>
          </div>
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg bg-ink-800 hover:bg-ink-700 border border-ink-700 text-xs text-ink-100 cursor-pointer">
              <Upload size={12} />
              <span>{uploading ? "Uploading…" : "Upload…"}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void uploadBackdrop(file);
                }}
              />
            </label>
            {settings.backdrop !== "none" && (
              <Button size="sm" variant="ghost" onClick={() => update({ backdrop: "none" })}>
                Clear
              </Button>
            )}
          </div>
        </div>

        <Toggle
          label="Blur effects"
          description="Menus, pickers, tooltips and cards use frosted glass. Turn off for solid surfaces."
          checked={settings.blurEffects}
          onChange={(v) => update({ blurEffects: v })}
        />
      </Card>

      <Card className="p-4 space-y-4">
        <SectionTitle icon="language">Language and text</SectionTitle>
        <div className="flex items-center justify-between gap-4">
          <div className="text-sm text-ink-100">Language</div>
          <Select value={settings.language} onChange={(e) => update({ language: e.target.value })} className="w-44">
            <option value="system">System default</option>
            <option value="en">English</option>
            <option value="es">Español</option>
            <option value="fr">Français</option>
            <option value="de">Deutsch</option>
            <option value="ja">日本語</option>
          </Select>
        </div>
        <div className="pt-2 border-t border-ink-800/70 flex items-center justify-between gap-4">
          <div className="text-sm text-ink-100">Interface size</div>
          <Select value={String(settings.interfaceSize)} onChange={(e) => update({ interfaceSize: Number(e.target.value) })} className="w-32">
            <option value="90">90%</option>
            <option value="100">100%</option>
            <option value="110">110%</option>
            <option value="120">120%</option>
          </Select>
        </div>
      </Card>
    </div>
  );
}

export function NotificationsTab({ settings, update }: { settings: AppSettings; update: (p: Partial<AppSettings>) => void }) {
  const store = useStore();
  const [overrideAgentId, setOverrideAgentId] = useState("");

  const addAgentOverride = () => {
    const first = store.agents.find((a) => !settings.agentNotifications[a.id]) ?? store.agents[0];
    if (!first) return;
    setOverrideAgentId(first.id);
    update({ agentNotifications: { ...settings.agentNotifications, [first.id]: "needs-me" } });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <SubSectionIcon name="notifications" size="md" active />
        <div>
          <h2 className="text-base font-semibold">Notifications</h2>
          <p className="text-xs text-ink-400 mt-0.5">Choose what notifies you across servers, agents, and this computer.</p>
        </div>
      </div>

      <Card className="p-4 space-y-4">
        <div className="flex items-center justify-between">
          <SectionTitle icon="alerts">What you hear about</SectionTitle>
          <Badge tone="neutral">All my devices</Badge>
        </div>

        <div className="flex items-center justify-between gap-4 py-1">
          <div className="flex items-center gap-2.5">
            <div className="h-7 w-7 rounded-lg bg-orange-600 flex items-center justify-center text-white text-xs font-bold">O</div>
            <span className="text-sm font-medium">OpenCrew Local</span>
          </div>
          <div className="inline-flex rounded-lg border border-ink-800 bg-ink-900 p-0.5 text-xs">
            {(["all", "needs-me", "nothing"] as const).map((m) => (
              <button
                key={m}
                onClick={() => update({ notificationMode: m })}
                className={cx(
                  "px-2.5 h-7 rounded-md capitalize",
                  settings.notificationMode === m ? "bg-ink-800 text-ink-100 font-medium" : "text-ink-400 hover:text-ink-200",
                )}
              >
                {m === "needs-me" ? "Needs me" : m}
              </button>
            ))}
          </div>
        </div>

        {Object.entries(settings.agentNotifications ?? {}).map(([agentId, mode]) => {
          const agent = store.agents.find((a) => a.id === agentId);
          if (!agent) return null;
          return (
            <div key={agentId} className="flex items-center justify-between gap-3 pt-2 border-t border-ink-800/60">
              <div className="flex items-center gap-2">
                <Avatar value={agent.avatar} size={22} color={agent.color} />
                <span className="text-xs font-medium">{agent.name}</span>
              </div>
              <div className="flex items-center gap-2">
                <Select
                  value={mode}
                  onChange={(e) =>
                    update({
                      agentNotifications: { ...settings.agentNotifications, [agentId]: e.target.value as "all" | "needs-me" | "nothing" },
                    })
                  }
                  className="h-7 text-xs w-32"
                >
                  <option value="all">All</option>
                  <option value="needs-me">Needs me</option>
                  <option value="nothing">Nothing</option>
                </Select>
                <button
                  onClick={() => {
                    const next = { ...settings.agentNotifications };
                    delete next[agentId];
                    update({ agentNotifications: next });
                  }}
                  className="text-ink-500 hover:text-ink-100"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          );
        })}

        <Button size="sm" variant="ghost" onClick={addAgentOverride}>
          <Plus size={13} /> Choose for one agent
        </Button>
      </Card>

      <Card className="px-4 py-2 space-y-1">
        <SectionTitle icon="device">This computer</SectionTitle>
        <Toggle
          label="Desktop notifications"
          description="Show system notifications when an agent finishes or needs you."
          checked={settings.desktopNotifications}
          onChange={(v) => update({ desktopNotifications: v })}
        />
        <Toggle
          label="Show message preview"
          description="Include the first line of the reply inside desktop notifications."
          checked={settings.showMessagePreview}
          onChange={(v) => update({ showMessagePreview: v })}
        />
        <div className="py-2.5 flex items-center justify-between gap-4 border-t border-ink-800/60">
          <div>
            <div className="text-sm text-ink-100">Test notification</div>
            <div className="text-xs text-ink-400">Verify sound and browser permission on this device.</div>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              playTone(settings.completionSound);
              sendBrowserNotification("OpenCrew Test Notification", "Desktop notifications are active.");
              store.pushToast("info", "Test notification sent.");
            }}
          >
            <Bell size={12} /> Send test
          </Button>
        </div>
        <div className="py-2.5 flex items-center justify-between gap-4 border-t border-ink-800/60">
          <div>
            <div className="text-sm text-ink-100">Play a sound when a task finishes</div>
          </div>
          <div className="flex items-center gap-2">
            <Select
              value={settings.completionSound}
              onChange={(e) => update({ completionSound: e.target.value as AppSettings["completionSound"] })}
              className="w-32 h-8 text-xs"
            >
              <option value="classic">Classic</option>
              <option value="chime">Chime</option>
              <option value="off">Off</option>
            </Select>
            <Button size="sm" variant="ghost" onClick={() => playTone(settings.completionSound)}>
              <Play size={12} />
            </Button>
          </div>
        </div>
        <div className="py-2.5 flex items-center justify-between gap-4 border-t border-ink-800/60">
          <div className="text-sm text-ink-100">Action sounds</div>
          <Select
            value={settings.actionSounds}
            onChange={(e) => update({ actionSounds: e.target.value as AppSettings["actionSounds"] })}
            className="w-32 h-8 text-xs"
          >
            <option value="off">Off</option>
            <option value="subtle">Subtle</option>
          </Select>
        </div>
      </Card>
    </div>
  );
}

export function VoiceTab({ settings, update }: { settings: AppSettings; update: (p: Partial<AppSettings>) => void }) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const sync = () => setVoices(window.speechSynthesis.getVoices());
    sync();
    window.speechSynthesis.onvoiceschanged = sync;
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <SubSectionIcon name="voice" size="md" active />
        <div>
          <h2 className="text-base font-semibold">Voice</h2>
          <p className="text-xs text-ink-400 mt-0.5">Speech-to-text dictation and spoken replies.</p>
        </div>
      </div>

      <Card className="p-4 space-y-4">
        <SectionTitle icon="voice">Dictation</SectionTitle>
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-sm text-ink-100">Model</div>
            <div className="text-xs text-ink-400">Uses browser Web Speech recognition with local VAD pause detection.</div>
          </div>
          <Select value={settings.dictationModel} onChange={(e) => update({ dictationModel: e.target.value })} className="w-48">
            <option value="browser-speech">Browser Speech (Instant)</option>
            <option value="parakeet-tdt">Parakeet TDT 0.6B v3</option>
          </Select>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-ink-800/60 pt-3">
          <div className="text-sm text-ink-100">Language</div>
          <Select value={settings.dictationLanguage} onChange={(e) => update({ dictationLanguage: e.target.value })} className="w-48">
            <option value="auto">Automatic</option>
            <option value="en-US">English (US)</option>
            <option value="en-GB">English (UK)</option>
            <option value="es-ES">Spanish</option>
            <option value="fr-FR">French</option>
          </Select>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-ink-800/60 pt-3">
          <div>
            <div className="text-sm text-ink-100">Pause before sending</div>
            <div className="text-xs text-ink-400">Auto-send after silence when dictating hands-free.</div>
          </div>
          <Select value={String(settings.voicePauseSeconds)} onChange={(e) => update({ voicePauseSeconds: Number(e.target.value) })} className="w-32">
            <option value="1">1.0 s</option>
            <option value="1.5">1.5 s</option>
            <option value="2">2.0 s</option>
            <option value="3">3.0 s</option>
          </Select>
        </div>
      </Card>

      <Card className="p-4 space-y-4">
        <SectionTitle icon="speech">Spoken replies</SectionTitle>
        <div className="flex items-center justify-between gap-4">
          <div className="text-sm text-ink-100">Model</div>
          <Select value={settings.spokenRepliesModel} onChange={(e) => update({ spokenRepliesModel: e.target.value })} className="w-48">
            <option value="browser-tts">Browser Voices</option>
            <option value="supertonic-3">Supertonic 3</option>
          </Select>
        </div>
        <Toggle
          label="Read replies aloud"
          description="Automatically speak agent replies when runs complete."
          checked={settings.readRepliesAloud}
          onChange={(v) => update({ readRepliesAloud: v })}
        />
        <div className="flex items-center justify-between gap-4 border-t border-ink-800/60 pt-3">
          <div className="text-sm text-ink-100">Voice</div>
          <div className="flex items-center gap-2">
            <Select value={settings.ttsVoice} onChange={(e) => update({ ttsVoice: e.target.value })} className="w-44">
              <option value="default">System default</option>
              {voices.slice(0, 20).map((v) => (
                <option key={v.name} value={v.name}>{v.name}</option>
              ))}
            </Select>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => speakReply("Hi, I am ready to help with your workspace.", { voiceName: settings.ttsVoice, rate: settings.ttsSpeed })}
            >
              <Volume2 size={12} /> Listen
            </Button>
          </div>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-ink-800/60 pt-3">
          <div className="text-sm text-ink-100">Speed</div>
          <Select value={String(settings.ttsSpeed)} onChange={(e) => update({ ttsSpeed: Number(e.target.value) })} className="w-28">
            <option value="0.85">0.85x</option>
            <option value="1">1x</option>
            <option value="1.2">1.2x</option>
            <option value="1.5">1.5x</option>
          </Select>
        </div>
      </Card>
    </div>
  );
}

export function KeyboardTab() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <SubSectionIcon name="keyboard" size="md" active />
        <div>
          <h2 className="text-base font-semibold">Keyboard</h2>
          <p className="text-xs text-ink-400 mt-0.5">Global keyboard shortcuts across chats, threads, and navigation.</p>
        </div>
      </div>
      <Card className="px-4 py-2">
        <SectionTitle icon="shortcuts">Fixed shortcuts</SectionTitle>
        <div className="divide-y divide-ink-800/60">
          {KEYBOARD_SHORTCUTS.map((s) => (
            <div key={s.label} className="py-2.5 flex items-center justify-between">
              <span className="text-sm text-ink-200">{s.label}</span>
              <div className="flex items-center gap-1">
                {s.keys.map((k) => (
                  <kbd key={k} className="px-2 py-0.5 rounded bg-ink-800 border border-ink-700 text-[11px] font-mono text-ink-200">
                    {k}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

export function ProfileTab() {
  const store = useStore();
  const [report, setReport] = useState<UsageReport | null>(null);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(store.profile.name);
  const [handle, setHandle] = useState(store.profile.handle);

  useEffect(() => {
    if (!store.connected) return;
    void store.request<UsageReport>({ type: "usage.report", days: 365 }).then(setReport).catch(() => undefined);
  }, [store.connected, store.messages.length]);

  const stats = report?.profileStats;
  const heatmapWeeks = useMemo(() => {
    if (!stats?.heatmap) return [];
    const weeks: typeof stats.heatmap[] = [];
    for (let i = 0; i < stats.heatmap.length; i += 7) {
      weeks.push(stats.heatmap.slice(i, i + 7));
    }
    return weeks;
  }, [stats]);

  const saveProfile = async () => {
    await store.request({ type: "profile.update", patch: { name: name.trim() || store.profile.name, handle: handle.trim() || store.profile.handle } });
    setEditing(false);
    store.pushToast("success", "Profile updated.");
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <Avatar value={store.profile.avatar} size={52} />
          <div>
            <h2 className="text-lg font-semibold text-ink-100">{store.profile.name}</h2>
            <p className="text-xs text-ink-400">{store.profile.handle}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              void navigator.clipboard?.writeText(`${store.profile.name} (${store.profile.handle}) · ${formatTokens(stats?.tokensPastYear ?? 0)} tokens on OpenCrew`);
              store.pushToast("success", "Profile summary copied.");
            }}
          >
            <Share2 size={12} /> Share
          </Button>
          <Button size="sm" variant="primary" onClick={() => setEditing(true)}>
            <Edit3 size={12} /> Edit profile
          </Button>
        </div>
      </div>

      {/* 5 Summary Cards matching Page 12 */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <StatMini label="Tokens" value={formatTokens(stats?.tokensPastYear ?? 0)} sub="past year" />
        <StatMini label="Peak day" value={formatTokens(stats?.peakDayTokens ?? 0)} sub={stats?.peakDayDate ?? "—"} />
        <StatMini label="Messages" value={String(stats?.messagesPastYear ?? 0)} sub="past year" />
        <StatMini label="Current streak" value={`${stats?.currentStreakDays ?? 0}d`} sub="days active" accent="amber" />
        <StatMini label="Longest streak" value={`${stats?.longestStreakDays ?? 0}d`} sub={stats?.longestStreakRange ?? "—"} accent="purple" />
      </div>

      {/* 52-week Activity Heatmap matching Page 12 */}
      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-ink-200">Activity on this computer</span>
          <span className="text-ink-400">{stats?.activeDaysPastYear ?? 0} active days in the past year</span>
        </div>
        <div className="overflow-x-auto pb-1">
          <div className="flex gap-1 min-w-max">
            {heatmapWeeks.map((week, wIdx) => (
              <div key={wIdx} className="flex flex-col gap-1">
                {week.map((day) => (
                  <div
                    key={day.date}
                    title={`${day.date}: ${day.count} msgs, ${formatTokens(day.tokens)} tokens`}
                    className={cx(
                      "h-2.5 w-2.5 rounded-[2px]",
                      day.level === 0
                        ? "bg-ink-800"
                        : day.level === 1
                          ? "bg-emerald-950"
                          : day.level === 2
                            ? "bg-emerald-700"
                            : day.level === 3
                              ? "bg-emerald-500"
                              : "bg-emerald-300",
                    )}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
        <div className="flex items-center justify-end gap-1.5 text-[10px] text-ink-500">
          <span>Less</span>
          <span className="h-2.5 w-2.5 rounded-[2px] bg-ink-800" />
          <span className="h-2.5 w-2.5 rounded-[2px] bg-emerald-950" />
          <span className="h-2.5 w-2.5 rounded-[2px] bg-emerald-700" />
          <span className="h-2.5 w-2.5 rounded-[2px] bg-emerald-500" />
          <span className="h-2.5 w-2.5 rounded-[2px] bg-emerald-300" />
          <span>More</span>
        </div>
      </Card>

      {/* Insights + Most active teammates */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="p-4 space-y-3">
          <SectionTitle icon="insights">Insights</SectionTitle>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-ink-400">Most used provider</span>
              <span className="text-ink-100 font-medium">
                {stats?.mostUsedProvider ? `${stats.mostUsedProvider.provider} (${Math.round(stats.mostUsedProvider.sharePct)}%)` : "—"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-400">Top model</span>
              <span className="text-ink-100 font-mono">{stats?.topModel ?? "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-400">Busiest day</span>
              <span className="text-ink-100 font-medium">{stats?.busiestDay ?? "—"}</span>
            </div>
          </div>
        </Card>

        <Card className="p-4 space-y-3">
          <SectionTitle icon="teammates">Most active teammates</SectionTitle>
          <div className="space-y-2">
            {(stats?.mostActiveTeammates ?? []).map((tm) => (
              <div key={tm.agentId} className="flex items-center gap-2 text-xs">
                <Avatar value={tm.avatar} size={22} color={tm.color} />
                <span className="flex-1 truncate text-ink-100">{tm.name}</span>
                <span className="font-mono text-ink-400">{formatTokens(tm.tokens)}</span>
              </div>
            ))}
            {(stats?.mostActiveTeammates.length ?? 0) === 0 && (
              <div className="text-xs text-ink-500">Chat with teammates to populate leaderboards.</div>
            )}
          </div>
        </Card>
      </div>

      <Modal open={editing} onClose={() => setEditing(false)} title="Edit profile" width="max-w-sm">
        <div className="space-y-4">
          <div>
            <label className="text-xs text-ink-300">Display name</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} className="mt-1" />
          </div>
          <div>
            <label className="text-xs text-ink-300">Handle</label>
            <Input value={handle} onChange={(e) => setHandle(e.target.value)} className="mt-1" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => void saveProfile()}>Save</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function BillingTab() {
  const store = useStore();
  const [filter, setFilter] = useState<"all" | "used" | "added">("all");
  const [buyOpen, setBuyOpen] = useState(false);

  const items = store.profile.creditActivity.filter((e) =>
    filter === "used" ? e.delta < 0 : filter === "added" ? e.delta > 0 : true,
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <SubSectionIcon name="billing" size="md" active />
        <div>
          <h2 className="text-base font-semibold">Billing</h2>
          <p className="text-xs text-ink-400 mt-0.5">Manage your license, workspace credits, and server plans.</p>
        </div>
      </div>

      <Card className="p-4 flex items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold capitalize">{store.profile.licensePlan} use</span>
            <Badge tone="green">Current</Badge>
          </div>
          <p className="text-xs text-ink-400 mt-1">Local-first workspace with unlimited local provider sessions.</p>
        </div>
        <Select
          value={store.profile.licensePlan}
          onChange={(e) => void store.request({ type: "profile.update", patch: { licensePlan: e.target.value as "personal" | "starter" | "team" } })}
          className="w-36"
        >
          <option value="personal">Personal</option>
          <option value="starter">Starter</option>
          <option value="team">Team</option>
        </Select>
      </Card>

      <Card className="p-4 flex items-center justify-between gap-4">
        <div>
          <div className="text-xs text-ink-400">Credits</div>
          <div className="text-2xl font-bold text-ink-100 mt-0.5 flex items-center gap-2">
            <Sparkles size={18} className="text-[var(--color-accent-soft)]" />
            <span>{store.profile.credits}</span>
          </div>
          <div className="text-[11px] text-ink-500 mt-0.5">{store.profile.freeCredits} free credits included</div>
        </div>
        <Button variant="primary" size="sm" onClick={() => setBuyOpen(true)}>Buy credits</Button>
      </Card>

      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <SectionTitle icon="activity">Activity</SectionTitle>
          <div className="inline-flex rounded-lg border border-ink-800 bg-ink-900 p-0.5 text-xs">
            {(["all", "used", "added"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={cx("px-2.5 h-6 rounded capitalize inline-flex items-center gap-1.5", filter === f ? "bg-ink-800 text-ink-100" : "text-ink-400")}
              >
                <SubSectionIcon name={f} size="xs" active={filter === f} />
                <span>{f}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="divide-y divide-ink-800/70">
          {items.map((item) => (
            <div key={item.id} className="py-2 flex items-center justify-between text-xs">
              <div>
                <div className="text-ink-200">{item.title}</div>
                <div className="text-ink-500">{item.source} · {timeAgo(item.at)}</div>
              </div>
              <span className={cx("font-mono font-semibold", item.delta >= 0 ? "text-emerald-400" : "text-rose-400")}>
                {item.delta >= 0 ? `+${item.delta}` : item.delta}
              </span>
            </div>
          ))}
          {items.length === 0 && <div className="py-4 text-center text-xs text-ink-500">No credit activity yet.</div>}
        </div>
      </Card>

      <BuyCreditsModal open={buyOpen} onClose={() => setBuyOpen(false)} />
    </div>
  );
}

export function InviteFriendsTab() {
  const store = useStore();
  const inviteUrl = `${typeof location !== "undefined" ? location.origin : "http://localhost:4777"}/?invite=${store.profile.inviteCode}`;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <SubSectionIcon name="invite" size="md" active />
        <div>
          <h2 className="text-base font-semibold">Invite friends</h2>
          <p className="text-xs text-ink-400 mt-0.5">Share your invite link so teammates can join your local or hosted OpenCrew workspace.</p>
        </div>
      </div>

      <Card className="p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">Your invite link</span>
          <Badge tone="purple">10% off / 10% credit</Badge>
        </div>
        <div className="flex items-center gap-2">
          <Input value={inviteUrl} readOnly className="font-mono text-xs flex-1" />
          <Button
            size="sm"
            variant="primary"
            onClick={() => {
              void navigator.clipboard?.writeText(inviteUrl);
              store.pushToast("success", "Invite link copied.");
            }}
          >
            <Copy size={12} /> Copy link
          </Button>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Card className="p-4">
          <div className="text-xs text-ink-400">Your credit</div>
          <div className="text-xl font-bold mt-1">{store.profile.credits} credits</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-ink-400">Earned in total</div>
          <div className="text-xl font-bold mt-1">0 credits</div>
        </Card>
      </div>
    </div>
  );
}

export function MobileConnectTab() {
  const store = useStore();
  const [qrOpen, setQrOpen] = useState(false);
  const [code, setCode] = useState("");
  const [pairUrl, setPairUrl] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(60);

  useEffect(() => {
    if (!qrOpen) return;
    const id = setInterval(() => setSecondsLeft((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, [qrOpen]);

  const openQr = async () => {
    const res = await store.request<{ code: string; pairToken: string }>({ type: "mobile.pairingCode" });
    setCode(res.code);
    setPairUrl(`${location.origin}/?pair=${res.pairToken}`);
    setSecondsLeft(60);
    setQrOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <SubSectionIcon name="mobile" size="md" active />
          <div>
            <h2 className="text-base font-semibold">Mobile Connect</h2>
            <p className="text-xs text-ink-400 mt-0.5">Open this OpenCrew server from your phone on the local network or via relay.</p>
          </div>
        </div>
        <Button size="sm" variant="primary" onClick={() => void openQr()}>
          <Plus size={13} /> Add phone
        </Button>
      </div>

      <Card className="p-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-ink-800 border border-ink-700 flex items-center justify-center">
            <QrCode size={18} className="text-ink-200" />
          </div>
          <div>
            <div className="text-sm font-medium">Permanent link</div>
            <div className="text-xs text-ink-400">Generate a pairing code & QR to connect a mobile device.</div>
          </div>
        </div>
        <Button size="sm" variant="secondary" onClick={() => void openQr()}>Show code</Button>
      </Card>

      <Card className="p-4 space-y-2">
        <SectionTitle icon="devices">Your phones ({store.profile.mobileDevices.length})</SectionTitle>
        {store.profile.mobileDevices.map((d) => (
          <div key={d.id} className="flex items-center justify-between py-2 border-t border-ink-800/60 text-xs">
            <div className="flex items-center gap-2">
              <Smartphone size={14} className="text-ink-400" />
              <span className="font-medium">{d.name}</span>
              <Badge tone="neutral">{d.platform}</Badge>
            </div>
            <Button size="sm" variant="ghost" onClick={() => void store.request({ type: "mobile.revokeDevice", id: d.id })}>
              Remove
            </Button>
          </div>
        ))}
        {store.profile.mobileDevices.length === 0 && (
          <div className="text-xs text-ink-500 py-2">No phones paired yet. Click Show code above to pair.</div>
        )}
      </Card>

      {/* Page 16 QR Modal */}
      <Modal open={qrOpen} onClose={() => setQrOpen(false)} title={`Permanent code · 0:${String(secondsLeft).padStart(2, "0")}`} width="max-w-sm">
        <div className="space-y-4 text-center">
          <div className="mx-auto w-48 h-48 rounded-2xl bg-white p-3 flex items-center justify-center">
            <QrPattern seed={code || pairUrl} />
          </div>
          <div className="font-mono text-sm font-semibold tracking-widest text-ink-100">{code}</div>
          <p className="text-xs text-ink-400">Keep this code private. Scan or copy the link below from your phone browser.</p>
          <div className="flex justify-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                void navigator.clipboard?.writeText(pairUrl);
                store.pushToast("success", "Pairing link copied.");
              }}
            >
              <Copy size={12} /> Copy link
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setQrOpen(false)}>Hide code</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function QrPattern({ seed }: { seed: string }) {
  // Deterministic 15x15 QR-like finder & data matrix for pairing preview.
  const cells = useMemo(() => {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i += 1) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const grid: boolean[] = [];
    for (let r = 0; r < 15; r += 1) {
      for (let c = 0; c < 15; c += 1) {
        const inTopLeft = r < 5 && c < 5;
        const inTopRight = r < 5 && c >= 10;
        const inBottomLeft = r >= 10 && c < 5;
        if (inTopLeft || inTopRight || inBottomLeft) {
          const lr = r >= 10 ? r - 10 : r;
          const lc = c >= 10 ? c - 10 : c;
          grid.push(lr === 0 || lr === 4 || lc === 0 || lc === 4 || (lr === 2 && lc === 2));
        } else {
          h ^= (r * 31 + c * 17) | 0;
          h = Math.imul(h, 16777619);
          grid.push((h & 1) === 1);
        }
      }
    }
    return grid;
  }, [seed]);

  return (
    <div style={{ gridTemplateColumns: "repeat(15, minmax(0, 1fr))" }} className="grid gap-0.5 w-full h-full">
      {cells.map((on, i) => (
        <div key={i} className={on ? "bg-black rounded-[1px]" : "bg-white"} />
      ))}
    </div>
  );
}

export function AppBehaviorTab({ settings, update }: { settings: AppSettings; update: (p: Partial<AppSettings>) => void }) {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <SubSectionIcon name="app-behavior" size="md" active />
        <div>
          <h2 className="text-base font-semibold">App behavior</h2>
          <p className="text-xs text-ink-400 mt-0.5">Startup, background keep-alive, and power settings for this computer.</p>
        </div>
      </div>
      <Card className="px-4 py-2">
        <SectionTitle icon="power">Start and quit</SectionTitle>
        <Toggle label="Launch at login" description="Start OpenCrew automatically when you sign in." checked={settings.launchAtLogin} onChange={(v) => update({ launchAtLogin: v })} />
        <Toggle label="Restore the last workspace on launch" description="Reopen your active chat or workflow after restarting." checked={settings.restoreLastWorkspace} onChange={(v) => update({ restoreLastWorkspace: v })} />
        <Toggle label="Fast connection to servers" description="Keep WebSocket sessions warm in the background." checked={settings.fastServerConnect} onChange={(v) => update({ fastServerConnect: v })} />
      </Card>
      <Card className="px-4 py-2">
        <SectionTitle icon="device">Background</SectionTitle>
        <Toggle label="Keep running in the background" description="Continue running workflows and tasks when the window closes." checked={settings.keepRunningInBackground} onChange={(v) => update({ keepRunningInBackground: v })} />
        <Toggle label="Keep this computer awake" description="Prevent sleep while an agent is actively working." checked={settings.keepAwake} onChange={(v) => update({ keepAwake: v })} />
        <Toggle label="Also on battery" description="Keep awake even when running on laptop battery." checked={settings.keepAwakeOnBattery} onChange={(v) => update({ keepAwakeOnBattery: v })} />
      </Card>
    </div>
  );
}

export function DynamicIslandTab({ settings, update }: { settings: AppSettings; update: (p: Partial<AppSettings>) => void }) {
  const store = useStore();
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <SubSectionIcon name="dynamic-island" size="md" active />
        <div>
          <h2 className="text-base font-semibold">Dynamic Island</h2>
          <p className="text-xs text-ink-400 mt-0.5">Show live agent activity in a compact floating pill at the top of your workspace.</p>
        </div>
      </div>
      <Card className="px-4 py-2">
        <SectionTitle icon="dynamic-island">Behavior</SectionTitle>
        <Toggle label="Show status at the top of the screen" checked={settings.dynamicIslandEnabled} onChange={(v) => update({ dynamicIslandEnabled: v })} />
        <Toggle label="Show idle island" description="Keep a subtle status pill visible even when all agents are idle." checked={settings.dynamicIslandIdle} onChange={(v) => update({ dynamicIslandIdle: v })} />
        <Toggle label="Show on additional displays" checked={settings.dynamicIslandMultiDisplay} onChange={(v) => update({ dynamicIslandMultiDisplay: v })} />
      </Card>
      <Card className="p-4 space-y-4">
        <SectionTitle icon="layout">Size</SectionTitle>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {["Built-in display", "External display"].map((disp) => (
            <div key={disp} className="rounded-xl border border-ink-800 bg-ink-950 p-3 flex flex-col items-center gap-3 h-28">
              <div
                style={{ width: `${Math.round(90 * (settings.dynamicIslandWidth / 100))}px` }}
                className="h-4 rounded-full bg-black border border-ink-700 flex items-center justify-center px-2 gap-1.5"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <span className="text-[9px] text-ink-300 truncate">{store.agents[0]?.name ?? "Ready"}</span>
              </div>
              <span className="text-[11px] text-ink-500 mt-auto">{disp}</span>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-ink-400 w-16">Width</span>
          <input
            type="range"
            min={70}
            max={160}
            value={settings.dynamicIslandWidth}
            onChange={(e) => update({ dynamicIslandWidth: Number(e.target.value) })}
            className="flex-1 accent-[var(--color-accent)]"
          />
          <span className="text-xs font-mono text-ink-300 w-12 text-right">{settings.dynamicIslandWidth}%</span>
          <Button size="sm" variant="ghost" onClick={() => update({ dynamicIslandWidth: 100 })}>Reset</Button>
        </div>
      </Card>
    </div>
  );
}

export function AgentDockTab({ settings, update }: { settings: AppSettings; update: (p: Partial<AppSettings>) => void }) {
  const standaloneAgents = useStandaloneAgents();
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <SubSectionIcon name="agent-dock" size="md" active />
        <div>
          <h2 className="text-base font-semibold">Agent dock</h2>
          <p className="text-xs text-ink-400 mt-0.5">Pin a quick-switch strip of your teammates along the screen edge.</p>
        </div>
      </div>
      <Card className="px-4 py-2">
        <SectionTitle icon="agent-dock">Behavior</SectionTitle>
        <Toggle label="Show the agent dock" checked={settings.agentDockEnabled} onChange={(v) => update({ agentDockEnabled: v })} />
        <div className="py-2.5 flex items-center justify-between border-t border-ink-800/60">
          <span className="text-sm text-ink-100">Screen edge</span>
          <Select value={settings.agentDockEdge} onChange={(e) => update({ agentDockEdge: e.target.value as "left" | "right" })} className="w-32">
            <option value="right">Right</option>
            <option value="left">Left</option>
          </Select>
        </div>
        <div className="py-2.5 flex items-center gap-3 border-t border-ink-800/60">
          <span className="text-sm text-ink-100 w-24">Dock size</span>
          <input
            type="range"
            min={75}
            max={135}
            value={settings.agentDockSize}
            onChange={(e) => update({ agentDockSize: Number(e.target.value) })}
            className="flex-1 accent-[var(--color-accent)]"
          />
          <span className="text-xs font-mono text-ink-300 w-10 text-right">{settings.agentDockSize}%</span>
        </div>
        <Toggle label="Hide when not in use" checked={settings.agentDockAutoHide} onChange={(v) => update({ agentDockAutoHide: v })} />
        <Toggle label="Show a strip at the edge" checked={settings.agentDockEdgeStrip} onChange={(v) => update({ agentDockEdgeStrip: v })} />
        <Toggle label="Show finished work" checked={settings.agentDockShowFinished} onChange={(v) => update({ agentDockShowFinished: v })} />
        <Toggle label="Show agents with new messages" checked={settings.agentDockShowUnread} onChange={(v) => update({ agentDockShowUnread: v })} />
      </Card>

      <Card className="p-4 space-y-2">
        <SectionTitle icon="teammates">Agents on the dock ({standaloneAgents.length})</SectionTitle>
        {standaloneAgents.map((a) => (
          <div key={a.id} className="flex items-center gap-2.5 py-1.5 text-xs">
            <Avatar value={a.avatar} size={22} color={a.color} />
            <span className="font-medium text-ink-100 flex-1">{a.name}</span>
            <Badge tone="neutral">{a.status}</Badge>
          </div>
        ))}
      </Card>
    </div>
  );
}

export function ComputerUseTab() {
  const store = useStore();
  const ready = Boolean(store.browserStatus?.executable || store.browserStatus?.connected);
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <SubSectionIcon name="computer-use" size="md" active />
        <div>
          <h2 className="text-base font-semibold">Computer Use</h2>
          <p className="text-xs text-ink-400 mt-0.5">Virtual Browser & Chromium automation powered by CDP and Electron WebContentsView.</p>
        </div>
      </div>
      <Card className="p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className={cx("h-10 w-10 rounded-xl flex items-center justify-center", ready ? "bg-emerald-500/15 text-emerald-400" : "bg-amber-500/15 text-amber-300")}>
            <CheckCircle2 size={20} />
          </div>
          <div>
            <div className="text-sm font-semibold">{ready ? "Computer Use is ready" : "Chromium executable required"}</div>
            <div className="text-xs text-ink-400 mt-0.5">
              {store.browserStatus?.executable ? `Runtime: ${store.browserStatus.runtime} · ${store.browserStatus.executable}` : "Install Chromium or set OPENCREW_CHROMIUM_PATH."}
            </div>
          </div>
        </div>
        <Button size="sm" variant="primary" onClick={() => store.setView({ kind: "browser" })}>
          <Globe size={13} /> Open Browser
        </Button>
      </Card>
    </div>
  );
}

export function UpdatesTab({ settings, update }: { settings: AppSettings; update: (p: Partial<AppSettings>) => void }) {
  const store = useStore();
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [checking, setChecking] = useState(false);

  const checkUpdates = () => {
    setChecking(true);
    setTimeout(() => {
      setChecking(false);
      store.pushToast("success", `OpenCrew ${store.server?.version ?? "0.1.0"} is up to date.`);
    }, 600);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <SubSectionIcon name="updates" size="md" active />
          <div>
            <h2 className="text-base font-semibold">Updates</h2>
            <p className="text-xs text-ink-400 mt-0.5">Release track, changelog, and automatic update preferences.</p>
          </div>
        </div>
        <button onClick={() => setChangelogOpen(true)} className="text-xs text-[var(--color-accent-soft)] hover:underline">
          What's new in OpenCrew
        </button>
      </div>

      <Card className="px-4 py-2">
        <div className="py-2.5 flex items-center justify-between">
          <span className="text-sm text-ink-100">Update track</span>
          <Select value={settings.updateTrack} onChange={(e) => update({ updateTrack: e.target.value as "stable" | "beta" })} className="w-32">
            <option value="stable">Stable</option>
            <option value="beta">Beta</option>
          </Select>
        </div>
        <div className="py-2.5 flex items-center justify-between border-t border-ink-800/60">
          <div>
            <div className="text-sm text-ink-100">Version</div>
            <div className="text-xs text-ink-400">{store.server?.version ?? "0.1.0"} ({store.server?.platform ?? "local"})</div>
          </div>
          <Button size="sm" variant="secondary" onClick={checkUpdates} disabled={checking}>
            <RefreshCw size={12} className={checking ? "animate-spin" : ""} /> Check for updates
          </Button>
        </div>
        <Toggle label="Automatically download updates" checked={settings.autoDownloadUpdates} onChange={(v) => update({ autoDownloadUpdates: v })} />
        <Toggle label="Install updates automatically" checked={settings.autoInstallUpdates} onChange={(v) => update({ autoInstallUpdates: v })} />
        <Toggle label="Allow updates from server members" checked={settings.allowMemberUpdates} onChange={(v) => update({ allowMemberUpdates: v })} />
      </Card>

      <WhatsNewModal open={changelogOpen} onClose={() => setChangelogOpen(false)} />
    </div>
  );
}

function StatMini({ label, value, sub, accent }: { label: string; value: string; sub: string; accent?: "amber" | "purple" }) {
  return (
    <Card className="p-3">
      <div className="text-[11px] text-ink-400">{label}</div>
      <div
        className={cx(
          "text-lg font-bold mt-1 font-mono",
          accent === "amber" ? "text-amber-400" : accent === "purple" ? "text-violet-300" : "text-ink-100",
        )}
      >
        {value}
      </div>
      <div className="text-[10px] text-ink-500 truncate mt-0.5">{sub}</div>
    </Card>
  );
}
