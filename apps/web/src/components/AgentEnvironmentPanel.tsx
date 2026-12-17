import { useCallback, useEffect, useState } from "react";
import {
  Camera,
  Cpu,
  FolderOpen,
  Globe,
  HardDrive,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Server,
  Shield,
  Square,
  Terminal,
} from "lucide-react";
import type {
  Agent,
  AgentVmConsoleEntry,
  AgentVmFileEntry,
  AgentVmState,
  BrowserTab,
} from "@opencrew/contracts";
import { Badge, Button, Card, Input, Select } from "./ui";
import { useAgentVm, useStore } from "../lib/store";
import { cx, formatBytes, timeAgo } from "../lib/format";

export function AgentEnvironmentPanel({
  agent,
  compact = false,
  defaultSection = "both",
}: {
  agent: Agent;
  compact?: boolean;
  defaultSection?: "both" | "vm" | "browser";
}) {
  const store = useStore();
  const vmFromStore = useAgentVm(agent.id);
  const [vmLocal, setVmLocal] = useState<AgentVmState | null>(null);
  const vm = vmFromStore ?? vmLocal;

  const [activeTab, setActiveTab] = useState<"terminal" | "files" | "snapshots">("terminal");
  const [command, setCommand] = useState("hostname && whoami && pwd");
  const [runningCmd, setRunningCmd] = useState(false);
  const [bootBusy, setBootBusy] = useState(false);
  const [browserBusy, setBrowserBusy] = useState(false);
  const [browserUrl, setBrowserUrl] = useState("https://example.com");
  const [files, setFiles] = useState<AgentVmFileEntry[]>([]);
  const [selectedFile, setSelectedFile] = useState<{ path: string; content: string; truncated: boolean } | null>(null);
  const [snapLabel, setSnapLabel] = useState("");
  const [snapBusy, setSnapBusy] = useState(false);

  const agentTabs = store.browserTabs.filter((t) => t.agentId === agent.id);
  const refreshVm = useCallback(async () => {
    try {
      const state = await store.request<AgentVmState>({ type: "vm.get", agentId: agent.id });
      setVmLocal(state);
    } catch {
      // ignore if offline
    }
  }, [store, agent.id]);

  useEffect(() => {
    void refreshVm();
  }, [refreshVm]);

  useEffect(() => {
    if (activeTab !== "files") return;
    void store
      .request<{ files: AgentVmFileEntry[] }>({ type: "vm.files", agentId: agent.id })
      .then((res) => setFiles(res.files ?? []))
      .catch(() => setFiles([]));
  }, [activeTab, agent.id, store]);

  const handleBootOrStop = async () => {
    setBootBusy(true);
    try {
      const next = await store.request<AgentVmState>({
        type: vm?.status === "running" ? "vm.stop" : "vm.boot",
        agentId: agent.id,
      });
      setVmLocal(next);
      store.pushToast(
        "success",
        next.status === "running"
          ? `Booted ${next.spec.hostname} (${next.spec.isolationMode})`
          : `Stopped ${next.spec.hostname}`,
      );
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "VM action failed");
    } finally {
      setBootBusy(false);
    }
  };

  const handleReset = async () => {
    setBootBusy(true);
    try {
      const next = await store.request<AgentVmState>({ type: "vm.reset", agentId: agent.id });
      setVmLocal(next);
      store.pushToast("info", `Reset VM ${next.spec.hostname}`);
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "VM reset failed");
    } finally {
      setBootBusy(false);
    }
  };

  const handleRunCommand = async (cmdOverride?: string) => {
    const cmd = (cmdOverride ?? command).trim();
    if (!cmd) return;
    setRunningCmd(true);
    try {
      const res = await store.request<{ entry: AgentVmConsoleEntry; vm: AgentVmState }>({
        type: "vm.exec",
        agentId: agent.id,
        command: cmd,
      });
      setVmLocal(res.vm);
      if (!cmdOverride) setCommand("");
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "VM command failed");
    } finally {
      setRunningCmd(false);
    }
  };

  const handleCreateSnapshot = async () => {
    setSnapBusy(true);
    try {
      const res = await store.request<{ vm: AgentVmState }>({
        type: "vm.snapshot.create",
        agentId: agent.id,
        label: snapLabel.trim() || undefined,
      });
      setVmLocal(res.vm);
      setSnapLabel("");
      store.pushToast("success", `Saved VM snapshot for ${agent.name}`);
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Snapshot failed");
    } finally {
      setSnapBusy(false);
    }
  };

  const handleRestoreSnapshot = async (snapshotId: string) => {
    setSnapBusy(true);
    try {
      const result = await store.request<{ vm: AgentVmState; restoredPath: string; warning: string }>({
        type: "vm.snapshot.restore",
        agentId: agent.id,
        snapshotId,
      });
      setVmLocal(result.vm);
      store.pushToast("success", `Recovered a copy to ${result.restoredPath}. Review it before use; snapshots can be incomplete.`);
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Snapshot restore failed");
    } finally {
      setSnapBusy(false);
    }
  };

  const handleDeleteSnapshot = async (snapshotId: string, label: string) => {
    if (!confirm(`Permanently delete snapshot "${label}"? This cannot be undone. Recovered copies are not removed.`)) return;
    setSnapBusy(true);
    try {
      const next = await store.request<AgentVmState>({ type: "vm.snapshot.delete", agentId: agent.id, snapshotId, confirmed: true });
      setVmLocal(next);
      store.pushToast("success", "Snapshot deleted.");
    } catch (err) {
      store.pushToast("error", err instanceof Error ? err.message : "Snapshot deletion failed");
    } finally { setSnapBusy(false); }
  };

  const handleOpenAgentBrowser = async (targetUrl?: string) => {
    setBrowserBusy(true);
    try {
      const cleanUrl = (targetUrl ?? browserUrl).trim() || "https://example.com";
      const res = await store.request<{ tab: BrowserTab }>({
        type: "browser.ensureAgentTab",
        agentId: agent.id,
        url: targetUrl ? cleanUrl : undefined,
      });
      store.setView({ kind: "browser", agentId: agent.id, tabId: res.tab.id });
    } catch {
      // Fallback: open BrowserView scoped to this agent so user can inspect status/install details
      store.setView({ kind: "browser", agentId: agent.id });
    } finally {
      setBrowserBusy(false);
    }
  };

  const hostname = vm?.spec.hostname ?? agent.vm?.hostname ?? `vm-${agent.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const isolation = vm?.spec.isolationMode ?? agent.vm?.isolationMode ?? "unavailable";
  const vmStatus = vm?.status ?? "stopped";
  const logs = [...(vm?.recentLogs ?? [])].slice(-12).reverse();

  return (
    <div className={cx("space-y-3", compact ? "" : "")}>
      {(defaultSection === "both" || defaultSection === "vm") && (
        <Card className="p-4 space-y-3 border-emerald-500/20">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <Server size={15} className="text-emerald-400 shrink-0" />
                <span className="text-sm font-semibold text-ink-100">
                  {agent.name} · VM environment
                </span>
                <Badge tone={vmStatus === "running" ? "green" : vmStatus === "error" ? "red" : "neutral"}>
                  {vmStatus === "running" ? "Running" : vmStatus === "error" ? "Error" : "Ready (Stopped)"}
                </Badge>
                <Badge tone="blue">{isolation}</Badge>
              </div>
              <div className="flex flex-wrap items-center gap-3 mt-1.5 text-[11px] text-ink-400">
                <span className="font-mono text-ink-200">{hostname}</span>
                <span className="inline-flex items-center gap-1">
                  <Cpu size={11} /> {vm?.spec.cpuCores ?? agent.vm?.cpuCores ?? 2} vCPU ·{" "}
                  {Math.round(((vm?.spec.memoryMb ?? agent.vm?.memoryMb ?? 2048) / 1024) * 10) / 10} GB RAM
                </span>
                <span className="inline-flex items-center gap-1">
                  <HardDrive size={11} /> {formatBytes(vm?.diskUsedBytes ?? 0)} used
                </span>
                {vm?.pid && <span className="font-mono text-emerald-300">PID {vm.pid}</span>}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Select aria-label="VM network policy" value="offline" disabled className="h-7 text-[11px]">
                <option value="offline">Net: Offline (enforced)</option>
              </Select>
              <Button
                size="sm"
                variant={vmStatus === "running" ? "danger" : "primary"}
                disabled={bootBusy}
                onClick={() => void handleBootOrStop()}
              >
                {bootBusy ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : vmStatus === "running" ? (
                  <>
                    <Square size={11} /> Stop VM
                  </>
                ) : (
                  <>
                    <Play size={11} /> Boot VM
                  </>
                )}
              </Button>
              <Button size="sm" variant="ghost" disabled={bootBusy} onClick={() => void handleReset()} title="Reset VM temp & logs">
                <RotateCcw size={12} /> Reset
              </Button>
            </div>
          </div>

          {vm?.error && <p role="alert" className="text-xs text-rose-300 whitespace-pre-wrap break-words">{vm.error}</p>}
          <p className="text-xs text-amber-300">This is not a hardware VM. {isolation === "linux-namespace" ? "Shell commands are chrooted with read-only system mounts and writable workspace/home mounts; VM networking is isolated and offline. " : "Secure shell isolation is unavailable, so VM commands fail closed instead of running on the host. "}CPU and memory values are configuration, not enforced limits. Shared control credentials and agent headers do not enforce per-agent access isolation.</p>

          {/* Sub-tabs inside Agent VM */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--line-subtle)] pb-2">
            {(
              [
                { id: "terminal", label: "VM Terminal", icon: Terminal },
                { id: "files", label: "VM Files", icon: FolderOpen },
                { id: "snapshots", label: `Snapshots (${vm?.snapshots.length ?? 0})`, icon: Camera },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={cx(
                    "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors",
                    activeTab === item.id
                      ? "bg-[var(--chip-hover)] text-ink-100 border border-[var(--line-strong)]"
                      : "text-ink-400 hover:text-ink-100 hover:bg-[var(--chip-bg)]",
                  )}
                >
                  <Icon size={12} />
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => void refreshVm()}
              className="ml-auto text-[11px] text-ink-400 hover:text-ink-100 inline-flex items-center gap-1 px-2 py-1"
              title="Refresh VM state"
            >
              <RefreshCw size={11} /> Refresh
            </button>
          </div>

          {activeTab === "terminal" && (
            <div className="space-y-2">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleRunCommand();
                }}
                className="flex gap-2"
              >
                <Input
                  value={command}
                  onChange={(e) => setCommand(e.target.value)}
                  placeholder={`Run command in ${hostname}...`}
                  className="font-mono text-xs flex-1"
                />
                <Button type="submit" size="sm" variant="primary" disabled={runningCmd || !command.trim()}>
                  {runningCmd ? <Loader2 size={12} className="animate-spin" /> : "Run"}
                </Button>
              </form>
              <div className="flex flex-wrap gap-1">
                {["hostname && whoami", "ls -la", "uname -a", "env | sort"].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => void handleRunCommand(preset)}
                    className="text-[10.5px] font-mono px-2 py-0.5 rounded-md bg-[var(--chip-bg)] hover:bg-[var(--chip-hover)] border border-[var(--line-subtle)] text-ink-300"
                  >
                    $ {preset}
                  </button>
                ))}
              </div>
              <div className="rounded-xl bg-[#07090f] border border-[var(--line-subtle)] p-3 font-mono text-[11px] space-y-2 max-h-56 overflow-y-auto">
                {logs.length === 0 ? (
                  <div className="text-ink-500">
                    VM terminal idle ({hostname}). Run a command above or let {agent.name} execute tools inside its VM.
                  </div>
                ) : (
                  logs.map((entry) => (
                    <div key={entry.id} className="border-b border-white/5 pb-2 last:border-b-0 last:pb-0 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-ink-300">
                        <span className="truncate text-sky-300">$ {entry.command}</span>
                        <span className={cx("shrink-0 text-[10px]", entry.exitCode === 0 ? "text-emerald-400" : "text-rose-400")}>
                          exit {entry.exitCode} · {entry.durationMs}ms
                        </span>
                      </div>
                      {entry.stdout && <pre className="whitespace-pre-wrap text-ink-200 break-words">{entry.stdout}</pre>}
                      {entry.stderr && <pre className="whitespace-pre-wrap text-rose-300 break-words">{entry.stderr}</pre>}
                      {(entry.stdoutTruncated || entry.stderrTruncated) && <p className="text-amber-300">Output truncated: {entry.stdoutTruncated ? "stdout " : ""}{entry.stderrTruncated ? "stderr" : ""}. Do not assume this preview is complete.</p>}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === "files" && (
            <div className="space-y-2">
              <p className="text-xs text-amber-300">Sensitive names, links and special files are omitted; the listing may be incomplete. This is not filesystem isolation.</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto">
                {files.map((f) => (
                  <button
                    key={f.path}
                    type="button"
                    disabled={f.dir}
                    onClick={() => {
                      if (f.dir) return;
                      void store
                        .request<{ path: string; content: string; truncated: boolean }>({ type: "vm.readFile", agentId: agent.id, path: f.path })
                        .then((res) => setSelectedFile(res))
                        .catch(() => undefined);
                    }}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--chip-bg)] hover:bg-[var(--chip-hover)] border border-[var(--line-subtle)] text-left text-xs"
                  >
                    <span className="font-mono truncate text-ink-200">{f.dir ? `📁 ${f.name}` : f.name}</span>
                    <span className="text-[10px] text-ink-500 shrink-0">{f.dir ? "dir" : formatBytes(f.size)}</span>
                  </button>
                ))}
                {files.length === 0 && <div className="text-xs text-ink-500">No visible files in VM workspace.</div>}
              </div>
              {selectedFile && (
                <div className="rounded-xl bg-[#07090f] border border-[var(--line-subtle)] p-2.5 space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-mono text-ink-300">
                    <span>{selectedFile.path}</span>
                    <button type="button" onClick={() => setSelectedFile(null)} className="text-ink-500 hover:text-ink-100">
                      Close
                    </button>
                  </div>
                  {selectedFile.truncated && <p className="text-xs text-amber-300">Preview limited to the first 256,000 bytes; the file has more content.</p>}
                  <pre className="text-[11px] font-mono text-ink-200 whitespace-pre-wrap max-h-40 overflow-y-auto">
                    {selectedFile.content}
                  </pre>
                </div>
              )}
            </div>
          )}

          {activeTab === "snapshots" && (
            <div className="space-y-2">
              <p className="text-xs text-amber-300">Snapshots skip some sensitive names and links but may still contain secrets or be incomplete; they are not full backups. Recovery creates a separate folder. At the 15-snapshot limit, explicitly delete one before saving another.</p>
              <div className="flex gap-2">
                <Input
                  value={snapLabel}
                  onChange={(e) => setSnapLabel(e.target.value)}
                  placeholder="Snapshot label (optional)..."
                  className="text-xs flex-1"
                />
                <Button size="sm" variant="secondary" disabled={snapBusy} onClick={() => void handleCreateSnapshot()}>
                  <Camera size={12} /> Save Snapshot
                </Button>
              </div>
              <div className="space-y-1.5 max-h-44 overflow-y-auto">
                {(vm?.snapshots ?? []).map((snap) => (
                  <div
                    key={snap.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[var(--chip-bg)] border border-[var(--line-subtle)] text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-ink-100 truncate">{snap.label}</div>
                      <div className="text-[10.5px] text-ink-400">
                        {snap.fileCount} files · {formatBytes(snap.sizeBytes)} · {timeAgo(snap.createdAt)}
                      </div>
                      <div className="text-[10.5px] text-amber-300 break-words">
                        {snap.omissions ? `Observed: ${snap.omissions.sensitiveEntries} sensitive entries, ${snap.omissions.symlinkOrSpecialEntries} links/special entries, ${snap.omissions.unreadableEntries} inaccessible, ${snap.omissions.overSizeFiles} size-limited, ${snap.omissions.changedDuringCopy} changed during copy${snap.omissions.fileLimitReached ? "; file limit reached" : ""}${snap.omissions.scanLimitReached ? "; scan limit reached" : ""}.` : "Older snapshot: omission details unavailable."}
                      </div>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      <Button size="sm" variant="ghost" disabled={snapBusy} onClick={() => void handleRestoreSnapshot(snap.id)}>Recover copy</Button>
                      <Button size="sm" variant="danger" disabled={snapBusy} onClick={() => void handleDeleteSnapshot(snap.id, snap.label)}>Delete</Button>
                    </div>
                  </div>
                ))}
                {(vm?.snapshots ?? []).length === 0 && (
                  <p className="text-xs text-ink-500">{vm?.status === "error" ? "Snapshot information is unavailable while VM metadata has an error." : "No snapshots yet. Save a checkpoint before making risky changes."}</p>
                )}
              </div>
            </div>
          )}
        </Card>
      )}

      {(defaultSection === "both" || defaultSection === "browser") && (
        <Card className="p-4 space-y-3 border-sky-500/20">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <Globe size={15} className="text-sky-400 shrink-0" />
                <span className="text-sm font-semibold text-ink-100">
                  {agent.name} · Dedicated Virtual Browser
                </span>
                <Badge tone="green">
                  <Shield size={10} /> Isolated Context
                </Badge>
                <Badge tone={agentTabs.length > 0 ? "blue" : "neutral"}>{agentTabs.length} open tab(s)</Badge>
              </div>
              <div className="text-[11px] text-ink-400 mt-1 truncate font-mono">
                Partition: {agent.browserProfile?.partition ?? `persist:agent-${agent.id}`}
              </div>
            </div>
            <Button
              size="sm"
              variant="primary"
              disabled={browserBusy}
              onClick={() => void handleOpenAgentBrowser()}
            >
              {browserBusy ? <Loader2 size={12} className="animate-spin" /> : <><Globe size={12} /> Open Agent Browser</>}
            </Button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleOpenAgentBrowser(browserUrl);
            }}
            className="flex gap-2"
          >
            <Input
              value={browserUrl}
              onChange={(e) => setBrowserUrl(e.target.value)}
              placeholder={`Open URL in ${agent.name}'s isolated Virtual Browser...`}
              className="text-xs flex-1"
            />
            <Button type="submit" size="sm" variant="secondary" disabled={browserBusy}>
              <Plus size={12} /> Launch Tab
            </Button>
          </form>

          {agentTabs.length > 0 && (
            <div className="space-y-1.5">
              {agentTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => store.setView({ kind: "browser", agentId: agent.id, tabId: t.id })}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-[var(--chip-bg)] hover:bg-[var(--chip-hover)] border border-[var(--line-subtle)] text-left text-xs transition-colors"
                >
                  <span className="truncate font-medium text-ink-100">{t.title || t.url}</span>
                  <span className="text-[10.5px] text-ink-400 truncate max-w-[200px]">{t.url}</span>
                </button>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
