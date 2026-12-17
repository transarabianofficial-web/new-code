import { useMemo, useState } from "react";
import {
  Brain,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Edit3,
  HeartPulse,
  Inbox,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Store,
  Trash2,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import type {
  FleetHealthReport,
  PendingApproval,
  SharedBrainEntry,
} from "@opencrew/contracts";
import { Avatar, Badge, Button, Card, Input, SectionHeader, SectionTitle, Select, Textarea } from "../components/ui";
import { cx, timeAgo } from "../lib/format";
import { useStore } from "../lib/store";

const CATEGORY_TONES: Record<PendingApproval["category"], "red" | "yellow" | "blue" | "purple" | "neutral"> = {
  spend: "red",
  delete: "red",
  send: "blue",
  publish: "purple",
  auth: "yellow",
  merge: "yellow",
  other: "neutral",
};

const BRAIN_SECTIONS: SharedBrainEntry["section"][] = [
  "profile",
  "voice",
  "business",
  "rules",
  "projects",
  "corrections",
];

const MEMORY_EXTRACTION_PROMPT = `Export everything you remember about me in clean bullet sections:
[Profile] name, role, location, timezone
[Voice] tone, formatting habits, pet peeves
[Business] company, products, customers, pricing
[Rules] hard boundaries, approvals required, tools preferred
[Projects] active projects, repos, deadlines
[Corrections] mistakes I asked you to stop making`;

export function CommandCenterView() {
  const store = useStore();
  const [tab, setTab] = useState<"inbox" | "health" | "brain">("inbox");
  const [statusFilter, setStatusFilter] = useState<"pending" | "all">("pending");
  const [editingApprovalId, setEditingApprovalId] = useState<string | null>(null);
  const [editedPayload, setEditedPayload] = useState("");
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  // Fleet audit
  const [auditReport, setAuditReport] = useState<FleetHealthReport | null>(null);
  const [auditing, setAuditing] = useState(false);
  const [fixingId, setFixingId] = useState<string | null>(null);

  // Shared brain & memory import
  const [importBlob, setImportBlob] = useState("");
  const [importSource, setImportSource] = useState<"ChatGPT" | "Claude" | "Grok" | "Gemini" | "Manual">("ChatGPT");
  const [importing, setImporting] = useState(false);
  const [newSection, setNewSection] = useState<SharedBrainEntry["section"]>("rules");
  const [newTitle, setNewTitle] = useState("");
  const [newContent, setNewContent] = useState("");

  // Stage quick test gate
  const [stageOpen, setStageOpen] = useState(false);
  const [stageAgentId, setStageAgentId] = useState("");
  const [stageCategory, setStageCategory] = useState<PendingApproval["category"]>("send");
  const [stageTitle, setStageTitle] = useState("");
  const [stagePayload, setStagePayload] = useState("");

  const pendingApprovals = useMemo(
    () => store.approvals.filter((a) => a.status === "pending"),
    [store.approvals],
  );
  const visibleApprovals = useMemo(
    () =>
      (statusFilter === "pending" ? pendingApprovals : store.approvals)
        .slice()
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [pendingApprovals, store.approvals, statusFilter],
  );

  const quietSkips = useMemo(
    () => store.workflows.reduce((sum, w) => sum + (w.quietSkipsCount ?? 0), 0),
    [store.workflows],
  );
  const estimatedTokensSaved = useMemo(
    () =>
      store.workflows.reduce((sum, w) => sum + (w.estimatedTokensSaved ?? 0), 0) +
      (store.openjev?.allowance?.estimatedFrontierTokensSaved ?? 0),
    [store.workflows, store.openjev?.allowance?.estimatedFrontierTokensSaved],
  );

  const resolveApproval = async (
    item: PendingApproval,
    decision: "approved" | "rejected",
    overridePayload?: string,
  ) => {
    setResolvingId(item.id);
    try {
      await store.request({
        type: "approval.resolve",
        id: item.id,
        decision: overridePayload && decision === "approved" ? "edited" : decision,
        editedPayload: overridePayload,
      });
      setEditingApprovalId(null);
    } catch (error) {
      store.pushToast("error", error instanceof Error ? error.message : "Unable to resolve approval");
    } finally {
      setResolvingId(null);
    }
  };

  const runAudit = async () => {
    setAuditing(true);
    try {
      const report = await store.request<FleetHealthReport>({ type: "fleet.audit" });
      setAuditReport(report);
    } finally {
      setAuditing(false);
    }
  };

  const applyAuditFix = async (findingId: string) => {
    setFixingId(findingId);
    try {
      const res = await store.request<{ report: FleetHealthReport }>({
        type: "fleet.applyFix",
        findingId,
      });
      if (res?.report) setAuditReport(res.report);
    } finally {
      setFixingId(null);
    }
  };

  const importExternalMemories = async () => {
    if (!importBlob.trim()) return;
    setImporting(true);
    try {
      const res = await store.request<{ entries: SharedBrainEntry[] }>({
        type: "brain.importText",
        rawText: importBlob,
        sourceName: importSource,
      });
      setImportBlob("");
      store.pushToast("success", `Imported ${res?.entries?.length ?? 0} section(s) into Shared Brain.`);
    } finally {
      setImporting(false);
    }
  };

  const addBrainEntry = async () => {
    if (!newTitle.trim() || !newContent.trim()) return;
    await store.request({
      type: "brain.upsert",
      entry: {
        section: newSection,
        title: newTitle.trim(),
        content: newContent.trim(),
        source: "manual",
      },
    });
    setNewTitle("");
    setNewContent("");
  };

  const stageApproval = async () => {
    const agentId = stageAgentId || store.agents[0]?.id;
    if (!agentId || !stageTitle.trim() || !stagePayload.trim()) return;
    await store.request({
      type: "approval.create",
      agentId,
      category: stageCategory,
      title: stageTitle.trim(),
      summary: `${stageCategory.toUpperCase()} action waiting for review`,
      payloadPreview: stagePayload.trim(),
    });
    setStageTitle("");
    setStagePayload("");
    setStageOpen(false);
  };

  return (
    <div className="h-full overflow-y-auto px-6 py-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <SectionHeader
          icon="tasks"
          title="Command Center"
          subtitle="Inbox-first approval queue, Dr. Eggbot fleet healthcheck, shared team brain, and zero-token idle savings."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => store.setView({ kind: "marketplace" })}>
                <Store size={14} />
                Crew Marketplace
              </Button>
              <Button variant="secondary" size="sm" onClick={() => store.setView({ kind: "rea" })}>
                <Wrench size={14} />
                Craft & REA Studio
              </Button>
              <Button
                variant={store.securityConfig.emergencyKillSwitch ? "danger" : "secondary"}
                size="sm"
                onClick={() => store.setView({ kind: "security" })}
              >
                <ShieldAlert size={14} />
                {store.securityConfig.emergencyKillSwitch ? "Kill Switch Active" : "Security Posture"}
              </Button>
              <Button variant="primary" size="sm" onClick={() => setStageOpen((v) => !v)}>
                <Plus size={14} />
                Stage Approval Gate
              </Button>
            </div>
          }
        />

        {/* Top Efficiency KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Card className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-ink-400 font-medium">Waiting for You</p>
              <p className="text-2xl font-semibold text-ink-100 mt-1">{pendingApprovals.length}</p>
              <p className="text-[11px] text-ink-500 mt-0.5">Non-expiring gates</p>
            </div>
            <div className="h-10 w-10 rounded-xl bevel-tile flex items-center justify-center text-amber-400">
              <Inbox size={18} />
            </div>
          </Card>

          <Card className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-ink-400 font-medium">Quiet Skips</p>
              <p className="text-2xl font-semibold text-ink-100 mt-1">{quietSkips}</p>
              <p className="text-[11px] text-emerald-400 mt-0.5">0 frontier tokens burned</p>
            </div>
            <div className="h-10 w-10 rounded-xl bevel-tile flex items-center justify-center text-emerald-400">
              <Zap size={18} />
            </div>
          </Card>

          <Card className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-ink-400 font-medium">Tokens Saved</p>
              <p className="text-2xl font-semibold text-ink-100 mt-1">{estimatedTokensSaved.toLocaleString()}</p>
              <p className="text-[11px] text-ink-500 mt-0.5">Quiet gates + OpenJev</p>
            </div>
            <div className="h-10 w-10 rounded-xl bevel-tile flex items-center justify-center text-sky-400">
              <Sparkles size={18} />
            </div>
          </Card>

          <Card className="p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-ink-400 font-medium">Shared Brain</p>
              <p className="text-2xl font-semibold text-ink-100 mt-1">{store.sharedBrain.length}</p>
              <p className="text-[11px] text-ink-500 mt-0.5">Sections synced across {store.agents.length} bots</p>
            </div>
            <div className="h-10 w-10 rounded-xl bevel-tile flex items-center justify-center text-violet-400">
              <Brain size={18} />
            </div>
          </Card>
        </div>

        {/* Stage Approval Drawer */}
        {stageOpen && (
          <Card className="p-4 space-y-3 border border-amber-500/30">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-ink-100">Stage Ask-First Approval Gate</span>
              <button onClick={() => setStageOpen(false)} className="text-ink-400 hover:text-ink-100">
                <X size={15} />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <Select value={stageAgentId || store.agents[0]?.id || ""} onChange={(e) => setStageAgentId(e.target.value)}>
                {store.agents.map((ag) => (
                  <option key={ag.id} value={ag.id}>
                    {ag.name}
                  </option>
                ))}
              </Select>
              <Select value={stageCategory} onChange={(e) => setStageCategory(e.target.value as PendingApproval["category"])}>
                <option value="send">send (Email / DM / Post)</option>
                <option value="spend">spend (Purchase / Billing)</option>
                <option value="publish">publish (Deploy / PR / Release)</option>
                <option value="delete">delete (Destructive change)</option>
                <option value="auth">auth (External login / token)</option>
              </Select>
              <Input
                value={stageTitle}
                onChange={(e) => setStageTitle(e.target.value)}
                placeholder="Action title (e.g. Send Q4 follow-up email)"
              />
            </div>
            <Textarea
              rows={3}
              value={stagePayload}
              onChange={(e) => setStagePayload(e.target.value)}
              placeholder="Exact outbound draft, SQL query, or diff preview for the user to inspect or edit before execution..."
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setStageOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" onClick={stageApproval} disabled={!stageTitle.trim() || !stagePayload.trim()}>
                Queue for Approval
              </Button>
            </div>
          </Card>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-800 pb-2">
          <Button
            variant={tab === "inbox" ? "primary" : "ghost"}
            size="sm"
            onClick={() => setTab("inbox")}
          >
            <Inbox size={14} />
            Waiting for You ({pendingApprovals.length})
          </Button>
          <Button
            variant={tab === "health" ? "primary" : "ghost"}
            size="sm"
            onClick={() => {
              setTab("health");
              if (!auditReport && !auditing) void runAudit();
            }}
          >
            <HeartPulse size={14} />
            Dr. Eggbot Healthcheck
          </Button>
          <Button
            variant={tab === "brain" ? "primary" : "ghost"}
            size="sm"
            onClick={() => setTab("brain")}
          >
            <Brain size={14} />
            Shared Brain & Memory Import
          </Button>
        </div>

        {/* TAB 1: INBOX-FIRST APPROVAL QUEUE */}
        {tab === "inbox" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <SectionTitle icon="runs">
                {statusFilter === "pending" ? "Pending Human Approvals" : "All Approval Decisions"}
              </SectionTitle>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant={statusFilter === "pending" ? "secondary" : "ghost"}
                  onClick={() => setStatusFilter("pending")}
                >
                  Pending ({pendingApprovals.length})
                </Button>
                <Button
                  size="sm"
                  variant={statusFilter === "all" ? "secondary" : "ghost"}
                  onClick={() => setStatusFilter("all")}
                >
                  All ({store.approvals.length})
                </Button>
              </div>
            </div>

            {visibleApprovals.length === 0 ? (
              <Card className="p-8 text-center space-y-2">
                <CheckCircle2 size={28} className="mx-auto text-emerald-400" />
                <p className="text-sm font-medium text-ink-100">Inbox clear — nothing waiting on you.</p>
                <p className="text-xs text-ink-400 max-w-md mx-auto">
                  Review requests before approving. Enforcement varies by provider and tool; live provider requests can expire.
                </p>
              </Card>
            ) : (
              <div className="space-y-3">
                {visibleApprovals.map((item) => {
                  const isEditing = editingApprovalId === item.id;
                  const agent = store.agents.find((a) => a.id === item.agentId);
                  return (
                    <Card key={item.id} className="p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <Avatar value={item.agentAvatar || agent?.avatar || "/avatars/atlas.png"} size={36} color={agent?.color} />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-ink-100">{item.title}</span>
                              <Badge tone={CATEGORY_TONES[item.category]}>{item.category}</Badge>
                              <Badge
                                tone={
                                  item.status === "pending"
                                    ? "yellow"
                                    : item.status === "approved" || item.status === "edited"
                                      ? "green"
                                      : "red"
                                }
                              >
                                {item.status}
                              </Badge>
                              {item.costEstimate && <Badge tone="neutral">{item.costEstimate}</Badge>}
                            </div>
                            <p className="text-xs text-ink-400 mt-0.5">
                              {item.agentName} · {item.targetAccount ? `Target: ${item.targetAccount} · ` : ""}
                              {timeAgo(item.createdAt)}
                            </p>
                          </div>
                        </div>

                        {item.status === "pending" && (
                          <div className="flex flex-wrap items-center gap-2">
                            {item.source !== "acp-permission" && <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                if (isEditing) {
                                  setEditingApprovalId(null);
                                } else {
                                  setEditingApprovalId(item.id);
                                  setEditedPayload(item.payloadPreview);
                                }
                              }}
                            >
                              <Edit3 size={13} />
                              {isEditing ? "Cancel Edit" : "Edit Payload"}
                            </Button>}
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={resolvingId === item.id}
                              onClick={() => resolveApproval(item, "rejected")}
                            >
                              <X size={13} />
                              Reject
                            </Button>
                            <Button
                              size="sm"
                              variant="primary"
                              disabled={resolvingId === item.id}
                              onClick={() =>
                                resolveApproval(item, "approved", isEditing ? editedPayload : undefined)
                              }
                            >
                              <Check size={13} />
                              {isEditing ? "Save & Approve" : item.source === "acp-permission" ? "Approve Request" : "Approve & Execute"}
                            </Button>
                          </div>
                        )}
                      </div>

                      {item.source === "acp-permission" && <p className="text-xs text-amber-300">{item.summary}</p>}
                      {isEditing ? (
                        <Textarea
                          rows={5}
                          value={editedPayload}
                          onChange={(e) => setEditedPayload(e.target.value)}
                          className="font-mono text-xs"
                        />
                      ) : (
                        <pre className="p-3 rounded-xl bg-ink-950/70 border border-ink-800 text-xs text-ink-200 whitespace-pre-wrap font-mono max-h-56 overflow-y-auto">
                          {item.payloadPreview}
                        </pre>
                      )}
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: DR. EGGBOT FLEET HEALTHCHECK & USAGE-HOG BUSTER */}
        {tab === "health" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SectionTitle icon="insights">Fleet Audit & Token-Waste Scanner</SectionTitle>
              <Button size="sm" variant="primary" onClick={runAudit} disabled={auditing}>
                <RefreshCw size={13} className={cx(auditing && "animate-spin")} />
                {auditing ? "Scanning Fleet..." : "Re-run Fleet Healthcheck"}
              </Button>
            </div>

            {auditReport && (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <Card className="p-4">
                    <p className="text-[11px] uppercase tracking-wider text-ink-400">Audit Summary</p>
                    <p className="text-sm font-semibold text-ink-100 mt-1">{auditReport.summary}</p>
                    <p className="text-xs text-ink-400 mt-1">
                      Analyzed {auditReport.totalTokensAnalyzed.toLocaleString()} tokens
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-[11px] uppercase tracking-wider text-ink-400">Weekly Savings Potential</p>
                    <p className="text-2xl font-semibold text-amber-300 mt-1">
                      {auditReport.potentialWeeklyTokensSaved.toLocaleString()} tok/wk
                    </p>
                    <p className="text-xs text-ink-400 mt-1">Fixable with 1-click optimizations below</p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-[11px] uppercase tracking-wider text-ink-400">Open Findings</p>
                    <p className="text-2xl font-semibold text-ink-100 mt-1">{auditReport.findings.length}</p>
                    <p className="text-xs text-ink-400 mt-1">Quiet-gate, anti-job, OpenJev & skill opportunities</p>
                  </Card>
                </div>

                <div className="space-y-2.5">
                  {auditReport.findings.length === 0 ? (
                    <Card className="p-6 text-center text-sm text-emerald-300">
                      No findings in this audit. This does not verify that every workflow or agent is configured correctly.
                    </Card>
                  ) : (
                    auditReport.findings.map((f) => (
                      <Card key={f.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <ShieldAlert
                              size={15}
                              className={
                                f.severity === "high"
                                  ? "text-red-400"
                                  : f.severity === "medium"
                                    ? "text-amber-400"
                                    : "text-sky-400"
                              }
                            />
                            <span className="text-sm font-semibold text-ink-100">{f.title}</span>
                            <Badge tone={f.severity === "high" ? "red" : f.severity === "medium" ? "yellow" : "blue"}>
                              {f.kind}
                            </Badge>
                            {f.estimatedTokensSavedPerWeek > 0 && (
                              <Badge tone="green">Saves ~{f.estimatedTokensSavedPerWeek.toLocaleString()} tok/wk</Badge>
                            )}
                          </div>
                          <p className="text-xs text-ink-400">{f.detail}</p>
                        </div>
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={fixingId === f.id || f.suggestedFix.actionType === "compress-instructions"}
                          title={f.suggestedFix.actionType === "compress-instructions" ? "Open the agent profile and review its instructions manually; automatic trimming is disabled." : undefined}
                          onClick={() => applyAuditFix(f.id)}
                        >
                          <Wrench size={13} />
                          {fixingId === f.id ? "Applying..." : f.suggestedFix.label}
                        </Button>
                      </Card>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 3: SHARED BRAIN LEDGER & EXTERNAL MEMORY IMPORT */}
        {tab === "brain" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-ink-100">1-Click Memory Import (ChatGPT / Claude / Grok / Gemini)</h3>
                  <p className="text-xs text-ink-400 mt-0.5">
                    Copy this prompt into your old AI chat, paste its reply below, and every OpenCrew teammate inherits your context immediately.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    void navigator.clipboard?.writeText(MEMORY_EXTRACTION_PROMPT);
                    store.pushToast("success", "Copied extraction prompt to clipboard.");
                  }}
                >
                  <ClipboardCopy size={13} />
                  Copy Prompt
                </Button>
              </div>
              <pre className="p-2.5 rounded-xl bg-ink-950/70 border border-ink-800 text-[11px] text-ink-300 whitespace-pre-wrap font-mono">
                {MEMORY_EXTRACTION_PROMPT}
              </pre>
              <div className="flex items-center gap-2">
                <Select
                  value={importSource}
                  onChange={(e) => setImportSource(e.target.value as typeof importSource)}
                  className="w-40"
                >
                  <option value="ChatGPT">From ChatGPT</option>
                  <option value="Claude">From Claude</option>
                  <option value="Grok">From Grok</option>
                  <option value="Gemini">From Gemini</option>
                  <option value="Manual">Manual Notes</option>
                </Select>
                <span className="text-xs text-ink-400">Parsed locally with zero tokens</span>
              </div>
              <Textarea
                rows={5}
                value={importBlob}
                onChange={(e) => setImportBlob(e.target.value)}
                placeholder="Paste your exported memory text here..."
              />
              <div className="flex justify-end">
                <Button variant="primary" size="sm" onClick={importExternalMemories} disabled={importing || !importBlob.trim()}>
                  <Sparkles size={13} />
                  {importing ? "Importing..." : "Import into Shared Brain"}
                </Button>
              </div>
            </Card>

            <Card className="p-4 space-y-3">
              <h3 className="text-sm font-semibold text-ink-100">Shared Brain Entries (`shared-ledger/BRAIN.md`)</h3>
              <div className="grid grid-cols-3 gap-2">
                <Select value={newSection} onChange={(e) => setNewSection(e.target.value as SharedBrainEntry["section"])}>
                  {BRAIN_SECTIONS.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                </Select>
                <Input
                  className="col-span-2"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Entry title (e.g. Brand voice)"
                />
              </div>
              <Textarea
                rows={2}
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                placeholder="Concise rule or context shared with every bot..."
              />
              <div className="flex justify-end">
                <Button size="sm" variant="secondary" onClick={addBrainEntry} disabled={!newTitle.trim() || !newContent.trim()}>
                  <Plus size={13} />
                  Save Shared Fact
                </Button>
              </div>

              <div className="space-y-2 max-h-72 overflow-y-auto pr-1 pt-2 border-t border-ink-800">
                {store.sharedBrain.length === 0 ? (
                  <p className="text-xs text-ink-500 text-center py-4">No shared brain entries yet — import or add one above.</p>
                ) : (
                  store.sharedBrain.map((entry) => (
                    <div key={entry.id} className="p-2.5 rounded-xl bg-ink-950/60 border border-ink-800 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <Badge tone="purple">{entry.section}</Badge>
                          <span className="text-xs font-medium text-ink-100">{entry.title}</span>
                          {entry.source && <Badge tone="neutral">{entry.source}</Badge>}
                        </div>
                        <button
                          onClick={() => store.request({ type: "brain.remove", id: entry.id })}
                          className="text-ink-500 hover:text-red-400"
                          title="Delete shared brain entry"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                      <p className="text-xs text-ink-300 whitespace-pre-wrap">{entry.content}</p>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
