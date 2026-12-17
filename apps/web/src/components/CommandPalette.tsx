import { useMemo, useState } from "react";
import {
  Hash,
  MessageSquare,
  Plus,
  Search,
} from "lucide-react";
import { Badge, Button, Input, Modal } from "./ui";
import { Section3DIcon } from "./Bevel3DIcons";
import { isTeamOnlyAgent, useStore } from "../lib/store";
import { cx } from "../lib/format";

export const KEYBOARD_SHORTCUTS: { label: string; keys: string[]; action?: string }[] = [
  { label: "New thread", keys: ["Ctrl", "Shift", "O"] },
  { label: "Previous thread", keys: ["Alt", "Shift", "↑"] },
  { label: "Next thread", keys: ["Alt", "Shift", "↓"] },
  { label: "New agent", keys: ["Ctrl", "Shift", "E"] },
  { label: "Search everything", keys: ["Ctrl", "K"] },
  { label: "Search in chat", keys: ["Ctrl", "F"] },
  { label: "Focus message box", keys: ["Shift", "Esc"] },
  { label: "Go back", keys: ["Alt", "←"] },
  { label: "Go forward", keys: ["Alt", "→"] },
  { label: "Show or hide the sidebar", keys: ["Ctrl", "B"] },
  { label: "Show keyboard shortcuts", keys: ["Ctrl", "/"] },
];

export const CHANGELOG_ENTRIES: { date: string; title: string; items: string[] }[] = [
  {
    date: "Dec 2, 2026",
    title: "OpenCrew Workspace, Usage & Library",
    items: [
      "Added Usage analytics with stacked provider-colored cost & token bars, cache-aware totals, and Model / Agent / Day / Skill breakdown.",
      "Added Library file manager indexing agent workspaces and chat attachments with live image previews and Smart Views.",
      "Added Threads view with Needs-you triage and inline quick task dispatch across any agent.",
      "Upgraded Settings with two-tier Your settings & Local server settings, Profile activity heatmap, Appearance colors, Dynamic Island, Agent dock, and Mobile Connect QR.",
    ],
  },
  {
    date: "Nov 30, 2026",
    title: "Virtual Browser & Computer Use",
    items: [
      "Built-in Chromium Virtual Browser via CDP + Electron WebContentsView with live viewport streaming and human takeover.",
      "Automatic MCP stdio bridge giving every agent browser_open, browser_click, browser_type, browser_read, and screenshot tools.",
      "Frosted glass menus, pickers, and solid surface fallback when blur effects are turned off.",
    ],
  },
  {
    date: "Nov 26, 2026",
    title: "Account Pool & Provider Reliability",
    items: [
      "Added Spread vs Fill first account pool routing supporting up to 100 accounts per provider.",
      "Claude Code automatic recovery when a saved session ID is no longer found on disk.",
      "Workflow templates: Morning brief, Answer new issues, Weekly report, Price watch, Post with a picture, and Blank canvas.",
    ],
  },
];

const CREDIT_PACKS = [
  { id: "starter", name: "Starter", credits: 25, priceUsd: 5, perCredit: "$0.20 / credit", gradient: "from-sky-500/20 to-indigo-500/15 border-sky-500/35", badge: "Popular" },
  { id: "builder", name: "Builder", credits: 100, priceUsd: 16, perCredit: "$0.16 / credit", gradient: "from-violet-500/20 to-fuchsia-500/15 border-violet-500/35", badge: "Save 20%" },
  { id: "crew", name: "Crew Pack", credits: 500, priceUsd: 65, perCredit: "$0.13 / credit", gradient: "from-amber-500/20 to-orange-500/15 border-amber-500/35", badge: "Best value" },
];

export function CommandPaletteModal({
  open,
  onClose,
  onNewAgent,
}: {
  open: boolean;
  onClose: () => void;
  onNewAgent: () => void;
}) {
  const store = useStore();
  const [query, setQuery] = useState("");

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const entries: { id: string; group: string; label: string; sub?: string; icon: React.ReactNode; run: () => void }[] = [
      { id: "nav-command-center", group: "Views", label: "Command Center", sub: "Inbox approvals, fleet healthcheck & shared brain", icon: <Section3DIcon name="tasks" size="xs" />, run: () => store.setView({ kind: "command-center" }) },
      { id: "nav-marketplace", group: "Views", label: "Crew Marketplace", sub: "24+ ready bots, Dr. Eggbot Architect & safe template export", icon: <Section3DIcon name="agents" size="xs" />, run: () => store.setView({ kind: "marketplace" }) },
      { id: "nav-teams", group: "Views", label: "Agent Teams", sub: "Multi-agent crews & Create -> Trial -> Validate -> Recheck quality loops", icon: <Section3DIcon name="teams" size="xs" />, run: () => store.setView({ kind: "teams" }) },
      { id: "nav-workflows", group: "Views", label: "Workflows", sub: "Templates, canvas & schedules", icon: <Section3DIcon name="workflows" size="xs" />, run: () => store.setView({ kind: "workflows" }) },
      { id: "nav-threads", group: "Views", label: "Threads", sub: "Triage & quick dispatch", icon: <Section3DIcon name="threads" size="xs" />, run: () => store.setView({ kind: "threads" }) },
      { id: "nav-skills", group: "Views", label: "Skill Factory", sub: "Create, auto-generate & assign skills to any agent", icon: <Section3DIcon name="skills" size="xs" />, run: () => store.setView({ kind: "skills" }) },
      { id: "nav-composio", group: "Views", label: "Composio Apps", sub: "1,176+ apps, Higgsfield MCP, YouTube, TikTok & Social", icon: <Section3DIcon name="composio" size="xs" />, run: () => store.setView({ kind: "composio" }) },
      { id: "nav-usage", group: "Views", label: "Usage", sub: "Cost & token analytics", icon: <Section3DIcon name="usage" size="xs" />, run: () => store.setView({ kind: "usage" }) },
      { id: "nav-library", group: "Views", label: "Library", sub: "Workspace files & attachments", icon: <Section3DIcon name="library" size="xs" />, run: () => store.setView({ kind: "library" }) },
      { id: "nav-browser", group: "Views", label: "Virtual Browser", sub: "Live Chromium & Computer Use", icon: <Section3DIcon name="browser" size="xs" />, run: () => store.setView({ kind: "browser" }) },
      { id: "nav-agents", group: "Views", label: "Agents", sub: "Manage AI teammates", icon: <Section3DIcon name="agents" size="xs" />, run: () => store.setView({ kind: "agents" }) },
      { id: "nav-tasks", group: "Views", label: "Tasks", sub: "Queue & running turns", icon: <Section3DIcon name="tasks" size="xs" />, run: () => store.setView({ kind: "tasks" }) },
      { id: "nav-rea", group: "Views", label: "Craft & REA Studio", sub: "Clean-Room & Deep reverse engineering, Evidence Ledger & Parity", icon: <Section3DIcon name="rea" size="xs" />, run: () => store.setView({ kind: "rea" }) },
      { id: "nav-security", group: "Views", label: "Security Posture & Guardrails", sub: "Agentic/MCP guardrails, built-in skill package scanner, DLP, audit & access controls", icon: <Section3DIcon name="providers" size="xs" />, run: () => store.setView({ kind: "security" }) },
      { id: "nav-settings", group: "Views", label: "Your settings", sub: "Appearance, voice, profile, notifications", icon: <Section3DIcon name="settings" size="xs" />, run: () => store.setView({ kind: "settings", scope: "user", tab: "general" }) },
      { id: "nav-server-settings", group: "Views", label: "Local server settings", sub: "Providers, privacy, account pool, skills", icon: <Section3DIcon name="providers" size="xs" />, run: () => store.setView({ kind: "settings", scope: "server", tab: "server-general" }) },
      { id: "act-new-agent", group: "Actions", label: "New AI teammate", sub: "Create an agent", icon: <Plus size={15} />, run: onNewAgent },
    ];

    const teamChannelIds = new Set(store.teams.map((t) => t.conversationId));
    for (const conv of store.conversations) {
      if (conv.archived || conv.teamId || teamChannelIds.has(conv.id)) continue;
      if (conv.kind === "dm" && conv.agentIds.length === 1) {
        const ag = store.agents.find((a) => a.id === conv.agentIds[0]);
        if (isTeamOnlyAgent(ag)) continue;
      }
      entries.push({
        id: `conv-${conv.id}`,
        group: "Chats",
        label: conv.title,
        sub: conv.lastMessagePreview ?? (conv.kind === "channel" ? "Channel" : "Direct message"),
        icon: conv.kind === "channel" ? <Hash size={15} /> : <MessageSquare size={15} />,
        run: () => {
          store.setActiveConversationId(conv.id);
          store.setView({ kind: "chat", conversationId: conv.id });
        },
      });
    }

    for (const wf of store.workflows) {
      entries.push({
        id: `wf-${wf.id}`,
        group: "Workflows",
        label: wf.name,
        sub: wf.description,
        icon: <Section3DIcon name="workflows" size="xs" />,
        run: () => store.setView({ kind: "workflows", workflowId: wf.id }),
      });
    }

    for (const tm of store.teams) {
      entries.push({
        id: `team-${tm.id}`,
        group: "Teams",
        label: `${tm.icon} ${tm.name}`,
        sub: `${tm.members.length} members · ${tm.principles.loopMode}`,
        icon: <Section3DIcon name="teams" size="xs" />,
        run: () => store.setView({ kind: "teams", teamId: tm.id }),
      });
    }

    if (!q) return entries.slice(0, 14);
    return entries.filter((item) => item.label.toLowerCase().includes(q) || (item.sub ?? "").toLowerCase().includes(q));
  }, [query, store, onNewAgent]);

  return (
    <Modal open={open} onClose={onClose} title="Search everything" width="max-w-lg">
      <div className="space-y-3">
        <div className="relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a chat, workflow, agent, file, or setting…"
            className="pl-9 h-10"
            autoFocus
          />
        </div>
        <div className="max-h-80 overflow-y-auto divide-y divide-ink-800/60">
          {items.map((item) => (
            <button
              key={item.id}
              onClick={() => {
                item.run();
                onClose();
              }}
              className="w-full flex items-center gap-3 px-2.5 py-2.5 rounded-lg hover:bg-ink-800 text-left transition-colors"
            >
              <span className="text-ink-400">{item.icon}</span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-ink-100 truncate">{item.label}</div>
                {item.sub && <div className="text-xs text-ink-400 truncate">{item.sub}</div>}
              </div>
              <Badge tone="neutral">{item.group}</Badge>
            </button>
          ))}
          {items.length === 0 && <div className="py-8 text-center text-xs text-ink-400">No matches found.</div>}
        </div>
      </div>
    </Modal>
  );
}

export function KeyboardShortcutsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Keyboard shortcuts" width="max-w-md">
      <div className="divide-y divide-ink-800/60">
        {KEYBOARD_SHORTCUTS.map((s) => (
          <div key={s.label} className="py-2.5 flex items-center justify-between gap-3">
            <span className="text-sm text-ink-200">{s.label}</span>
            <div className="flex items-center gap-1 shrink-0">
              {s.keys.map((k) => (
                <kbd
                  key={k}
                  className="px-2 py-0.5 text-[11px] font-mono rounded-md bg-ink-800 border border-ink-700 text-ink-200"
                >
                  {k}
                </kbd>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}

export function WhatsNewModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="What's new in OpenCrew" width="max-w-xl">
      <div className="space-y-5 max-h-[65vh] overflow-y-auto pr-1">
        {CHANGELOG_ENTRIES.map((release) => (
          <div key={release.title} className="border-b border-ink-800 pb-4 last:border-0">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h3 className="text-sm font-semibold text-ink-100">{release.title}</h3>
              <span className="text-xs text-ink-400">{release.date}</span>
            </div>
            <ul className="space-y-1.5 text-xs text-ink-300 list-disc pl-4">
              {release.items.map((item) => (
                <li key={item} className="leading-relaxed">{item}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Modal>
  );
}

export function BuyCreditsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const store = useStore();
  const [busyId, setBusyId] = useState<string | null>(null);

  const buy = async (pack: (typeof CREDIT_PACKS)[number]) => {
    setBusyId(pack.id);
    try {
      await store.request({ type: "billing.buyCredits", credits: pack.credits, label: `${pack.name} (${pack.credits} credits)` });
      store.pushToast("success", `Added ${pack.credits} credits to your workspace balance.`);
      onClose();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Buy credits" width="max-w-xl">
      <div className="space-y-4">
        <p className="text-xs text-ink-400">
          Credits power hosted models, background workflow triggers, and mobile relay. Choose a pack below to top up your local workspace balance.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {CREDIT_PACKS.map((pack) => (
            <div
              key={pack.id}
              className={cx("rounded-xl border p-4 bg-gradient-to-br flex flex-col justify-between gap-3", pack.gradient)}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-ink-100">{pack.name}</span>
                  <Badge tone="purple">{pack.badge}</Badge>
                </div>
                <div className="mt-3 text-2xl font-bold text-ink-100">{pack.credits} credits</div>
                <div className="text-xs text-ink-300 mt-1">${pack.priceUsd} · {pack.perCredit}</div>
              </div>
              <Button variant="primary" size="sm" onClick={() => void buy(pack)} disabled={busyId === pack.id}>
                {busyId === pack.id ? "Adding…" : `Add $${pack.priceUsd}`}
              </Button>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
