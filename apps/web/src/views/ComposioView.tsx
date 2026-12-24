import { useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Layers,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Sparkles,
  Wand2,
  Zap,
} from "lucide-react";
import type { ComposioAuthField, ComposioToolkit, SkillDraft } from "@opencrew/contracts";
import { Badge, Button, Card, Input, Modal, SectionHeader } from "../components/ui";
import { SubSectionIcon, type SubIconId } from "../components/Bevel3DIcons";
import { ComposioBrandLogo } from "../components/ComposioBrandLogo";
import { SkillDraftReviewModal } from "../components/SkillDraftReviewModal";
import { triggerAnimePop, useGsapStagger } from "../components/MotionStudio";
import { useStore } from "../lib/store";
import { cx } from "../lib/format";

const CATEGORIES: { id: "all" | ComposioToolkit["category"]; label: string; icon: SubIconId }[] = [
  { id: "all", label: "All apps", icon: "all" },
  { id: "design", label: "Design & Adobe", icon: "design" },
  { id: "productivity", label: "Productivity", icon: "productivity" },
  { id: "code", label: "Engineering", icon: "engineering" },
  { id: "communication", label: "Communication", icon: "communication" },
  { id: "social", label: "Social Media", icon: "social" },
  { id: "commerce", label: "Commerce", icon: "commerce" },
  { id: "media", label: "Media", icon: "media" },
];

const FEATURED_BRAND_SLUGS = [
  "higgsfield",
  "youtube",
  "tiktok",
  "instagram",
  "x-twitter",
  "linkedin",
  "threads",
  "reddit",
  "twitch",
  "canva",
  "adobe-photoshop",
  "adobe-acrobat",
  "figma",
  "gmail",
  "googledrive",
  "googlesheets",
  "googlecalendar",
  "slack",
  "notion",
  "github",
  "linear",
  "discord",
  "shopify",
  "stripe",
  "openai-api",
  "anthropic-api",
];

export function ComposioView() {
  const store = useStore();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<"all" | ComposioToolkit["category"]>("all");
  const [onlyConnected, setOnlyConnected] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [keyError, setKeyError] = useState<string | null>(null);
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(60);
  const [authModal, setAuthModal] = useState<{ toolkit: ComposioToolkit; fields: ComposioAuthField[]; values: Record<string, string> } | null>(null);
  const [oauthModal, setOauthModal] = useState<{ toolkit: ComposioToolkit; redirectUrl: string } | null>(null);
  const [skillDraft, setSkillDraft] = useState<SkillDraft | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const toolkits = store.composio.toolkits;
  const totalCount = store.composio.totalCatalogCount ?? toolkits.length;
  const connectedCount = useMemo(() => toolkits.filter((t) => t.connected).length, [toolkits]);
  const featuredBrands = useMemo(() => {
    const bySlug = new Map(toolkits.map((t) => [t.slug, t]));
    return FEATURED_BRAND_SLUGS.map((s) => bySlug.get(s)).filter((t): t is ComposioToolkit => Boolean(t));
  }, [toolkits]);
  const mcpTools = store.composio.mcpTools ?? [];
  const mcpUrl = store.composio.mcpUrl ?? "https://connect.composio.dev/mcp";
  const mcpHeader = store.composio.mcpHeaderName ?? "x-consumer-api-key";
  const higgsfieldMcp = useMemo(() => store.mcpServers.find((m) => m.id === "mcp_higgsfield"), [store.mcpServers]);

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
    const trimmed = apiKeyInput.trim();
    if (trimmed.startsWith("ak_")) {
      const msg = "Invalid key type: paste a Composio Connect Key (ck_...), not a platform/developer API key (ak_...).";
      setKeyError(msg);
      store.pushToast("error", msg);
      return;
    }
    if (trimmed && !trimmed.startsWith("ck_")) {
      const msg = "Composio Connect Keys must start with 'ck_'.";
      setKeyError(msg);
      store.pushToast("error", msg);
      return;
    }
    setKeyError(null);
    setSyncing(true);
    try {
      const res = await store.request<{ detail?: string }>({ type: "composio.setApiKey", apiKey: trimmed });
      setApiKeyInput("");
      store.pushToast("success", res?.detail ?? "Composio Connect Key (ck_) updated & hosted MCP synced.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save key";
      setKeyError(msg);
      store.pushToast("error", msg);
    } finally {
      setSyncing(false);
    }
  };

  const syncStatus = async () => {
    setSyncing(true);
    try {
      const res = await store.request<{ detail?: string; live?: boolean }>({ type: "composio.listTools" });
      store.pushToast("info", res?.detail ?? `Hosted MCP verified (${totalCount.toLocaleString()} apps indexed).`);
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
      store.pushToast("success", `Connected ${res.count.toLocaleString()} Composio apps & synced hosted MCP to all agents.`);
    } finally {
      setSyncing(false);
    }
  };

  const connect = async (tk: ComposioToolkit, el?: HTMLElement | null) => {
    if (el) triggerAnimePop(el);
    setBusySlug(tk.slug);
    try {
      const res = await store.request<{
        detail?: string;
        redirectUrl?: string;
        authFields?: ComposioAuthField[];
      }>({ type: "composio.connect", slug: tk.slug });

      if (res?.redirectUrl) {
        setOauthModal({ toolkit: tk, redirectUrl: res.redirectUrl });
        return;
      }
      if (res?.authFields && res.authFields.length > 0) {
        const initial: Record<string, string> = {};
        for (const f of res.authFields) initial[f.name] = "";
        setAuthModal({ toolkit: tk, fields: res.authFields, values: initial });
        return;
      }
      store.pushToast("success", `${tk.name} connected & attached to agents. ${res?.detail ?? ""}`.trim());
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : `Failed to connect ${tk.name}`);
    } finally {
      setBusySlug(null);
    }
  };

  const submitDynamicAuth = async () => {
    if (!authModal) return;
    setBusySlug(authModal.toolkit.slug);
    try {
      const res = await store.request<{ detail?: string }>({
        type: "composio.submitAuth",
        slug: authModal.toolkit.slug,
        fields: authModal.values,
      });
      store.pushToast("success", res?.detail ?? `${authModal.toolkit.name} authenticated.`);
      setAuthModal(null);
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Authentication failed");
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
      const goal = `Use ${tk.name} cleanly: inspect workspace assets, perform ${tk.name} actions via Composio Hosted MCP, and save outputs cleanly.`;
      const draft = await store.request<SkillDraft>({
        type: "skill.generate",
        goal,
        targetApps: [tk.name],
      });
      setSkillDraft(draft);
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : `Could not generate a skill draft for ${tk.name}`);
    } finally {
      setBusySlug(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-6xl mx-auto px-6 sm:px-8 py-8 space-y-6">
        <SectionHeader
          icon="composio"
          title={`Composio Apps & Hosted MCP (${totalCount.toLocaleString()}+ Apps)`}
          subtitle="Bring Your Own Connect Key (ck_) — directly attaches OpenCrew agents to Composio Hosted MCP (connect.composio.dev/mcp) with dynamic OAuth & schema forms."
          actions={
            <>
              <Badge tone="green">
                <CheckCircle2 size={11} /> {connectedCount.toLocaleString()} connected
              </Badge>
              <Badge tone={store.composio.mcpAttached ? "purple" : "neutral"}>
                <Layers size={11} /> {store.composio.mcpAttached ? "Hosted MCP attached" : "MCP ready"}
              </Badge>
              {higgsfieldMcp?.enabled && (
                <Badge tone="yellow">
                  <Sparkles size={11} /> Higgsfield MCP active
                </Badge>
              )}
              <Button size="sm" variant="primary" disabled={syncing} onClick={() => void connectAll()}>
                <Zap size={13} /> Connect {category === "all" ? `all ${totalCount.toLocaleString()}+` : category}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void store.request({ type: "composio.attachToAgents" }).then(() => store.pushToast("success", "Synced Hosted Composio MCP to all agents."))}
              >
                <Sparkles size={13} /> Sync agents
              </Button>
            </>
          }
        />

        <Card className="p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2.5 text-xs text-ink-300 min-w-[260px]">
              <div className="h-10 w-10 rounded-xl bevel-tile bg-gradient-to-br from-emerald-400 to-teal-700 flex items-center justify-center text-white shrink-0">
                <KeyRound size={17} />
              </div>
              <div>
                <div className="font-semibold text-ink-100 flex items-center gap-2">
                  <span>Composio Connect Key (BYOK · ck_)</span>
                  <Badge tone={store.composio.configured ? "green" : "neutral"}>
                    {store.composio.configured ? "Connected" : "Unset"}
                  </Badge>
                </div>
                <div className="text-[11px] text-ink-400">
                  {store.composio.configured
                    ? `Active (${store.composio.apiKeyMasked ?? "ck_"}) · ${mcpUrl} · header ${mcpHeader}`
                    : "Paste your ck_ key from Composio → Connect → Settings → Sessions & API Key (ak_ keys rejected)"}
                </div>
              </div>
            </div>
            <div className="flex-1 min-w-[260px] flex items-center gap-2">
              <Input
                type="password"
                value={apiKeyInput}
                onChange={(e) => {
                  setApiKeyInput(e.target.value);
                  setKeyError(null);
                }}
                placeholder="Paste Composio Connect Key (ck_...)"
                className="flex-1"
              />
              <Button size="sm" variant="secondary" onClick={() => void saveKey()} disabled={!apiKeyInput.trim() || syncing}>
                Save Connect Key
              </Button>
              <Button size="sm" variant="secondary" onClick={() => void syncStatus()} disabled={syncing} title="Probe Hosted MCP Tool Router">
                <RefreshCw size={13} className={syncing ? "animate-spin" : ""} /> Test MCP
              </Button>
            </div>
          </div>

          {keyError && (
            <div className="px-3 py-2 rounded-xl text-xs bg-red-500/12 border border-red-400/35 text-red-300">
              {keyError}
            </div>
          )}

          {store.composio.configured && (
            <div className="pt-2 border-t border-[var(--line-subtle)] flex flex-wrap items-center gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1 font-semibold text-ink-200">
                <Server size={12} className="text-emerald-400" /> Hosted MCP Tools ({mcpTools.length}):
              </span>
              {mcpTools.map((tool) => (
                <span
                  key={tool.name}
                  title={tool.description}
                  className="px-2 py-0.5 rounded-lg bevel-pill font-mono text-[10px] text-ink-200"
                >
                  {tool.name}
                </span>
              ))}
              {higgsfieldMcp?.enabled && (
                <span className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bevel-pill text-[10px] text-lime-300 border border-lime-400/35">
                  <Sparkles size={11} /> Higgsfield MCP · {higgsfieldMcp.url}
                </span>
              )}
            </div>
          )}
        </Card>

        {featuredBrands.length > 0 && (
          <Card className="p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-ink-300">
                <SubSectionIcon name="brand" size="xs" />
                <span>Featured Composio Brands &amp; Logos</span>
              </span>
              {query && (
                <button
                  onClick={() => setQuery("")}
                  className="text-[11px] text-[var(--color-accent-soft)] hover:underline"
                >
                  Clear brand filter
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {featuredBrands.map((brand) => {
                const selectedBrand = query.trim().toLowerCase() === brand.name.toLowerCase();
                return (
                  <button
                    key={brand.slug}
                    onClick={() => {
                      setCategory("all");
                      setOnlyConnected(false);
                      setQuery(selectedBrand ? "" : brand.name);
                      setVisibleLimit(60);
                    }}
                    className={cx(
                      "inline-flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-xl text-xs font-medium transition-all",
                      selectedBrand
                        ? "bevel-pill border-[var(--color-accent)]/60 text-ink-100 font-semibold"
                        : "bevel-btn text-ink-200 hover:text-ink-100",
                    )}
                    title={`${brand.name} (${brand.connected ? "Connected" : brand.authMode})`}
                  >
                    <ComposioBrandLogo slug={brand.slug} name={brand.name} category={brand.category} size={22} className="rounded-lg" />
                    <span className="truncate max-w-[140px]">{brand.name}</span>
                    {brand.connected && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </Card>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[240px] max-w-sm">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
            <Input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setVisibleLimit(60);
              }}
              placeholder={`Search ${totalCount.toLocaleString()}+ apps (Higgsfield MCP, YouTube, TikTok, Canva…)`}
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
                  "px-2.5 h-8 rounded-xl text-xs font-medium transition-all inline-flex items-center gap-1.5",
                  category === c.id ? "bevel-pill border-[var(--color-accent)]/50 text-ink-100 font-semibold" : "bevel-btn text-ink-300",
                )}
              >
                <SubSectionIcon name={c.icon} size="xs" active={category === c.id} />
                <span>{c.label}</span>
              </button>
            ))}
            <button
              onClick={() => setOnlyConnected((v) => !v)}
              className={cx(
                "px-2.5 h-8 rounded-xl text-xs font-medium transition-all inline-flex items-center gap-1.5",
                onlyConnected ? "btn-primary-sheen text-white" : "bevel-btn text-ink-300",
              )}
            >
              <SubSectionIcon name="connected" size="xs" active={onlyConnected} />
              <span>Connected ({connectedCount})</span>
            </button>
          </div>
        </div>

        <div className="text-xs text-ink-400">
          Showing {visibleApps.length} of {filtered.length.toLocaleString()} matching apps ({totalCount.toLocaleString()}+ total in Composio catalog)
        </div>

        <div ref={gridRef} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 pb-4">
          {visibleApps.map((tk) => {
            const busy = busySlug === tk.slug;
            return (
              <Card key={tk.slug} className="p-4 flex flex-col gap-3 transition-transform hover:-translate-y-0.5" data-gsap-card="1">
                <div className="flex items-start gap-3">
                  <ComposioBrandLogo slug={tk.slug} name={tk.name} category={tk.category} size={42} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-ink-100 truncate" title={tk.name}>{tk.name}</span>
                      <Badge tone={tk.connected ? "green" : "neutral"}>{tk.connected ? "connected" : "ready"}</Badge>
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-ink-500 capitalize">
                      <span>{tk.category} · {tk.authMode}</span>
                      {tk.badge && <Badge tone="purple">{tk.badge}</Badge>}
                    </div>
                  </div>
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

      <Modal
        open={Boolean(authModal)}
        onClose={() => setAuthModal(null)}
        title={authModal ? `Authenticate ${authModal.toolkit.name}` : "Authenticate"}
        width="max-w-md"
      >
        {authModal && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <ComposioBrandLogo
                slug={authModal.toolkit.slug}
                name={authModal.toolkit.name}
                category={authModal.toolkit.category}
                size={36}
              />
              <p className="text-xs text-ink-400">
                Credentials for <strong className="text-ink-200">{authModal.toolkit.name}</strong> are validated and routed via{" "}
                <code className="font-mono">COMPOSIO_MANAGE_CONNECTIONS</code> with your Connect Key (<code className="font-mono">ck_</code>).
              </p>
            </div>
            {authModal.fields.map((field) => (
              <div key={field.name} className="space-y-1.5">
                <label className="text-xs font-medium text-ink-200 flex items-center gap-1.5">
                  <ShieldCheck size={12} className="text-emerald-400" />
                  <span>{field.label}</span>
                  {field.required && <span className="text-rose-400">*</span>}
                </label>
                <Input
                  type={field.type}
                  value={authModal.values[field.name] ?? ""}
                  onChange={(e) =>
                    setAuthModal((cur) =>
                      cur ? { ...cur, values: { ...cur.values, [field.name]: e.target.value } } : cur,
                    )
                  }
                  placeholder={field.placeholder ?? `Enter ${field.label}`}
                />
              </div>
            ))}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setAuthModal(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={busySlug === authModal.toolkit.slug}
                onClick={() => void submitDynamicAuth()}
              >
                {busySlug === authModal.toolkit.slug ? "Linking…" : "Submit Credentials"}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(oauthModal)}
        onClose={() => setOauthModal(null)}
        title={oauthModal ? `Authorize ${oauthModal.toolkit.name}` : "OAuth Authorization"}
        width="max-w-md"
      >
        {oauthModal && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <ComposioBrandLogo
                slug={oauthModal.toolkit.slug}
                name={oauthModal.toolkit.name}
                category={oauthModal.toolkit.category}
                size={36}
              />
              <p className="text-xs text-ink-400">
                <strong className="text-ink-200">{oauthModal.toolkit.name}</strong> Managed OAuth redirect link returned by{" "}
                <code className="font-mono">COMPOSIO_MANAGE_CONNECTIONS</code>.
              </p>
            </div>
            <div className="p-3 rounded-xl bevel-inset text-xs font-mono text-ink-300 break-all">
              {oauthModal.redirectUrl}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => setOauthModal(null)}>
                Close
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  const target = oauthModal.redirectUrl;
                  setOauthModal(null);
                  void store.request({ type: "browser.open", url: target }).then(() => {
                    store.setView({ kind: "browser" });
                  });
                }}
              >
                Open in Virtual Browser
              </Button>
              <a
                href={oauthModal.redirectUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl btn-primary-sheen text-xs font-semibold text-white"
              >
                Continue OAuth <ExternalLink size={12} />
              </a>
            </div>
          </div>
        )}
      </Modal>

      <SkillDraftReviewModal
        draft={skillDraft}
        assignableAgents={store.agents}
        initialAgentIds={store.agents[0] ? [store.agents[0].id] : []}
        onClose={() => setSkillDraft(null)}
        onSaved={(saved, assignedAgentIds) => {
          setSkillDraft(null);
          store.pushToast(
            "success",
            assignedAgentIds.length > 0
              ? `Saved reviewed skill "${saved.name}" and assigned it to ${assignedAgentIds.length} teammate(s).`
              : `Saved reviewed skill "${saved.name}" in Skill Factory.`,
          );
        }}
      />
    </div>
  );
}
