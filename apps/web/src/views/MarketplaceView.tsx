import { useEffect, useMemo, useState } from "react";
import {
  Ban,
  Bot,
  Check,
  ClipboardCopy,
  Download,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Store,
  Wand2,
  Zap,
} from "lucide-react";
import type { MarketplaceBotCategory, MarketplaceBotTemplate, ProviderId } from "@opencrew/contracts";
import { Avatar, Badge, Button, Card, Input, SectionHeader, Select, Textarea } from "../components/ui";
import { cx } from "../lib/format";
import { useStore } from "../lib/store";

const CATEGORIES: { id: "all" | MarketplaceBotCategory; label: string }[] = [
  { id: "all", label: "All Bots" },
  { id: "featured", label: "Featured" },
  { id: "engineering", label: "Engineering" },
  { id: "sales", label: "Sales & GTM" },
  { id: "marketing", label: "Marketing" },
  { id: "design", label: "Design & UI" },
  { id: "product", label: "Product" },
  { id: "finance-ops", label: "Finance & Ops" },
  { id: "recruiting", label: "Recruiting" },
  { id: "personal", label: "Personal" },
];

interface ArchitectBlueprint {
  name: string;
  role: string;
  avatar: string;
  color: string;
  voiceTone: string;
  instructions: string;
  antiJobs: string[];
  specializedTasks: string[];
  skills: string[];
  suggestedMcps: string[];
  recommendedSchedule?: string;
}

export function MarketplaceView() {
  const store = useStore();
  const [tab, setTab] = useState<"browse" | "architect" | "share">("browse");
  const [templates, setTemplates] = useState<MarketplaceBotTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<"all" | MarketplaceBotCategory>("all");
  const [search, setSearch] = useState("");
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [startInstallRoutine, setStartInstallRoutine] = useState(false);
  const [startDesignedRoutine, setStartDesignedRoutine] = useState(false);
  const [installProvider, setInstallProvider] = useState<"" | ProviderId>("");

  // Dr. Eggbot Architect state
  const [goal, setGoal] = useState("");
  const [voiceStyle, setVoiceStyle] = useState("concise, pragmatic, zero fluff");
  const [antiJobInput, setAntiJobInput] = useState("");
  const [designing, setDesigning] = useState(false);
  const [blueprint, setBlueprint] = useState<ArchitectBlueprint | null>(null);

  // Share-as-Template state
  const [shareAgentId, setShareAgentId] = useState("");
  const [exportedTemplate, setExportedTemplate] = useState<MarketplaceBotTemplate | null>(null);
  const [exporting, setExporting] = useState(false);

  const { request } = store;
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void request<{ templates: MarketplaceBotTemplate[] }>({ type: "marketplace.list" })
      .then((res) => {
        if (!cancelled && Array.isArray(res?.templates)) setTemplates(res.templates);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [request]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((tpl) => {
      if (category !== "all" && tpl.category !== category) return false;
      if (!q) return true;
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.role.toLowerCase().includes(q) ||
        tpl.tagline.toLowerCase().includes(q) ||
        tpl.instructions.toLowerCase().includes(q)
      );
    });
  }, [templates, category, search]);

  const installTemplate = async (tpl: MarketplaceBotTemplate) => {
    setInstallingId(tpl.id);
    try {
      await store.request({
        type: "marketplace.install",
        templateId: tpl.id,
        provider: installProvider || undefined,
        startStarterRoutine: startInstallRoutine,
      });
      setStartInstallRoutine(false);
      store.setView({ kind: "agents" });
    } finally {
      setInstallingId(null);
    }
  };

  const designBot = async (createNow: boolean) => {
    if (!goal.trim()) return;
    setDesigning(true);
    try {
      const neverDo = antiJobInput
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await store.request<{
        blueprint: ArchitectBlueprint;
        agent?: { id: string };
      }>({
        type: "architect.designBot",
        description: goal.trim(),
        voiceTone: voiceStyle.trim() || undefined,
        neverDo: neverDo.length > 0 ? neverDo : undefined,
        createNow,
        startStarterRoutine: createNow && startDesignedRoutine,
      });
      setBlueprint(res.blueprint);
      if (createNow && res.agent) {
        setStartDesignedRoutine(false);
        store.setView({ kind: "agents" });
      }
    } finally {
      setDesigning(false);
    }
  };

  const exportAgentTemplate = async () => {
    const targetId = shareAgentId || store.agents[0]?.id;
    if (!targetId) return;
    setExporting(true);
    try {
      const tpl = await store.request<MarketplaceBotTemplate>({
        type: "marketplace.exportAgent",
        agentId: targetId,
      });
      setExportedTemplate(tpl);
      store.pushToast("success", "Exported secret-free shareable template.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-6 py-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <SectionHeader
          icon="agents"
          title="Crew Marketplace & Bot Architect"
          subtitle="Browse starter agents and routines, or design one. Instructions and ask-first policies are advisory, not universal tool approvals."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button variant={tab === "browse" ? "primary" : "secondary"} size="sm" onClick={() => setTab("browse")}>
                <Store size={14} />
                Browse Crew ({templates.length})
              </Button>
              <Button variant={tab === "architect" ? "primary" : "secondary"} size="sm" onClick={() => setTab("architect")}>
                <Wand2 size={14} />
                Dr. Eggbot Architect
              </Button>
              <Button variant={tab === "share" ? "primary" : "secondary"} size="sm" onClick={() => setTab("share")}>
                <Share2 size={14} />
                Share as Template
              </Button>
            </div>
          }
        />

        {tab === "browse" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search bots (QA, Sales Coach, Nightly Audit, Chief of Staff...)"
                  className="pl-8"
                />
              </div>
              <Select
                value={installProvider}
                onChange={(e) => setInstallProvider(e.target.value as "" | ProviderId)}
                className="w-52"
                title="Optional provider override when hiring"
              >
                <option value="">Default provider (OpenCode free models)</option>
                <option value="opencode">OpenCode</option>
                <option value="openrouter">OpenRouter</option>
                <option value="nvidia">NVIDIA API Catalog</option>
                <option value="groq">Groq Cloud API</option>
                <option value="deepseek">DeepSeek API</option>
                <option value="glm">Z.AI GLM API</option>
                <option value="openai">OpenAI API</option>
                <option value="anthropic-api">Claude API</option>
                <option value="gemini-api">Gemini API</option>
                <option value="claude">Claude Code</option>
                <option value="codex">Codex CLI</option>
                <option value="gemini">Gemini CLI</option>
                <option value="grok">Grok CLI</option>
                <option value="qwen">Qwen Code</option>
                <option value="ollama">Ollama (local)</option>
                <option value="lmstudio">LM Studio (local)</option>
              </Select>
            </div>

            <label className="flex items-start gap-2 text-xs text-ink-300">
              <input type="checkbox" checked={startInstallRoutine} onChange={event => setStartInstallRoutine(event.target.checked)} />
              <span>Enable the selected template’s starter routine immediately. Otherwise it is created disabled for review. New agents default to auto-approval; enabled routines may run tools and have external effects.</span>
            </label>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setCategory(c.id)}
                  className={cx(
                    "px-3 py-1.5 rounded-full text-xs font-medium transition-colors border",
                    category === c.id
                      ? "bg-[var(--color-accent)] text-white border-transparent"
                      : "bevel-pill text-ink-300 hover:text-ink-100 border-ink-800",
                  )}
                >
                  {c.label}
                </button>
              ))}
            </div>

            {loading ? (
              <Card className="p-8 text-center text-sm text-ink-400">Loading Crew Marketplace templates...</Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filtered.map((tpl) => (
                  <Card key={tpl.id} className="p-4 flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar value={tpl.avatar} size={36} color={tpl.color} />
                          <div className="min-w-0">
                            <h3 className="text-sm font-semibold text-ink-100 truncate">{tpl.name}</h3>
                            <p className="text-[11px] text-ink-400 truncate">{tpl.role}</p>
                          </div>
                        </div>
                        <Badge tone="purple">{tpl.category}</Badge>
                      </div>

                      <p className="text-xs font-medium text-ink-200">{tpl.tagline}</p>

                      {tpl.antiJobs.length > 0 && (
                        <div className="p-2.5 rounded-xl bg-ink-950/60 border border-ink-800 space-y-1">
                          <p className="text-[10px] uppercase tracking-wider font-semibold text-amber-300 flex items-center gap-1">
                            <Ban size={11} />
                            Explicit Anti-Jobs
                          </p>
                          {tpl.antiJobs.slice(0, 2).map((aj, idx) => (
                            <p key={idx} className="text-[11px] text-ink-300 leading-snug">
                              • {aj}
                            </p>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap gap-1.5">
                        {tpl.starterRoutine && (
                          <Badge tone="green">
                            <Zap size={10} />
                            Starter routine ({tpl.starterRoutine.schedule ?? "Manual"})
                          </Badge>
                        )}
                        {tpl.approvalPolicy && (
                          <Badge tone="blue">
                            <ShieldCheck size={10} />
                            Ask-first instructions
                          </Badge>
                        )}
                      </div>
                    </div>

                    <Button
                      variant="primary"
                      size="sm"
                      disabled={installingId === tpl.id}
                      onClick={() => installTemplate(tpl)}
                    >
                      <Download size={13} />
                      {installingId === tpl.id ? "Hiring..." : `Hire ${tpl.name}`}
                    </Button>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "architect" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Bot size={18} className="text-[var(--color-accent-soft)]" />
                <div>
                  <h3 className="text-sm font-semibold text-ink-100">Dr. Eggbot Bot Architect</h3>
                  <p className="text-xs text-ink-400">
                    Draft a specialist and optional routine from a description. Instructions are not enforced security boundaries.
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-200">What job should this bot own?</label>
                <Textarea
                  rows={3}
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder="e.g. Watch my GitHub PRs every morning, summarize risky diffs in plain English, and draft polite review comments without ever merging."
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-200">Voice & style</label>
                <Input
                  value={voiceStyle}
                  onChange={(e) => setVoiceStyle(e.target.value)}
                  placeholder="concise, direct, pointer-first"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-200">Optional extra Anti-Jobs (one per line)</label>
                <Textarea
                  rows={2}
                  value={antiJobInput}
                  onChange={(e) => setAntiJobInput(e.target.value)}
                  placeholder="Never reply to recruiters directly&#10;Never paste full logs into chat"
                />
              </div>

              <label className="flex items-start gap-2 text-xs text-ink-300">
                <input type="checkbox" checked={startDesignedRoutine} onChange={event => setStartDesignedRoutine(event.target.checked)} />
                <span>Enable a supported inferred routine immediately when hiring. Otherwise it is disabled. Preview the blueprint first; only hourly or daily at an explicit local 24-hour time is inferred; weekly and ambiguous requests need manual scheduling. New agents default to auto-approval and may have external effects.</span>
              </label>
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="secondary" size="sm" disabled={designing || !goal.trim()} onClick={() => designBot(false)}>
                  <Sparkles size={13} />
                  Preview Blueprint
                </Button>
                <Button variant="primary" size="sm" disabled={designing || !goal.trim()} onClick={() => designBot(true)}>
                  <Check size={13} />
                  Design & Hire Bot
                </Button>
              </div>
            </Card>

            <Card className="p-5 space-y-3">
              <h3 className="text-sm font-semibold text-ink-100">Generated Bot Blueprint</h3>
              {!blueprint ? (
                <p className="text-xs text-ink-400 py-8 text-center">
                  Describe a job on the left and click Preview Blueprint to inspect its role, advisory anti-jobs, approval instructions, and starter routine before hiring.
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <Avatar value={blueprint.avatar} size={34} color={blueprint.color} />
                      <div>
                        <p className="text-sm font-semibold text-ink-100">{blueprint.name}</p>
                        <p className="text-xs text-ink-400">{blueprint.role}</p>
                      </div>
                    </div>
                    {blueprint.recommendedSchedule && <Badge tone="green">Schedule {blueprint.recommendedSchedule}</Badge>}
                  </div>
                  <p className="text-xs text-ink-300 whitespace-pre-wrap">{blueprint.instructions}</p>
                  <div className="p-3 rounded-xl bg-ink-950/60 border border-ink-800 space-y-1">
                    <p className="text-[11px] font-semibold text-amber-300">Anti-job instructions (advisory)</p>
                    {blueprint.antiJobs.map((aj, i) => (
                      <p key={i} className="text-xs text-ink-300">
                        • {aj}
                      </p>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          </div>
        )}

        {tab === "share" && (
          <Card className="p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-ink-100">Export Agent as Secret-Free Shareable Template</h3>
              <p className="text-xs text-ink-400 mt-0.5">
                Strips API keys, bearer tokens, private transcripts, and machine paths so you can safely publish or share any teammate config.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Select
                value={shareAgentId || store.agents[0]?.id || ""}
                onChange={(e) => setShareAgentId(e.target.value)}
                className="min-w-[260px]"
              >
                {store.agents.map((ag) => (
                  <option key={ag.id} value={ag.id}>
                    {ag.name} — {ag.role}
                  </option>
                ))}
              </Select>
              <Button variant="primary" size="sm" onClick={exportAgentTemplate} disabled={exporting || store.agents.length === 0}>
                <Share2 size={13} />
                {exporting ? "Sanitizing..." : "Generate Clean Template"}
              </Button>
              {exportedTemplate && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    void navigator.clipboard?.writeText(JSON.stringify(exportedTemplate, null, 2));
                    store.pushToast("success", "Copied clean template JSON.");
                  }}
                >
                  <ClipboardCopy size={13} />
                  Copy JSON
                </Button>
              )}
            </div>

            {exportedTemplate && (
              <pre className="p-3 rounded-xl bg-ink-950/70 border border-ink-800 text-xs font-mono text-ink-200 max-h-96 overflow-y-auto whitespace-pre-wrap">
                {JSON.stringify(exportedTemplate, null, 2)}
              </pre>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
