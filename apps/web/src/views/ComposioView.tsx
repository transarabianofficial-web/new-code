import { useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  KeyRound,
  Layers,
  Plug,
  RefreshCw,
  Search,
  Sparkles,
  Wand2,
} from "lucide-react";
import type { ComposioToolkit } from "@opencrew/contracts";
import { Badge, Button, Card, Input } from "../components/ui";
import { useGsapStagger } from "../components/MotionStudio";
import { useStore } from "../lib/store";
import { cx } from "../lib/format";

const CATEGORIES: { id: "all" | ComposioToolkit["category"]; label: string }[] = [
  { id: "all", label: "All apps" },
  { id: "design", label: "Design & Adobe" },
  { id: "productivity", label: "Productivity" },
  { id: "code", label: "Engineering" },
  { id: "communication", label: "Communication" },
  { id: "commerce", label: "Commerce" },
  { id: "media", label: "Media" },
];

const BRAND_COLORS: Record<string, string> = {
  canva: "#00c4cc",
  "adobe-photoshop": "#31a8ff",
  "adobe-acrobat": "#ef4444",
  figma: "#a855f7",
  gmail: "#ea4335",
  googledrive: "#22c55e",
  googlesheets: "#10b981",
  googlecalendar: "#3b82f6",
  slack: "#e11d48",
  notion: "#64748b",
  github: "#6366f1",
  linear: "#5e6ad2",
  jira: "#2563eb",
  discord: "#5865f2",
  hubspot: "#f97316",
  shopify: "#84cc16",
  stripe: "#635bff",
  airtable: "#f59e0b",
  dropbox: "#0061ff",
  zoom: "#0ea5e9",
};

export function ComposioView() {
  const store = useStore();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"all" | ComposioToolkit["category"]>("all");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);

  const toolkits = store.composio.toolkits;
  const connectedCount = toolkits.filter((t) => t.connected).length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return toolkits.filter((tk) => {
      if (category !== "all" && tk.category !== category) return false;
      if (!q) return true;
      return `${tk.name} ${tk.slug} ${tk.description} ${tk.category}`.toLowerCase().includes(q);
    });
  }, [toolkits, category, query]);

  useGsapStagger(gridRef, [category, filtered.length]);

  const saveKey = async () => {
    setSyncing(true);
    try {
      await store.request({ type: "composio.setApiKey", apiKey: apiKeyInput.trim() });
      setApiKeyInput("");
      store.pushToast("success", "Composio API key saved & MCP synced.");
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Failed to save key");
    } finally {
      setSyncing(false);
    }
  };

  const syncStatus = async () => {
    setSyncing(true);
    try {
      await store.request({ type: "composio.status" });
      store.pushToast("info", "Synced Composio toolkits & connected accounts.");
    } finally {
      setSyncing(false);
    }
  };

  const connect = async (tk: ComposioToolkit) => {
    setBusySlug(tk.slug);
    try {
      const res = await store.request<{ detail?: string }>({ type: "composio.connect", slug: tk.slug });
      store.pushToast("success", `${tk.name} connected & attached to agents. ${res?.detail ?? ""}`.trim());
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : `Failed to connect ${tk.name}`);
    } finally {
      setBusySlug(null);
    }
  };

  const disconnect = async (tk: ComposioToolkit) => {
    setBusySlug(tk.slug);
    try {
      await store.request({ type: "composio.disconnect", slug: tk.slug });
      store.pushToast("info", `Disconnected ${tk.name}.`);
    } finally {
      setBusySlug(null);
    }
  };

  const generateSkillForApp = async (tk: ComposioToolkit) => {
    setBusySlug(tk.slug);
    try {
      const goal = `Use ${tk.name} cleanly: inspect workspace assets, perform ${tk.name} actions via MCP, and save outputs cleanly.`;
      const created = await store.request<{ name: string }>({
        type: "skill.generate",
        goal,
        agentId: store.agents[0]?.id,
        targetApps: [tk.name],
      });
      store.pushToast("success", `Generated skill "${created.name}" for ${tk.name}`);
    } finally {
      setBusySlug(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-5xl mx-auto px-6 sm:px-8 py-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="h-10 w-10 rounded-2xl bg-[var(--color-accent)]/18 border border-[var(--color-accent)]/40 flex items-center justify-center text-[var(--color-accent-soft)]">
                <Plug size={19} />
              </div>
              <div>
                <h1 className="text-xl font-semibold tracking-tight">Composio Apps &amp; MCP Hub</h1>
                <p className="text-xs text-ink-400 mt-0.5">
                  Connect Canva, Adobe Photoshop, Figma, Gmail, Slack, Notion, and GitHub directly to your AI teammates via Composio MCP.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge tone={connectedCount > 0 ? "green" : "neutral"}>
              <CheckCircle2 size={11} /> {connectedCount} connected
            </Badge>
            <Badge tone={store.composio.mcpAttached ? "purple" : "neutral"}>
              <Layers size={11} /> {store.composio.mcpAttached ? "MCP attached" : "MCP ready"}
            </Badge>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void store.request({ type: "composio.attachToAgents" }).then(() => store.pushToast("success", "Attached Composio MCP to all agents."))}
            >
              <Sparkles size={13} /> Sync to all agents
            </Button>
          </div>
        </div>

        <Card className="p-4 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-ink-300 min-w-[200px]">
            <KeyRound size={14} className="text-[var(--color-accent-soft)] shrink-0" />
            <div>
              <div className="font-medium text-ink-100">Composio Cloud API Key</div>
              <div className="text-[11px] text-ink-400">
                {store.composio.configured
                  ? `Saved (${store.composio.apiKeyMasked ?? "active"}) · OAuth sync enabled`
                  : "Optional for local MCPs; add for live Composio v3 OAuth accounts"}
              </div>
            </div>
          </div>
          <div className="flex-1 min-w-[240px] flex items-center gap-2">
            <Input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="ak_composio_... (or leave blank for local MCP)"
              className="flex-1"
            />
            <Button size="sm" variant="primary" onClick={() => void saveKey()} disabled={!apiKeyInput.trim() || syncing}>
              Save key
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void syncStatus()} disabled={syncing} title="Sync Composio accounts">
              <RefreshCw size={13} className={syncing ? "animate-spin" : ""} />
            </Button>
          </div>
        </Card>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px] max-w-xs">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Canva, Adobe, Gmail…"
              className="pl-8 h-8 text-xs"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                onClick={() => setCategory(c.id)}
                className={cx(
                  "px-3 h-8 rounded-xl text-xs font-medium transition-all border",
                  category === c.id
                    ? "bg-[var(--color-accent)]/20 border-[var(--color-accent)]/45 text-ink-100"
                    : "bg-[var(--chip-bg)] border-[var(--line-subtle)] text-ink-400 hover:text-ink-100 hover:bg-[var(--chip-hover)]",
                )}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div ref={gridRef} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 pb-6">
          {filtered.map((tk) => {
            const accent = BRAND_COLORS[tk.slug] ?? "#7c6cff";
            const busy = busySlug === tk.slug;
            return (
              <Card key={tk.slug} className="p-4 flex flex-col gap-3 transition-all hover:border-[var(--line-strong)]" data-gsap-card="1">
                <div className="flex items-start gap-3">
                  <div
                    className="h-10 w-10 rounded-xl flex items-center justify-center text-white font-bold text-sm shrink-0 shadow-md"
                    style={{ background: `linear-gradient(135deg, ${accent}, color-mix(in oklab, ${accent} 60%, #0f172a))` }}
                  >
                    {tk.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-ink-100 truncate">{tk.name}</span>
                      {tk.badge && <Badge tone="purple">{tk.badge}</Badge>}
                    </div>
                    <div className="text-[11px] text-ink-500 capitalize">
                      {tk.category} · {tk.authMode}
                    </div>
                  </div>
                  <Badge tone={tk.connected ? "green" : "neutral"}>{tk.connected ? "connected" : "ready"}</Badge>
                </div>

                <p className="text-xs text-ink-400 leading-relaxed flex-1">{tk.description}</p>

                <div className="flex items-center gap-2 pt-2 border-t border-[var(--line-subtle)]">
                  {tk.connected ? (
                    <>
                      <Button
                        size="sm"
                        variant={tk.enabled ? "soft" : "secondary"}
                        className="flex-1"
                        disabled={busy}
                        onClick={() => void store.request({ type: "composio.toggle", slug: tk.slug, enabled: !tk.enabled })}
                      >
                        {tk.enabled ? "Enabled" : "Paused"}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        title="Auto-generate an agent skill for this app"
                        onClick={() => void generateSkillForApp(tk)}
                      >
                        <Wand2 size={13} />
                      </Button>
                      <Button size="sm" variant="danger" disabled={busy} onClick={() => void disconnect(tk)}>
                        Disconnect
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button size="sm" variant="primary" className="flex-1" disabled={busy} onClick={() => void connect(tk)}>
                        {busy ? "Connecting…" : "Connect"}
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        title="Generate skill & preview workflow"
                        onClick={() => void generateSkillForApp(tk)}
                      >
                        <Wand2 size={13} /> Skill
                      </Button>
                    </>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
}
