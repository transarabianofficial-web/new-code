/**
 * Per-agent Virtual Machine and isolated Virtual Browser profile types.
 *
 * Every standalone agent and every team specialist receives its own dedicated
 * VM sandbox spec/rootfs/terminal/snapshots and its own isolated Virtual Browser
 * partition/context.
 */

export type VmStatus = "stopped" | "booting" | "running" | "paused" | "error";

export type VmIsolationMode = "linux-namespace" | "sandbox-jail" | "unavailable";

export type VmNetworkPolicy = "outbound-only" | "restricted" | "offline";

export interface AgentVmSpec {
  vmId: string;
  agentId: string;
  hostname: string;
  os: string;
  arch: string;
  isolationMode: VmIsolationMode;
  cpuCores: number;
  memoryMb: number;
  diskMb: number;
  networkPolicy: VmNetworkPolicy;
  rootDir: string;
  workspaceMount: string;
  browserProfileDir: string;
  autoBoot: boolean;
}

export interface AgentVmSnapshot {
  id: string;
  label: string;
  createdAt: string;
  sizeBytes: number;
  fileCount: number;
  /** Observed omissions only; even zero counts do not prove a complete or consistent snapshot. */
  omissions?: {
    sensitiveEntries: number;
    symlinkOrSpecialEntries: number;
    unreadableEntries: number;
    overSizeFiles: number;
    changedDuringCopy: number;
    fileLimitReached: boolean;
    scanLimitReached: boolean;
  };
}

export interface AgentVmConsoleEntry {
  id: string;
  command: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  /** Output is a bounded preview, not the complete stream. */
  stdoutTruncated?: boolean;
  stderrTruncated?: boolean;
  durationMs: number;
  at: string;
}

export interface AgentVmFileEntry {
  name: string;
  path: string;
  dir: boolean;
  size: number;
  modifiedAt: string;
}

export interface AgentVmState {
  spec: AgentVmSpec;
  status: VmStatus;
  pid?: number;
  bootedAt?: string;
  lastActiveAt?: string;
  uptimeSec: number;
  activeProcesses: number;
  diskUsedBytes: number;
  browserTabCount: number;
  browserRuntime: "cdp" | "electron" | "none";
  snapshots: AgentVmSnapshot[];
  recentLogs: AgentVmConsoleEntry[];
  error?: string;
}

export interface AgentBrowserProfile {
  agentId: string;
  partition: string;
  profileDir: string;
  isolated: boolean;
  defaultViewport: { width: number; height: number };
}
