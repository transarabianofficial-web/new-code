import { useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  KeyRound,
  Layers,
  RefreshCw,
  Search,
  Sparkles,
  Wand2,
  Zap,
} from "lucide-react";
import type { ComposioToolkit } from "@opencrew/contracts";
import { Badge, Button, Card, Input, SectionHeader } from "../components/ui";
import { triggerAnimePop, useGsapStagger } from "../components/MotionStudio";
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

const FALLBACK_SWATCHES = ["#6366f1", "#0ea5e9", "#10b981", "#ec4899", "#f97316", "#8b5cf6", "#14b8a6", "#e11d48"];

function swatchFor(slug: string): string {
  if (BRAND_COLORS[slug]) return BRAND_COLORS[slug]!;
  let hash = 0;
  for (let i = 0; i < slug.length; i += 1) hash = (hash * 31 + slug.charCodeAt(i)) >>> 0;
  return FALLBACK_SWATCHES[hash % FALLBACK_SWATCHES.length]!;
}

export function ComposioView() {
  const store = useStore();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"all" | ComposioToolkit["category"]>("all");
  const [onlyConnected, setOnlyConnected] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(60);
  const gridRef = useRef<HTMLDivElement>(null);

  const toolkits = store.composio.toolkits;
  const totalCount = store.composio.totalCatalogCount ?? toolkits.length;
  const connectedCount = useMemo(() => toolkits.filter((t) => t.connected).length, [toolkits]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return toolkits.filter((tk) => {
      if (category !== "all" && tk.category !== category) return false;
      if (onlyConnected && !tk.connected) return false;
      if (!q) return true;
      return `${tk.name} ${tk.slug} ${tk.description} ${tk.category}`.toLowerCase().includes(q);
    });
  }, [toolkits, category, onlyConnected, query]);

  const visibleApps = useMemo(() => filtered.slice(0, visibleLimit), [filtered, visibleLimit]);

  useGsapStagger(gridRef, [category, onlyConnected, visibleApps.length]);

  const saveKey = async () => {
    setSyncing(true);
    try {
      await store.request({ type: "composio.setApiKey", apiKey: apiKeyInput.trim() });
      setApiKeyInput("");
      store.pushToast("success", "Composio backend key updated & MCP synced.");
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
      store.pushToast("info", `Synced ${totalCount.toLocaleString()} Composio apps & connected accounts.`);
    } finally {
      setSyncing(false);
    }
  };

  const connectAll = async () => {
    setSyncing(true);
    try {
      const res = await store.request<{ count: number }>({
        type: "composio.connectAll",
        category: category === "all" ? undefined : category,
      });
      store.pushToast("success", `Connected ${res.count.toLocaleString()} Composio apps & synced MCP to all agents.`);
    } finally {
      setSyncing(false);
    }
  };

  const connect = async (tk: ComposioToolkit, el?: HTMLElement | null) => {
    if (el) triggerAnimePop(el);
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
      <div className="max-w-6xl mx-auto px-6 sm:px-8 py-8 space-y-6">
        <SectionHeader
          icon="composio"
          title={`Composio Apps & MCP Hub (${totalCount.toLocaleString()}+ Apps)`}
          subtitle="Backend key connected across 1,000+ apps — Canva, Adobe Photoshop, Figma, Gmail, Slack, Notion, GitHub, CRM, Cloud & DevTools via Composio MCP."
          actions={
            <>
              <Badge tone="green">
                <CheckCircle2 size={11} /> {connectedCount.toLocaleString()} connected
              </Badge>
              <Badge tone={store.composio.mcpAttached ? "purple" : "neutral"}>
                <Layers size={11} /> {store.composio.mcpAttached ? "MCP attached" : "MCP ready"}
              </Badge>
              <Button size="sm" variant="primary" disabled={syncing} onClick={() => void connectAll()}>
                <Zap size={13} /> Connect {category === "all" ? `all ${totalCount.toLocaleString()}+` : category}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void store.request({ type: "composio.attachToAgents" }).then(() => store.pushToast("success", "Synced Composio MCP to all agents."))}
              >
                <Sparkles size={13} /> Sync agents
              </Button>
            </>
          }
        />

        <Card className="p-4 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2.5 text-xs text-ink-300 min-w-[230px]">
            <div className="h-9 w-9 rounded-xl bevel-tile bg-gradient-to-br from-emerald-400 to-teal-700 flex items-center justify-center text-white shrink-0">
              <KeyRound size={16} />
            </div>
            <div>
              <div className="font-semibold text-ink-100 flex items-center gap-2">
                <span>Composio Backend API Key</span>
                <Badge tone={store.composio.configured ? "green" : "neutral"}>
                  {store.composio.configured ? "Connected" : "Unset"}
                </Badge>
              </div>
              <div className="text-[11px] text-ink-400">
                {store.composio.configured
                  ? `Active (${store.composio.apiKeyMasked ?? "connected"}) · ${totalCount.toLocaleString()}+ apps indexed`
                  : "Add a Composio key to connect cloud OAuth accounts"}
              </div>
            </div>
          </div>
          <div className="flex-1 min-w-[240px] flex items-center gap-2">
            <Input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="Update Composio key (currently active)"
              className="flex-1"
            />
            <Button size="sm" variant="secondary" onClick={() => void saveKey()} disabled={!apiKeyInput.trim() || syncing}>
              Update key
            </Button>
            <Button size="sm" variant="secondary" onClick={() => void syncStatus()} disabled={syncing} title="Sync Composio accounts & catalog">
              <RefreshCw size={13} className={syncing ? "animate-spin" : ""} />
            </Button>
          </div>
        </Card>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[240px] max-w-sm">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
            <Input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setVisibleLimit(60);
              }}
              placeholder={`Search ${totalCount.toLocaleString()}+ apps (Canva, Adobe, Salesforce…)`}
              className="pl-8 h-9 text-xs"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                onClick={() => {
                  setCategory(c.id);
                  setVisibleLimit(60);
                }}
                className={cx(
                  "px-3 h-8 rounded-xl text-xs font-medium transition-all",
                  category === c.id ? "bevel-pill border-[var(--color-accent)]/50 text-ink-100 font-semibold" : "bevel-btn text-ink-300",
                )}
              >
                {c.label}
              </button>
            ))}
            <button
              onClick={() => setOnlyConnected((v) => !v)}
              className={cx(
                "px-3 h-8 rounded-xl text-xs font-medium transition-all",
                onlyConnected ? "btn-primary-sheen text-white" : "bevel-btn text-ink-300",
              )}
            >
              Connected ({connectedCount})
            </button>
          </div>
        </div>

        <div className="text-xs text-ink-400">
          Showing {visibleApps.length} of {filtered.length.toLocaleString()} matching apps ({totalCount.toLocaleString()}+ total in Composio catalog)
        </div>

        <div ref={gridRef} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 pb-4">
          {visibleApps.map((tk) => {
            const accent = swatchFor(tk.slug);
            const busy = busySlug === tk.slug;
            return (
              <Card key={tk.slug} className="p-4 flex flex-col gap-3 transition-transform hover:-translate-y-0.5" data-gsap-card="1">
                <div className="flex items-start gap-3">
                  <div
                    className="h-10 w-10 rounded-xl bevel-tile flex items-center justify-center text-white font-bold text-sm shrink-0"
                    style={{ background: `linear-gradient(155deg, ${accent}, color-mix(in oklab, ${accent} 55%, #0f172a))` }}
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
                        variant="secondary"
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
                      <Button size="sm" variant="primary" className="flex-1" disabled={busy} onClick={(e) => void connect(tk, e.currentTarget)}>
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

        {visibleApps.length < filtered.length && (
          <div className="flex items-center justify-center gap-3 pb-8">
            <Button variant="secondary" onClick={() => setVisibleLimit((n) => n + 90)}>
              Load more apps ({filtered.length - visibleApps.length} remaining)
            </Button>
            <Button variant="ghost" onClick={() => setVisibleLimit(filtered.length)}>
              Show all {filtered.length.toLocaleString()}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
