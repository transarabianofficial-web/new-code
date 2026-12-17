import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  ExternalLink,
  Eye,
  FileCode2,
  FolderArchive,
  Layers,
  Play,
  Shield,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { ReaCraftMode, ReaCraftProject } from "@opencrew/contracts";
import { SubSectionIcon } from "../components/Bevel3DIcons";
import { Avatar, Badge, Button, Card, Input, SectionHeader, Select, Textarea } from "../components/ui";
import { cx, timeAgo } from "../lib/format";
import { useStandaloneAgents, useStore } from "../lib/store";

const TARGETS = [
  { id: "web", label: "Website / Web App", icon: <SubSectionIcon name="computer-use" size="sm" active />, hint: "3-viewport capture, DOM palette, network & OpenAPI" },
  { id: "electron", label: "Electron / ASAR", icon: <SubSectionIcon name="code" size="sm" active />, hint: "ASAR archive & bundle manifest" },
  { id: "binary", label: "Native Binary", icon: <SubSectionIcon name="terminal" size="sm" active />, hint: "ELF / PE / Mach-O / WASM headers & symbols" },
  { id: "database", label: "Archive / SQLite", icon: <Database size={15} className="text-sky-400" />, hint: "ZIP manifest, APK/IPA & SQLite table catalog" },
];

const STAGES: ReaCraftProject["stage"][] = ["study", "build", "check", "ready"];

export function ReaView() {
  const store = useStore();
  const standaloneAgents = useStandaloneAgents();
  const [agentId, setAgentId] = useState(standaloneAgents[0]?.id ?? store.agents[0]?.id ?? "");
  const [target, setTarget] = useState("");
  const [question, setQuestion] = useState("");
  const [mode, setMode] = useState<ReaCraftMode>("clean-room");
  const [runningInspect, setRunningInspect] = useState(false);
  const [runningAgent, setRunningAgent] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(store.craftProjects[0]?.id ?? null);
  const [drawerTab, setDrawerTab] = useState<"evidence" | "unknowns" | "parity">("evidence");
  const [previewUrl, setPreviewUrl] = useState("");
  const [checkingParity, setCheckingParity] = useState(false);
  const [resultNote, setResultNote] = useState<string | null>(null);

  const reaMcp = store.mcpServers.find((m) => m.id === "mcp_rea");
  const craftMcp = store.mcpServers.find((m) => m.id === "mcp_craft_rea");

  useEffect(() => {
    if (!agentId && (standaloneAgents[0]?.id || store.agents[0]?.id)) {
      setAgentId(standaloneAgents[0]?.id ?? store.agents[0]?.id ?? "");
    }
  }, [agentId, standaloneAgents, store.agents]);

  useEffect(() => {
    if (!selectedProjectId && store.craftProjects.length > 0) {
      setSelectedProjectId(store.craftProjects[0]!.id);
    }
  }, [selectedProjectId, store.craftProjects]);

  const selectedProject = useMemo(
    () => store.craftProjects.find((p) => p.id === selectedProjectId) ?? store.craftProjects[0] ?? null,
    [store.craftProjects, selectedProjectId],
  );

  const runInstantInspection = async () => {
    if (!agentId || !target.trim() || !question.trim()) return;
    setRunningInspect(true);
    setResultNote(null);
    try {
      const project = await store.request<ReaCraftProject>({
        type: "craft.start",
        agentId,
        target: target.trim(),
        question: question.trim(),
        mode,
      });
      if (project?.id) setSelectedProjectId(project.id);
      setResultNote(`Evidence ledger generated (${project.evidence.length} artifacts, ${project.unknowns.length} unknowns).`);
    } catch (error) {
      setResultNote(error instanceof Error ? error.message : String(error));
    } finally {
      setRunningInspect(false);
    }
  };

  const runFullAgentInvestigation = async () => {
    if (!agentId || !target.trim() || !question.trim()) return;
    setRunningAgent(true);
    try {
      const data = (await store.request({
        type: "rea.analyze",
        agentId,
        target: target.trim(),
        question: question.trim(),
      })) as { taskId: string };
      setResultNote(`Full agent investigation queued (${data.taskId}). Follow progress in agent chat.`);
      const conv = store.conversations.find((c) => c.kind === "dm" && c.agentIds[0] === agentId);
      if (conv) {
        store.setActiveConversationId(conv.id);
        setTimeout(() => store.setView({ kind: "chat" }), 600);
      }
    } catch (error) {
      setResultNote(error instanceof Error ? error.message : String(error));
    } finally {
      setRunningAgent(false);
    }
  };

  const toggleProjectMode = async (proj: ReaCraftProject) => {
    const nextMode: ReaCraftMode = proj.mode === "clean-room" ? "deep" : "clean-room";
    await store.request({ type: "craft.toggleMode", id: proj.id, mode: nextMode });
  };

  const checkParity = async (proj: ReaCraftProject) => {
    setCheckingParity(true);
    try {
      await store.request({
        type: "craft.checkParity",
        id: proj.id,
        previewUrl: previewUrl.trim() || undefined,
      });
      setDrawerTab("parity");
    } finally {
      setCheckingParity(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-6 py-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <SectionHeader
          icon="rea"
          title="Craft & REA Studio"
          subtitle="Evidence-first reverse engineering & clean-room reconstruction (Study → Build → Check → Ready)."
          actions={
            <div className="flex items-center gap-2">
              <Badge tone={craftMcp?.enabled ? "green" : "neutral"}>
                {craftMcp?.enabled ? "mcp_craft_rea active" : "mcp_craft_rea standby"}
              </Badge>
              <Avatar
                value={store.agents.find((a) => a.id === agentId)?.avatar ?? "/avatars/scout.png"}
                size={44}
                color="#8b5cf6"
                status={store.agents.find((a) => a.id === agentId)?.status}
              />
            </div>
          }
        />

        {/* Target Studio Input Card */}
        <Card className="p-5 space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {TARGETS.map((item) => (
              <div key={item.id} className="rounded-xl border border-ink-800 bg-ink-900/70 p-3">
                <div className="flex items-center gap-2 text-xs font-medium text-ink-200">
                  {item.icon} {item.label}
                </div>
                <p className="text-[11px] text-ink-500 mt-1 leading-snug">{item.hint}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-[200px_1fr_auto] gap-3 items-end">
            <div>
              <label className="text-xs font-medium text-ink-300">Specialist Agent</label>
              <Select value={agentId} onChange={(e) => setAgentId(e.target.value)} className="mt-1 w-full">
                <option value="">Select an agent</option>
                {(standaloneAgents.length > 0 ? standaloneAgents : store.agents).map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {agent.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="text-xs font-medium text-ink-300">Target URL, Binary, ASAR, ZIP or SQLite Path</label>
              <Input
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="https://example.com or /path/to/app.asar or ./dist/app.sqlite"
                className="mt-1"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-ink-300 block mb-1">Inspection Mode</label>
              <div className="inline-flex rounded-xl border border-ink-800 bg-ink-950 p-0.5">
                <button
                  onClick={() => setMode("clean-room")}
                  className={cx(
                    "px-3 h-8 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5",
                    mode === "clean-room" ? "bg-[var(--color-accent)] text-white" : "text-ink-400 hover:text-ink-100",
                  )}
                >
                  <Shield size={12} />
                  Clean Room
                </button>
                <button
                  onClick={() => setMode("deep")}
                  className={cx(
                    "px-3 h-8 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5",
                    mode === "deep" ? "bg-violet-600 text-white" : "text-ink-400 hover:text-ink-100",
                  )}
                >
                  <Layers size={12} />
                  Deep
                </button>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-ink-400">
            {mode === "clean-room"
              ? "Clean-Room boundary: observes only public behavior, 3-viewport layout (375/768/1440), DOM palette/fonts, and network contracts. Never copies proprietary code."
              : "Deep inspection: examines binary headers (ELF/PE/Mach-O/WASM), ASAR manifests, archive inventories, and printable strings alongside runtime behavior."}
          </p>

          <div>
            <label className="text-xs font-medium text-ink-300">What should Craft & REA study and rebuild?</label>
            <Textarea
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              rows={2}
              placeholder="Study the UI, responsive breakpoints, API contract & state flow, log EVIDENCE.md, and scaffold a clean equivalent."
              className="mt-1"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="primary"
              onClick={() => void runInstantInspection()}
              disabled={runningInspect || !agentId || !target.trim() || !question.trim()}
            >
              <Sparkles size={13} />
              {runningInspect ? "Studying target..." : "Run Instant Study & Ledger"}
            </Button>
            <Button
              variant="secondary"
              onClick={() => void runFullAgentInvestigation()}
              disabled={runningAgent || !agentId || !target.trim() || !question.trim()}
            >
              <Play size={13} />
              {runningAgent ? "Queuing agent..." : "Launch Full Agent Rebuild"}
            </Button>
            {resultNote && <span className="text-xs text-emerald-300">{resultNote}</span>}
          </div>
        </Card>

        {/* Workspace Projects + Evidence Inspector */}
        {store.craftProjects.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-4">
            {/* Project List */}
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-400 px-1">
                Active Craft & REA Projects ({store.craftProjects.length})
              </p>
              {store.craftProjects.map((proj) => (
                <Card
                  key={proj.id}
                  onClick={() => setSelectedProjectId(proj.id)}
                  className={cx(
                    "p-3 cursor-pointer transition-all space-y-1.5",
                    selectedProject?.id === proj.id ? "ring-1 ring-[var(--color-accent)]" : "opacity-85 hover:opacity-100",
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-ink-100 truncate">{proj.title}</span>
                    <Badge tone={proj.mode === "clean-room" ? "green" : "purple"}>{proj.mode}</Badge>
                  </div>
                  <p className="text-[11px] text-ink-400 truncate">{proj.target}</p>
                  <div className="flex items-center justify-between text-[10px] text-ink-500">
                    <span>
                      {proj.targetType} · {proj.evidence.length} evidence
                    </span>
                    <span>{timeAgo(proj.updatedAt)}</span>
                  </div>
                </Card>
              ))}
            </div>

            {/* Selected Project Detail */}
            {selectedProject && (
              <Card className="p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-ink-100">{selectedProject.title}</h2>
                      <Badge tone={selectedProject.mode === "clean-room" ? "green" : "purple"}>
                        {selectedProject.mode}
                      </Badge>
                      <Badge tone="blue">{selectedProject.targetType}</Badge>
                      {typeof selectedProject.parityScore === "number" && (
                        <Badge tone="yellow">
                          Legacy heuristic {selectedProject.parityScore}/100
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-ink-400 mt-1">{selectedProject.question}</p>
                    {selectedProject.evidenceLedgerPath && <p className="text-xs text-ink-400 mt-1 break-all">Latest evidence snapshot: {selectedProject.evidenceLedgerPath}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="secondary" onClick={() => void toggleProjectMode(selectedProject)}>
                      Switch to {selectedProject.mode === "clean-room" ? "Deep" : "Clean-Room"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => store.request({ type: "craft.delete", id: selectedProject.id })}
                    >
                      <Trash2 size={13} />
                    </Button>
                  </div>
                </div>

                {/* 4-Stage Pipeline Bar */}
                <div className="grid grid-cols-4 gap-2">
                  {STAGES.map((st, idx) => {
                    const currentIdx = STAGES.indexOf(selectedProject.stage === "ready" ? "check" : selectedProject.stage);
                    const done = idx <= currentIdx;
                    return (
                      <div
                        key={st}
                        className={cx(
                          "px-3 py-2 rounded-xl border text-center text-xs font-medium capitalize",
                          done
                            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                            : "border-ink-800 bg-ink-950/50 text-ink-500",
                        )}
                      >
                        {idx + 1}. {st}
                      </div>
                    );
                  })}
                </div>

                <p className="text-xs text-ink-400">Readiness and parity are not independently verified; older “ready” labels were based on a heuristic.</p>

                {/* Sub-tabs */}
                <div className="flex flex-wrap items-center gap-2 border-b border-ink-800 pb-2">
                  <Button
                    size="sm"
                    variant={drawerTab === "evidence" ? "primary" : "ghost"}
                    onClick={() => setDrawerTab("evidence")}
                  >
                    <Eye size={13} />
                    Evidence Ledger ({selectedProject.evidence.length})
                  </Button>
                  <Button
                    size="sm"
                    variant={drawerTab === "unknowns" ? "primary" : "ghost"}
                    onClick={() => setDrawerTab("unknowns")}
                  >
                    <AlertTriangle size={13} />
                    Unknowns & Limits ({selectedProject.unknowns.length})
                  </Button>
                  <Button
                    size="sm"
                    variant={drawerTab === "parity" ? "primary" : "ghost"}
                    onClick={() => setDrawerTab("parity")}
                  >
                    <CheckCircle2 size={13} />
                    Preliminary Checklist
                  </Button>
                </div>

                {drawerTab === "evidence" && (
                  <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                    {selectedProject.evidence.map((ev) => (
                      <div key={ev.id} className="p-3 rounded-xl bg-ink-950/60 border border-ink-800 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <FileCode2 size={13} className="text-violet-400" />
                            <span className="text-xs font-semibold text-ink-100">{ev.title}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Badge tone="neutral">{ev.kind}</Badge>
                            {typeof ev.confidence === "number" && (
                              <Badge tone="green">{Math.round(ev.confidence * 100)}% conf</Badge>
                            )}
                          </div>
                        </div>
                        <p className="text-xs text-ink-300">{ev.summary}</p>
                        {ev.path && <p className="text-[11px] font-mono text-ink-500">Artifact: {ev.path}</p>}
                        {ev.data !== undefined && (
                          <pre className="p-2 rounded-lg bg-ink-950 text-[11px] font-mono text-ink-400 max-h-40 overflow-y-auto whitespace-pre-wrap">
                            {typeof ev.data === "string" ? ev.data : JSON.stringify(ev.data, null, 2)}
                          </pre>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {drawerTab === "unknowns" && (
                  <div className="space-y-3">
                    <div className="p-3 rounded-xl bg-ink-950/60 border border-ink-800 space-y-1.5">
                      <p className="text-xs font-semibold text-amber-300">Open Unknowns</p>
                      {selectedProject.unknowns.length === 0 ? (
                        <p className="text-xs text-ink-400">Zero open unknowns logged.</p>
                      ) : (
                        selectedProject.unknowns.map((u, i) => (
                          <p key={i} className="text-xs text-ink-300">
                            • {u}
                          </p>
                        ))
                      )}
                    </div>
                    <div className="p-3 rounded-xl bg-ink-950/60 border border-ink-800 space-y-1.5">
                      <p className="text-xs font-semibold text-ink-200">Boundary & Tool Limitations</p>
                      {selectedProject.limitations.map((l, i) => (
                        <p key={i} className="text-xs text-ink-400">
                          • {l}
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                {drawerTab === "parity" && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        value={previewUrl}
                        onChange={(e) => setPreviewUrl(e.target.value)}
                        placeholder="Optional rebuilt preview URL (e.g. http://127.0.0.1:4173)"
                        className="flex-1 min-w-[240px]"
                      />
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={checkingParity}
                        onClick={() => void checkParity(selectedProject)}
                      >
                        <CheckCircle2 size={13} />
                        {checkingParity ? "Checking..." : "Run Preliminary Checklist"}
                      </Button>
                    </div>
                    <p className="text-xs text-ink-400">These checks do not compare the rebuild with the target or independently verify parity or readiness. Older scores are heuristics only.</p>
                    {(() => {
                      const parityEv = [...selectedProject.evidence].reverse().find((e) => e.kind === "parity-check");
                      return parityEv ? (
                        <div className="p-3 rounded-xl bg-ink-950/70 border border-ink-800 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-ink-100">{parityEv.title}</span>
                            {typeof selectedProject.parityScore === "number" && (
                              <Badge tone="yellow">
                                Legacy heuristic {selectedProject.parityScore}/100
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-ink-300">{parityEv.summary}</p>
                          {parityEv.data !== undefined && (
                            <pre className="p-2 rounded-lg bg-ink-950 text-[11px] font-mono text-ink-400 whitespace-pre-wrap">
                              {JSON.stringify(parityEv.data, null, 2)}
                            </pre>
                          )}
                        </div>
                      ) : (
                        <p className="text-xs text-ink-400">
                          Run the preliminary checklist to inspect workspace entries, records, and an optional HTTP response. It does not verify parity.
                        </p>
                      );
                    })()}
                  </div>
                )}
              </Card>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card className="p-4">
            <div className="flex items-center gap-2 text-sm font-medium">
              <SubSectionIcon name="mcp" size="xs" active />
              <span>Craft & REA MCP Bridges</span>
            </div>
            <p className="text-xs text-ink-400 mt-1.5 leading-relaxed">
              Built-in <code>mcp_craft_rea</code> ({craftMcp?.enabled ? "Active" : "Standby"}) + optional{" "}
              <code>mcp_rea</code> ({reaMcp?.enabled ? "Enabled" : "Disabled"}).
            </p>
            <div className="flex flex-wrap gap-2 mt-3">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void store.request({ type: "mcp.upsert", server: { id: "mcp_rea", name: "REA (Reverse Engineer Anything)", enabled: true } })}
              >
                {reaMcp?.enabled ? "REA External Enabled" : "Enable External REA"}
              </Button>
              <a
                href="https://github.com/storytold/craft-anything"
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1 text-xs text-[var(--color-accent-soft)] px-2 hover:underline"
              >
                storytold/craft-anything <ExternalLink size={11} />
              </a>
              <a
                href="https://github.com/morluto/rea"
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1 text-xs text-[var(--color-accent-soft)] px-2 hover:underline"
              >
                morluto/rea <ExternalLink size={11} />
              </a>
            </div>
          </Card>

          <Card className="p-4">
            <div className="flex items-center gap-2 text-sm font-medium">
              <FolderArchive size={15} className="text-violet-400" />
              <span>Evidence-First Studio Pipeline</span>
            </div>
            <ol className="text-xs text-ink-400 mt-1.5 space-y-1 list-decimal ml-4 leading-relaxed">
              <li>Study target cleanly across 3 viewports or inspect binary/ASAR headers.</li>
              <li>Log evidence records, observed API details, and explicit unknowns.</li>
              <li>Build a clean equivalent without copying proprietary code.</li>
              <li>Independently compare behavior and test before shipping; the checklist alone does not prove parity.</li>
            </ol>
          </Card>
        </div>
      </div>
    </div>
  );
}
