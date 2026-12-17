import { spawn, type ChildProcess } from "node:child_process";
import { constants } from "node:fs";
import { lstat, mkdir, mkdtemp, open, opendir, readdir, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { StringDecoder } from "node:string_decoder";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import type {
  Agent,
  AgentBrowserProfile,
  AgentVmConsoleEntry,
  AgentVmFileEntry,
  AgentVmSnapshot,
  AgentVmSpec,
  AgentVmState,
  VmIsolationMode,
  VmNetworkPolicy,
} from "@opencrew/contracts";
import type { BrowserService } from "../browser/service";
import { resolvePathInsideRoot, resolveRealPathInsideRoot } from "../path-safety";
import { dataPaths } from "../paths";
import { redactText } from "../redact";
import type { Store } from "../store";
import { id, now, slugify } from "../util";
import { copyBoundedFile } from "./bounded-copy";
import { createLinuxSandboxInvocation, probeLinuxSandbox, resetLinuxSandboxProbeForTests, resolveLinuxSandboxTools } from "./linux-sandbox";

const MAX_COMMAND_CHARS = 16_000;
const MAX_OUTPUT_CHARS = 64 * 1024;
const MAX_VM_READ_BYTES = 256_000;
const MAX_LOGS = 60;
const MAX_SNAPSHOTS = 15;
const MAX_SNAPSHOT_FILES = 500;
const MAX_SNAPSHOT_BYTES = 25 * 1024 * 1024;
const MAX_SNAPSHOT_SCANNED_ENTRIES = 5_000;

type SnapshotOmissions = NonNullable<AgentVmSnapshot["omissions"]>;
type SnapshotCopyStats = { fileCount: number; sizeBytes: number; scannedEntries: number; omissions: SnapshotOmissions };
function snapshotCopyStats(): SnapshotCopyStats {
  return { fileCount: 0, sizeBytes: 0, scannedEntries: 0, omissions: { sensitiveEntries: 0, symlinkOrSpecialEntries: 0, unreadableEntries: 0, overSizeFiles: 0, changedDuringCopy: 0, fileLimitReached: false, scanLimitReached: false } };
}
const DEFAULT_EXEC_TIMEOUT_MS = 30_000;
const MAX_EXEC_TIMEOUT_MS = 120_000;

interface PersistedVmRecord {
  spec: AgentVmSpec;
  snapshots: AgentVmSnapshot[];
  recentLogs: AgentVmConsoleEntry[];
  lastActiveAt?: string;
}

interface LiveVmRuntime {
  status: AgentVmState["status"];
  pid?: number;
  bootedAt?: string;
  sentinel?: ChildProcess;
  activeChildren: Set<ChildProcess>;
  error?: string;
}

let cachedIsolationMode: VmIsolationMode | null = null;

export function resetVmIsolationProbeForTests(): void {
  cachedIsolationMode = null;
  resetLinuxSandboxProbeForTests();
}

/** Report an isolated mode only after probing mount, network, chroot and capability-drop support. */
export async function probeVmIsolationMode(): Promise<VmIsolationMode> {
  if (cachedIsolationMode) return cachedIsolationMode;
  cachedIsolationMode = (await probeLinuxSandbox().catch(() => false)) ? "linux-namespace" : "unavailable";
  return cachedIsolationMode;
}

function safeAgentKey(agentId: string): string {
  const clean = agentId.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "");
  return clean || "agent";
}

function isSensitiveSegment(seg: string): boolean {
  return (
    seg === "node_modules" ||
    seg === ".git" ||
    seg === ".gemini" ||
    seg === ".mcp.json" ||
    seg === ".env" ||
    seg.startsWith(".env.")
  );
}

function hasSensitivePathPart(relPath: string): boolean {
  return relPath
    .replace(/\\/g, "/")
    .split("/")
    .filter(Boolean)
    .some((seg) => isSensitiveSegment(seg));
}

/** Create a directory beneath a trusted root without following symlink components. */
async function ensureSafeDirectoryInsideRoot(rootDir: string, targetDir: string): Promise<string> {
  const root = resolve(rootDir);
  const candidate = resolvePathInsideRoot(root, targetDir);
  await mkdir(root, { recursive: true, mode: 0o755 });
  const rootInfo = await lstat(root);
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) throw new Error("VM directory root must be a real directory");
  const realRoot = await realpath(root);
  const rel = relative(root, candidate);
  if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error("VM directory escapes its trusted root");
  let current = realRoot;
  for (const part of rel.split(sep).filter(Boolean)) {
    if (part === "." || part === "..") throw new Error("Invalid VM directory path");
    current = join(current, part);
    try {
      await mkdir(current, { mode: 0o755 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    const info = await lstat(current);
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error("VM paths cannot traverse symlinks or non-directories");
  }
  return current;
}

function isWithinPath(root: string, target: string): boolean {
  const rel = relative(resolve(root), resolve(target));
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

/** Refuse links at every existing component, including links to sensitive paths inside the workspace. */
async function resolveVmFilePath(root: string, requested: string, allowMissing = false): Promise<string> {
  const target = resolvePathInsideRoot(root, requested);
  const parts = relative(root, target).split(/[\\/]/).filter(Boolean);
  if (parts.some(isSensitiveSegment)) throw new Error("Access denied to path inside VM");
  let current = root;
  for (const [index, part] of parts.entries()) {
    current = join(current, part);
    let info;
    try { info = await lstat(current); }
    catch (error) {
      if (allowMissing && (error as NodeJS.ErrnoException).code === "ENOENT") break;
      throw error;
    }
    if (info.isSymbolicLink()) throw new Error("Access denied: symbolic links (symlinks) are not supported in VM file paths");
    if (index < parts.length - 1 && !info.isDirectory()) throw new Error("VM path ancestor is not a directory");
  }
  return target;
}

export function defaultVmHostname(agent: Pick<Agent, "id" | "name">): string {
  const base = slugify(agent.name).slice(0, 18) || "agent";
  const suffix = agent.id.replace(/[^a-zA-Z0-9]/g, "").slice(-4).toLowerCase() || "0001";
  return `vm-${base}-${suffix}`;
}

export function buildDefaultVmSpec(
  agent: Pick<Agent, "id" | "name" | "workspacePath" | "vm">,
  options: { dataRoot?: string; workspacesRoot?: string; isolationMode?: VmIsolationMode } = {},
): AgentVmSpec {
  const paths = dataPaths(options.dataRoot);
  const key = safeAgentKey(agent.id);
  const vmRoot = resolve(join(paths.root, "vms", key));
  const wsRoot = resolve(options.workspacesRoot || paths.workspacesRoot);
  const workspaceMount = resolve(
    agent.workspacePath && agent.workspacePath.trim()
      ? agent.workspacePath
      : join(wsRoot, `${slugify(agent.name)}-${agent.id.slice(-6)}`),
  );
  const existing = agent.vm;
  return {
    vmId: existing?.vmId || `vm_${key}`,
    agentId: agent.id,
    hostname: existing?.hostname || defaultVmHostname(agent),
    os: process.platform,
    arch: process.arch,
    isolationMode: options.isolationMode ?? (existing?.isolationMode === "linux-namespace" ? "linux-namespace" : "unavailable"),
    cpuCores: clampInt(existing?.cpuCores ?? 2, 1, 8),
    memoryMb: clampInt(existing?.memoryMb ?? 2048, 256, 16384),
    diskMb: clampInt(existing?.diskMb ?? 10240, 512, 102400),
    networkPolicy: normalizeNetworkPolicy(existing?.networkPolicy),
    rootDir: vmRoot,
    workspaceMount,
    browserProfileDir: join(vmRoot, "browser-profile"),
    autoBoot: Boolean(existing?.autoBoot),
  };
}

export function buildDefaultBrowserProfile(
  agent: Pick<Agent, "id" | "browserProfile">,
  vmRoot: string,
): AgentBrowserProfile {
  const key = safeAgentKey(agent.id);
  return {
    agentId: agent.id,
    partition: agent.browserProfile?.partition || `persist:agent-${key}`,
    profileDir: agent.browserProfile?.profileDir || join(vmRoot, "browser-profile"),
    isolated: true,
    defaultViewport: agent.browserProfile?.defaultViewport ?? { width: 1280, height: 800 },
  };
}

function clampInt(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function normalizeNetworkPolicy(_policy?: VmNetworkPolicy): VmNetworkPolicy {
  // Host-level egress filtering is not available in the rootless namespace backend.
  // Until an enforcing proxy exists, only the private, offline network namespace is supported.
  return "offline";
}

/**
 * Manages an isolated Virtual Machine environment (filesystem box, namespace isolation,
 * bounded process execution, terminal log, file browser, and snapshots) and isolated
 * Virtual Browser profile metadata for EVERY standalone and team agent.
 */
export class VmService {
  #records = new Map<string, PersistedVmRecord>();
  #snapshotQueues = new Map<string, Promise<void>>();
  #saveQueues = new Map<string, Promise<void>>();
  #ensuring = new Map<string, Promise<AgentVmState>>();
  #metadataErrors = new Map<string, string>();
  #live = new Map<string, LiveVmRuntime>();
  #emergencyStopGeneration = 0;
  #dataRoot: string;
  #browser?: BrowserService;
  #isolationMode: VmIsolationMode = "unavailable";

  constructor(
    private readonly store: Store,
    options: { dataRoot?: string; browser?: BrowserService } = {},
  ) {
    this.#dataRoot = resolve(options.dataRoot ?? dirname(store.dbFile));
    this.#browser = options.browser;
    this.store.bus.subscribe((event) => {
      if (event.type !== "security.updated" || !event.config.emergencyKillSwitch) return;
      this.#emergencyStopGeneration++;
      for (const live of this.#live.values()) for (const child of live.activeChildren) this.#killProcess(child, true);
    });
  }

  setBrowserService(browser: BrowserService): void {
    this.#browser = browser;
  }

  get isolationMode(): VmIsolationMode {
    return this.#isolationMode;
  }

  async init(): Promise<void> {
    this.#isolationMode = await probeVmIsolationMode();
    for (const agent of this.store.agents) {
      await this.ensureAgentVm(agent).catch(() => undefined);
    }
  }

  async ensureAgentVm(agent: Agent): Promise<AgentVmState> {
    const pending = this.#ensuring.get(agent.id);
    if (pending) return pending;
    const work = this.#ensureAgentVm(agent);
    this.#ensuring.set(agent.id, work);
    try { return await work; }
    finally { if (this.#ensuring.get(agent.id) === work) this.#ensuring.delete(agent.id); }
  }

  async #ensureAgentVm(agent: Agent): Promise<AgentVmState> {
    const workspacesRoot = this.store.settings.workspacesRoot || dataPaths(this.#dataRoot).workspacesRoot;
    const spec = buildDefaultVmSpec(agent, {
      dataRoot: this.#dataRoot,
      workspacesRoot,
      isolationMode: this.#isolationMode,
    });
    spec.rootDir = await ensureSafeDirectoryInsideRoot(spec.rootDir, spec.rootDir);
    const canonicalWorkspacesRoot = await ensureSafeDirectoryInsideRoot(workspacesRoot, workspacesRoot);
    spec.workspaceMount = await ensureSafeDirectoryInsideRoot(workspacesRoot, spec.workspaceMount);
    if (spec.workspaceMount === canonicalWorkspacesRoot) throw new Error("VM workspace must be an agent-specific directory below the configured workspaces root");
    if (isWithinPath(spec.rootDir, spec.workspaceMount) || isWithinPath(spec.workspaceMount, spec.rootDir)) {
      throw new Error("VM workspace and VM state directories must be separate and non-overlapping");
    }
    spec.browserProfileDir = join(spec.rootDir, "browser-profile");
    const browserProfile = buildDefaultBrowserProfile(agent, spec.rootDir);

    await this.#ensureVmDirectories(spec);

    let record = this.#records.get(agent.id);
    if (!record) {
      record = await this.#loadRecord(spec);
      this.#records.set(agent.id, record);
    }
    record.spec = {
      ...record.spec,
      ...spec,
      isolationMode: this.#isolationMode,
      workspaceMount: spec.workspaceMount,
      rootDir: spec.rootDir,
      browserProfileDir: spec.browserProfileDir,
    };
    await this.#saveRecord(record);

    const specChanged =
      !agent.vm ||
      agent.vm.vmId !== record.spec.vmId ||
      agent.vm.rootDir !== record.spec.rootDir ||
      agent.vm.isolationMode !== record.spec.isolationMode ||
      agent.vm.networkPolicy !== record.spec.networkPolicy ||
      agent.vm.browserProfileDir !== record.spec.browserProfileDir ||
      agent.vm.workspaceMount !== record.spec.workspaceMount;
    const bpChanged =
      !agent.browserProfile ||
      agent.browserProfile.partition !== browserProfile.partition ||
      agent.browserProfile.profileDir !== browserProfile.profileDir;

    if (specChanged || bpChanged) {
      agent.vm = record.spec;
      agent.browserProfile = browserProfile;
      this.store.upsertAgent(agent);
    }

    return this.getVmState(agent.id);
  }

  async listVms(): Promise<AgentVmState[]> {
    const out: AgentVmState[] = [];
    for (const agent of this.store.agents) {
      try { out.push(await this.getVmState(agent.id)); }
      catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        out.push({ spec: buildDefaultVmSpec(agent, { dataRoot: this.#dataRoot, workspacesRoot: this.store.settings.workspacesRoot, isolationMode: this.#isolationMode }), status: "error", uptimeSec: 0, activeProcesses: 0, diskUsedBytes: 0, browserTabCount: 0, browserRuntime: "none", snapshots: [], recentLogs: [], error: `VM metadata unavailable; snapshots are not listed. ${message}` });
      }
    }
    return out;
  }

  async getVmState(agentId: string): Promise<AgentVmState> {
    const agent = this.store.agent(agentId);
    if (!agent) throw new Error(`Agent not found: ${agentId}`);
    if (!this.#records.has(agentId)) {
      await this.ensureAgentVm(agent);
    }
    const record = this.#records.get(agentId)!;
    const live = this.#getLive(agentId);
    const tabs = await this.#browser?.listTabs().catch(() => []) ?? [];
    const agentTabs = tabs.filter((t) => t.agentId === agentId);
    const diskUsedBytes = await this.#computeDirSize(record.spec.workspaceMount, 250).catch(() => 0);
    const uptimeSec =
      live.status === "running" && live.bootedAt
        ? Math.max(0, Math.floor((Date.now() - Date.parse(live.bootedAt)) / 1000))
        : 0;

    return {
      spec: { ...record.spec },
      status: this.#metadataErrors.has(agentId) ? "error" : live.status,
      pid: live.pid,
      bootedAt: live.bootedAt,
      lastActiveAt: record.lastActiveAt,
      uptimeSec,
      activeProcesses: live.activeChildren.size + (live.sentinel ? 1 : 0),
      diskUsedBytes,
      browserTabCount: agentTabs.length,
      browserRuntime: this.#browser?.runtimeKind ?? "none",
      snapshots: [...record.snapshots],
      recentLogs: [...record.recentLogs],
      error: this.#metadataErrors.get(agentId) ?? live.error,
    };
  }

  async boot(agentId: string): Promise<AgentVmState> {
    const agent = this.store.agent(agentId);
    if (!agent) throw new Error(`Agent not found: ${agentId}`);
    await this.ensureAgentVm(agent);
    const record = this.#records.get(agentId)!;
    const live = this.#getLive(agentId);
    const sandboxTools = resolveLinuxSandboxTools();
    if (record.spec.isolationMode !== "linux-namespace" || !sandboxTools) {
      live.status = "error";
      live.error = "Secure VM execution is unavailable on this host; no unsandboxed host-process fallback is allowed.";
      this.#emitVm(await this.getVmState(agentId));
      throw new Error(live.error);
    }

    if (live.status === "running" && live.sentinel && !live.sentinel.killed && live.sentinel.exitCode === null) {
      return this.getVmState(agentId);
    }

    live.status = "booting";
    live.error = undefined;
    this.#emitVm(await this.getVmState(agentId));

    try {
      const env = this.#buildVmEnv(record.spec);
      const sentinel = spawn(
        sandboxTools.unshare,
        [
          "--user",
          "--map-root-user",
          "--mount",
          "--uts",
          "--ipc",
          "--pid",
          "--net",
          "--fork",
          "--kill-child=KILL",
          "--",
          process.execPath,
          "-e",
          'process.on("SIGTERM",()=>process.exit(0));process.on("SIGINT",()=>process.exit(0));setInterval(()=>{},60000);',
        ],
        { cwd: record.spec.workspaceMount, env, stdio: "ignore", detached: true },
      );
      await new Promise<void>((resolveSpawn, rejectSpawn) => {
        sentinel.once("spawn", resolveSpawn);
        sentinel.once("error", rejectSpawn);
      });

      sentinel.unref();
      live.sentinel = sentinel;
      live.pid = sentinel.pid;
      live.status = "running";
      live.bootedAt = now();
      record.lastActiveAt = live.bootedAt;
      await this.#saveRecord(record);

      sentinel.once("exit", () => {
        if (live.sentinel === sentinel) {
          live.sentinel = undefined;
          live.pid = undefined;
          if (live.status === "running") {
            live.status = "stopped";
            void this.getVmState(agentId).then((st) => this.#emitVm(st)).catch(() => undefined);
          }
        }
      });

      const state = await this.getVmState(agentId);
      this.#emitVm(state);
      this.store.logActivity({
        kind: "vm.booted",
        agentId,
        summary: `Booted ${record.spec.hostname} (${record.spec.isolationMode})`,
      });
      return state;
    } catch (error) {
      if (live.sentinel) {
        const sentinel = live.sentinel;
        live.sentinel = undefined;
        await this.#terminateAndWait(sentinel);
      }
      live.pid = undefined;
      live.bootedAt = undefined;
      live.status = "error";
      live.error = error instanceof Error ? error.message : String(error);
      const state = await this.getVmState(agentId);
      this.#emitVm(state);
      return state;
    }
  }

  async stop(agentId: string): Promise<AgentVmState> {
    const live = this.#getLive(agentId);
    for (const child of live.activeChildren) {
      this.#killProcess(child, true);
    }
    live.activeChildren.clear();
    if (live.sentinel) {
      const sentinel = live.sentinel;
      live.sentinel = undefined;
      await this.#terminateAndWait(sentinel);
    }
    live.pid = undefined;
    live.bootedAt = undefined;
    live.status = "stopped";
    live.error = undefined;
    const state = await this.getVmState(agentId);
    this.#emitVm(state);
    return state;
  }

  async stopAll(): Promise<void> {
    const ids = [...this.#live.keys()];
    await Promise.all(ids.map((agentId) => this.stop(agentId).catch(() => undefined)));
  }

  async reset(agentId: string): Promise<AgentVmState> {
    const agent = this.store.agent(agentId);
    if (!agent) throw new Error(`Agent not found: ${agentId}`);
    await this.stop(agentId);
    const record = this.#records.get(agentId) ?? (await this.#loadRecord(buildDefaultVmSpec(agent, { dataRoot: this.#dataRoot, isolationMode: this.#isolationMode })));
    const tmpDir = join(record.spec.rootDir, "rootfs", "tmp");
    const logDir = join(record.spec.rootDir, "rootfs", "var", "log");
    await rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    await rm(logDir, { recursive: true, force: true }).catch(() => undefined);
    await this.#ensureVmDirectories(record.spec);
    record.recentLogs = [];
    record.lastActiveAt = now();
    await this.#saveRecord(record);
    const state = await this.getVmState(agentId);
    this.#emitVm(state);
    return state;
  }

  async removeAgentVm(agentId: string): Promise<void> {
    await this.stop(agentId).catch(() => undefined);
    this.#live.delete(agentId);
    const record = this.#records.get(agentId);
    this.#records.delete(agentId);
    const rootDir = record?.spec.rootDir ?? resolve(join(this.#dataRoot, "vms", safeAgentKey(agentId)));
    await rm(rootDir, { recursive: true, force: true }).catch(() => undefined);
    this.store.bus.emit({ type: "vm.remove", agentId });
  }

  async updateSpec(
    agentId: string,
    patch: Partial<Pick<AgentVmSpec, "cpuCores" | "memoryMb" | "diskMb" | "networkPolicy" | "autoBoot">>,
  ): Promise<AgentVmState> {
    const agent = this.store.agent(agentId);
    if (!agent) throw new Error(`Agent not found: ${agentId}`);
    await this.ensureAgentVm(agent);
    const record = this.#records.get(agentId)!;
    if (patch.networkPolicy !== undefined && patch.networkPolicy !== "offline") {
      throw new Error("Only the enforced offline VM network policy is currently supported; outbound and restricted egress are unavailable.");
    }
    if (patch.cpuCores !== undefined) record.spec.cpuCores = clampInt(patch.cpuCores, 1, 8);
    if (patch.memoryMb !== undefined) record.spec.memoryMb = clampInt(patch.memoryMb, 256, 16384);
    if (patch.diskMb !== undefined) record.spec.diskMb = clampInt(patch.diskMb, 512, 102400);
    if (patch.networkPolicy !== undefined) record.spec.networkPolicy = "offline";
    if (patch.autoBoot !== undefined) record.spec.autoBoot = Boolean(patch.autoBoot);
    agent.vm = { ...record.spec };
    this.store.upsertAgent(agent);
    await this.#saveRecord(record);
    const state = await this.getVmState(agentId);
    this.#emitVm(state);
    return state;
  }

  async exec(
    agentId: string,
    command: string,
    options: { cwd?: string; timeoutMs?: number } = {},
  ): Promise<{ entry: AgentVmConsoleEntry; vm: AgentVmState }> {
    const stopGeneration = this.#emergencyStopGeneration;
    const cleanCmd = String(command ?? "");
    if (!cleanCmd.trim()) throw new Error("Command cannot be empty");
    if (cleanCmd.includes("\0")) throw new Error("Command contains invalid null bytes");
    if (cleanCmd.length > MAX_COMMAND_CHARS) {
      throw new Error(`Command exceeds ${MAX_COMMAND_CHARS} characters`);
    }

    const agent = this.store.agent(agentId);
    if (!agent) throw new Error(`Agent not found: ${agentId}`);
    const fwDecision = this.store.firewall.evaluateToolCall({
      agentId,
      toolName: "vm_exec",
      arguments: { command: cleanCmd, cwd: options.cwd },
      agentEgressAllowlist: agent.egressAllowlist,
    });
    if (!fwDecision.allowed) {
      throw new Error(`VM execution blocked by Security Firewall: ${fwDecision.reason}`);
    }
    if (fwDecision.action === "redact") throw new Error("VM command requires argument redaction, which cannot safely be applied to a shell command. Review and revise it before retrying.");
    await this.ensureAgentVm(agent);
    const live = this.#getLive(agentId);
    if (live.status !== "running") {
      await this.boot(agentId);
    }

    const record = this.#records.get(agentId)!;
    const spec = record.spec;
    const vmHome = join(spec.rootDir, "rootfs", "home", "agent");
    let resolvedCwd = spec.workspaceMount;
    if (spec.isolationMode !== "linux-namespace") {
      throw new Error("Secure VM execution is unavailable on this host; no unsandboxed host-process fallback is allowed.");
    }
    if (options.cwd && options.cwd.trim()) {
      const requested = options.cwd.trim();
      if (requested === "~" || requested === "/home/agent") {
        resolvedCwd = vmHome;
      } else if (requested.startsWith("~/")) {
        resolvedCwd = await resolveRealPathInsideRoot(vmHome, requested.slice(2));
      } else if (requested === "/workspace") {
        resolvedCwd = spec.workspaceMount;
      } else if (requested.startsWith("/workspace/")) {
        resolvedCwd = await resolveRealPathInsideRoot(spec.workspaceMount, requested.slice("/workspace/".length));
      } else if (requested.startsWith("/home/agent/")) {
        resolvedCwd = await resolveRealPathInsideRoot(vmHome, requested.slice("/home/agent/".length));
      } else if (isAbsolute(requested)) {
        const absolute = resolve(requested);
        if (isWithinPath(spec.workspaceMount, absolute)) {
          resolvedCwd = await resolveRealPathInsideRoot(spec.workspaceMount, relative(spec.workspaceMount, absolute));
        } else if (isWithinPath(vmHome, absolute)) {
          resolvedCwd = await resolveRealPathInsideRoot(vmHome, relative(vmHome, absolute));
        } else {
          throw new Error("VM working directory must be inside the workspace or VM home");
        }
      } else {
        resolvedCwd = await resolveRealPathInsideRoot(spec.workspaceMount, requested);
      }
    }
    const workingDirectoryInfo = await stat(resolvedCwd);
    if (!workingDirectoryInfo.isDirectory()) throw new Error("VM working directory must be a directory");
    const sandboxCwd = isWithinPath(spec.workspaceMount, resolvedCwd)
      ? join("/workspace", relative(spec.workspaceMount, resolvedCwd))
      : isWithinPath(vmHome, resolvedCwd)
        ? join("/home/agent", relative(vmHome, resolvedCwd))
        : (() => { throw new Error("VM working directory escapes the workspace and VM home"); })();

    const timeoutMs = clampInt(options.timeoutMs ?? DEFAULT_EXEC_TIMEOUT_MS, 1_000, MAX_EXEC_TIMEOUT_MS);
    const env = this.#buildVmEnv(spec);
    Object.assign(env, {
      PATH: "/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin",
      HOME: "/home/agent",
      TMPDIR: "/tmp",
      TMP: "/tmp",
      TEMP: "/tmp",
      OPENCREW_WORKSPACE: "/workspace",
      OPENCREW_VM_NET: "offline",
    });
    const started = Date.now();
    // VM preparation and boot are asynchronous; re-check at the spawn boundary.
    if (this.store.securityConfig.emergencyKillSwitch || stopGeneration !== this.#emergencyStopGeneration) throw new Error("Emergency Kill Switch interrupted VM preparation; command was not started. Inspect effects before retrying.");

    const invocation = await createLinuxSandboxInvocation({
      workspace: spec.workspaceMount,
      home: vmHome,
      cwd: sandboxCwd,
      command: cleanCmd,
      hostname: spec.hostname,
      env,
    });
    let result: { exitCode: number; stdout: string; stderr: string; stdoutTruncated: boolean; stderrTruncated: boolean };
    try {
      result = await new Promise<{ exitCode: number; stdout: string; stderr: string; stdoutTruncated: boolean; stderrTruncated: boolean }>((resolveExec) => {
      const child = spawn(invocation.executable, invocation.args, {
        cwd: invocation.cwd,
        env: invocation.env,
        stdio: ["ignore", "pipe", "pipe"],
        detached: true,
      });

      live.activeChildren.add(child);
      let stdout = "";
      let stderr = "";
      let timedOut = false;
      let stdoutTruncated = false;
      let stderrTruncated = false;

      const appendChunk = (target: "stdout" | "stderr", chunk: Buffer) => {
        const str = chunk.toString("utf8");
        if (target === "stdout") {
          if (stdout.length + str.length > MAX_OUTPUT_CHARS) stdoutTruncated = true;
          if (stdout.length < MAX_OUTPUT_CHARS) stdout += str.slice(0, MAX_OUTPUT_CHARS - stdout.length);
        } else {
          if (stderr.length + str.length > MAX_OUTPUT_CHARS) stderrTruncated = true;
          if (stderr.length < MAX_OUTPUT_CHARS) stderr += str.slice(0, MAX_OUTPUT_CHARS - stderr.length);
        }
      };

      child.stdout?.on("data", (buf: Buffer) => appendChunk("stdout", buf));
      child.stderr?.on("data", (buf: Buffer) => appendChunk("stderr", buf));

      const timer = setTimeout(() => {
        timedOut = true;
        this.#killProcess(child, true);
      }, timeoutMs);

      child.once("error", (err) => {
        clearTimeout(timer);
        live.activeChildren.delete(child);
        resolveExec({ exitCode: 127, stdout, stderr: `${stderr}\n${err.message}`.trim(), stdoutTruncated, stderrTruncated });
      });

      child.once("close", (code, signal) => {
        clearTimeout(timer);
        live.activeChildren.delete(child);
        const exitCode = timedOut ? 124 : (code ?? 1);
        const detail = timedOut ? `[VM command timed out after ${timeoutMs}ms]` : signal ? `[VM command terminated by ${signal}]` : code === null ? "[VM command exited without a status]" : "";
        const finalErr = [stderr, detail].filter(Boolean).join("\n");
        resolveExec({ exitCode, stdout, stderr: finalErr, stdoutTruncated, stderrTruncated });
      });
      });
    } finally {
      await invocation.cleanup();
    }

    const entry: AgentVmConsoleEntry = {
      id: id("vmlog"),
      command: cleanCmd,
      exitCode: result.exitCode,
      stdout: redactText(result.stdout),
      stderr: redactText(result.stderr),
      stdoutTruncated: result.stdoutTruncated,
      stderrTruncated: result.stderrTruncated,
      durationMs: Math.max(1, Date.now() - started),
      at: now(),
    };

    record.lastActiveAt = entry.at;
    record.recentLogs.push(entry);
    if (record.recentLogs.length > MAX_LOGS) {
      record.recentLogs.splice(0, record.recentLogs.length - MAX_LOGS);
    }
    await this.#saveRecord(record);

    this.store.bus.emit({ type: "vm.log", agentId, entry });
    const vmState = await this.getVmState(agentId);
    this.#emitVm(vmState);
    return { entry, vm: vmState };
  }

  async listFiles(agentId: string, subPath = ""): Promise<AgentVmFileEntry[]> {
    const agent = this.store.agent(agentId);
    if (!agent) throw new Error(`Agent not found: ${agentId}`);
    await this.ensureAgentVm(agent);
    const root = this.#records.get(agentId)!.spec.workspaceMount;
    if (subPath && hasSensitivePathPart(subPath)) return [];
    let target: string;
    try {
      target = await resolveVmFilePath(root, subPath || ".");
    } catch {
      return [];
    }
    const entries = await readdir(target, { withFileTypes: true }).catch(() => []);
    const files: AgentVmFileEntry[] = [];
    for (const entry of entries) {
      if (isSensitiveSegment(entry.name) || (!entry.isDirectory() && !entry.isFile())) continue;
      const full = join(target, entry.name);
      const safe = await resolveVmFilePath(root, full).catch(() => null);
      if (!safe) continue;
      const info = await lstat(safe).catch(() => null);
      if (!info || info.isSymbolicLink() || (info.isFile() && info.nlink !== 1)) continue;
      files.push({
        name: entry.name,
        path: relative(root, safe),
        dir: entry.isDirectory(),
        size: info.size,
        modifiedAt: info.mtime.toISOString(),
      });
    }
    return files.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
  }

  async readFile(agentId: string, filePath: string): Promise<{ path: string; content: string; truncated: boolean }> {
    if (!filePath.trim() || hasSensitivePathPart(filePath)) {
      throw new Error("Access denied to path inside VM");
    }
    const agent = this.store.agent(agentId);
    if (!agent) throw new Error(`Agent not found: ${agentId}`);
    await this.ensureAgentVm(agent);
    const root = this.#records.get(agentId)!.spec.workspaceMount;
    const resolved = await resolveVmFilePath(root, filePath);
    const file = await open(resolved, constants.O_RDONLY | constants.O_NONBLOCK | (constants.O_NOFOLLOW ?? 0));
    try {
      const info = await file.stat();
      if (!info.isFile() || info.nlink !== 1) throw new Error("Access denied: target is not a single-link regular file");
      const buffer = Buffer.alloc(MAX_VM_READ_BYTES + 1);
      let bytes = 0;
      while (bytes < buffer.length) {
        const { bytesRead } = await file.read(buffer, bytes, buffer.length - bytes, null);
        if (!bytesRead) break;
        bytes += bytesRead;
      }
      const truncated = bytes > MAX_VM_READ_BYTES;
      // Avoid exposing an incomplete UTF-8 character at the preview boundary.
      const decoder = new StringDecoder("utf8");
      const content = decoder.write(buffer.subarray(0, Math.min(bytes, MAX_VM_READ_BYTES))) + (truncated ? "" : decoder.end());
      return { path: relative(root, resolved), content: redactText(content), truncated };
    } finally { await file.close(); }
  }

  async writeFile(agentId: string, filePath: string, content: string): Promise<{ path: string; size: number }> {
    if (!filePath.trim() || hasSensitivePathPart(filePath)) {
      throw new Error("Access denied to path inside VM");
    }
    const agent = this.store.agent(agentId);
    if (!agent) throw new Error(`Agent not found: ${agentId}`);
    await this.ensureAgentVm(agent);
    const root = this.#records.get(agentId)!.spec.workspaceMount;
    const resolved = await resolveVmFilePath(root, filePath, true);
    await mkdir(dirname(resolved), { recursive: true });
    await resolveVmFilePath(root, filePath, true);
    // Open without truncating first, then validate the opened inode. In
    // particular, do not truncate a hard link or block on a named pipe.
    const file = await open(resolved, constants.O_WRONLY | constants.O_CREAT | constants.O_NONBLOCK | (constants.O_NOFOLLOW ?? 0), 0o600);
    try {
      const info = await file.stat();
      if (!info.isFile() || info.nlink !== 1) throw new Error("Access denied: target is not a single-link regular file");
      await file.truncate(0);
      await file.writeFile(content, "utf8");
    } finally { await file.close(); }
    return { path: relative(root, resolved), size: Buffer.byteLength(content, "utf8") };
  }

  async createSnapshot(agentId: string, label?: string): Promise<{ snapshot: AgentVmSnapshot; vm: AgentVmState }> {
    return this.#withSnapshotLock(agentId, async () => {
      const agent = this.store.agent(agentId);
      if (!agent) throw new Error(`Agent not found: ${agentId}`);
      await this.ensureAgentVm(agent);
      const record = this.#records.get(agentId)!;
      if (record.snapshots.length >= MAX_SNAPSHOTS) throw new Error(`Snapshot limit (${MAX_SNAPSHOTS}) reached. Review and explicitly delete an old snapshot before creating another.`);
      const snapId = id("snap");
      const snapRoot = resolvePathInsideRoot(join(record.spec.rootDir, "snapshots"), snapId);
      const filesDir = join(snapRoot, "files");
      await mkdir(filesDir, { recursive: true });

      const stats = snapshotCopyStats();
      try {
        await this.#copyWorkspaceTree(record.spec.workspaceMount, record.spec.workspaceMount, filesDir, stats);
      } catch (error) {
        throw new Error(`Snapshot creation failed; an unregistered partial archive may remain at ${snapRoot}: ${error instanceof Error ? error.message : String(error)}`);
      }

      const snapshot: AgentVmSnapshot = {
        id: snapId,
        label: label?.trim() || `Checkpoint ${record.snapshots.length + 1}`,
        createdAt: now(),
        sizeBytes: stats.sizeBytes,
        fileCount: stats.fileCount,
        omissions: stats.omissions,
      };
      await writeFile(join(snapRoot, "manifest.json"), JSON.stringify(snapshot, null, 2), "utf8");
      record.snapshots.unshift(snapshot);
      await this.#saveRecord(record);
      const vm = await this.getVmState(agentId);
      this.#emitVm(vm);
      return { snapshot, vm };
    });
  }

  /** Recover snapshot contents to a new directory; never overlay the live workspace. */
  async restoreSnapshot(agentId: string, snapshotId: string): Promise<{ vm: AgentVmState; restoredPath: string; fileCount: number; sizeBytes: number; warning: string }> {
    return this.#withSnapshotLock(agentId, async () => {
      const agent = this.store.agent(agentId);
      if (!agent) throw new Error(`Agent not found: ${agentId}`);
      await this.ensureAgentVm(agent);
      const record = this.#records.get(agentId)!;
      const snap = record.snapshots.find((s) => s.id === snapshotId);
      if (!snap) throw new Error(`Snapshot not found: ${snapshotId}`);
      const snapRoot = await resolveRealPathInsideRoot(join(record.spec.rootDir, "snapshots"), snap.id);
      const filesDir = await resolveRealPathInsideRoot(snapRoot, "files");
      if (!(await stat(filesDir)).isDirectory()) throw new Error("Snapshot archive is not a directory");

      const root = record.spec.workspaceMount;
      const dest = await mkdtemp(join(root, "snapshot-recovery-"));
      const restoredPath = relative(root, dest);
      const stats = snapshotCopyStats();
      try {
        await this.#copyWorkspaceTree(filesDir, filesDir, dest, stats);
      } catch (error) {
        // Preserve any partial output for inspection rather than deleting raced-in files.
        throw new Error(`Snapshot recovery failed; partial files may remain at ${restoredPath}: ${error instanceof Error ? error.message : String(error)}`);
      }
      record.lastActiveAt = now();
      await this.#saveRecord(record);
      const vm = await this.getVmState(agentId);
      this.#emitVm(vm);
      return { vm, restoredPath, fileCount: stats.fileCount, sizeBytes: stats.sizeBytes, warning: "Recovered to a separate directory; current files were not intentionally replaced. Snapshots omit sensitive paths and may be incomplete due to size, count, read errors or concurrent changes. Review before using." };
    });
  }

  /** Explicit, irreversible removal; no automatic snapshot retention deletion. */
  async deleteSnapshot(agentId: string, snapshotId: string): Promise<AgentVmState> {
    return this.#withSnapshotLock(agentId, async () => {
      const agent = this.store.agent(agentId);
      if (!agent) throw new Error(`Agent not found: ${agentId}`);
      await this.ensureAgentVm(agent);
      const record = this.#records.get(agentId)!;
      const index = record.snapshots.findIndex((item) => item.id === snapshotId);
      if (index < 0) throw new Error(`Snapshot not found: ${snapshotId}`);
      const snapshotPath = await resolveRealPathInsideRoot(join(record.spec.rootDir, "snapshots"), snapshotId, { allowMissingLeaf: true });
      await rm(snapshotPath, { recursive: true, force: true });
      record.snapshots.splice(index, 1);
      await this.#saveRecord(record);
      const vm = await this.getVmState(agentId);
      this.#emitVm(vm);
      return vm;
    });
  }

  async #withSnapshotLock<T>(agentId: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.#snapshotQueues.get(agentId);
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    this.#snapshotQueues.set(agentId, pending);
    if (previous) await previous;
    try { return await operation(); }
    finally {
      release();
      if (this.#snapshotQueues.get(agentId) === pending) this.#snapshotQueues.delete(agentId);
    }
  }

  // ---- helpers -----------------------------------------------------------

  #getLive(agentId: string): LiveVmRuntime {
    let live = this.#live.get(agentId);
    if (!live) {
      live = { status: "stopped", activeChildren: new Set() };
      this.#live.set(agentId, live);
    }
    return live;
  }

  #emitVm(vm: AgentVmState): void {
    this.store.bus.emit({ type: "vm.upsert", vm });
  }

  #buildVmEnv(spec: AgentVmSpec): NodeJS.ProcessEnv {
    const home = join(spec.rootDir, "rootfs", "home", "agent");
    const tmp = join(spec.rootDir, "rootfs", "tmp");
    const env: NodeJS.ProcessEnv = {
      PATH: process.env.PATH ?? "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
      HOME: home,
      TMPDIR: tmp,
      TMP: tmp,
      TEMP: tmp,
      USER: "agent",
      LOGNAME: "agent",
      HOSTNAME: spec.hostname,
      OPENCREW_VM_ID: spec.vmId,
      OPENCREW_AGENT_ID: spec.agentId,
      OPENCREW_WORKSPACE: spec.workspaceMount,
      OPENCREW_VM_NET: spec.networkPolicy,
      TERM: "xterm-256color",
      LANG: "C.UTF-8",
      NO_COLOR: "1",
    };
    if (spec.networkPolicy === "offline") {
      env.HTTP_PROXY = "http://127.0.0.1:0";
      env.HTTPS_PROXY = "http://127.0.0.1:0";
      env.http_proxy = "http://127.0.0.1:0";
      env.https_proxy = "http://127.0.0.1:0";
      env.ALL_PROXY = "socks5://127.0.0.1:0";
    }
    return env;
  }

  async #ensureVmDirectories(spec: AgentVmSpec): Promise<void> {
    await ensureSafeDirectoryInsideRoot(spec.rootDir, spec.rootDir);
    const rootfs = await ensureSafeDirectoryInsideRoot(spec.rootDir, join(spec.rootDir, "rootfs"));
    await ensureSafeDirectoryInsideRoot(spec.rootDir, join(rootfs, "home", "agent"));
    await ensureSafeDirectoryInsideRoot(spec.rootDir, join(rootfs, "tmp"));
    await ensureSafeDirectoryInsideRoot(spec.rootDir, join(rootfs, "var", "log"));
    await ensureSafeDirectoryInsideRoot(spec.rootDir, join(rootfs, "etc"));
    await ensureSafeDirectoryInsideRoot(spec.rootDir, spec.browserProfileDir);
    await ensureSafeDirectoryInsideRoot(spec.rootDir, join(spec.rootDir, "snapshots"));

    const hostnameFile = join(rootfs, "etc", "hostname");
    try {
      const info = await lstat(hostnameFile);
      if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1) throw new Error("VM hostname path must be a single-link regular file");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    const hostnameHandle = await open(
      hostnameFile,
      constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | (constants.O_NOFOLLOW ?? 0),
      0o600,
    );
    try { await hostnameHandle.writeFile(`${spec.hostname}\n`, "utf8"); }
    finally { await hostnameHandle.close(); }
  }

  async #loadRecord(spec: AgentVmSpec): Promise<PersistedVmRecord> {
    const file = join(spec.rootDir, "vm.json");
    let info;
    try { info = await lstat(file); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new Error(`Cannot read VM metadata: ${error instanceof Error ? error.message : String(error)}`);
      const snapshotDir = await opendir(join(spec.rootDir, "snapshots"));
      let hasArchive = false;
      try { hasArchive = (await snapshotDir.read()) !== null; } finally { await snapshotDir.close(); }
      if (hasArchive) throw new Error("VM metadata is missing but snapshot files exist. Preserve them and inspect before recovery; no empty record was created.");
      return { spec, snapshots: [], recentLogs: [] };
    }
    if (!info.isFile() || info.size > 8 * 1024 * 1024) throw new Error("VM metadata is not a regular file or exceeds 8 MiB. The original was preserved.");
    let parsed: Partial<PersistedVmRecord>;
    try {
      const value: unknown = JSON.parse(await readFile(file, "utf8"));
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("not an object");
      parsed = value as Partial<PersistedVmRecord>;
      if (!Array.isArray(parsed.snapshots) || parsed.snapshots.some((entry) => !entry || typeof entry !== "object" || typeof entry.id !== "string" || !entry.id || typeof entry.label !== "string")) throw new Error("invalid snapshot list");
      if (parsed.recentLogs !== undefined && !Array.isArray(parsed.recentLogs)) throw new Error("invalid log list");
    } catch (error) {
      throw new Error(`VM metadata could not be read or validated. The original was preserved; inspect it before recovery: ${error instanceof Error ? error.message : String(error)}`);
    }
    return {
      spec: { ...spec, ...(parsed.spec ?? {}) },
      snapshots: parsed.snapshots!,
      recentLogs: (parsed.recentLogs ?? []).slice(-MAX_LOGS),
      lastActiveAt: parsed.lastActiveAt,
    };
  }

  async #saveRecord(record: PersistedVmRecord): Promise<void> {
    const key = record.spec.agentId;
    const previous = this.#saveQueues.get(key);
    const save = (async () => {
      if (previous) await previous.catch(() => undefined);
      const file = join(record.spec.rootDir, "vm.json");
      const temporary = join(record.spec.rootDir, `.vm-${id("write")}.tmp`);
      try {
        await mkdir(record.spec.rootDir, { recursive: true });
        await writeFile(temporary, JSON.stringify(record, null, 2), { encoding: "utf8", flag: "wx", mode: 0o600 });
        await rename(temporary, file);
        this.#metadataErrors.delete(key);
      } catch (error) {
        await rm(temporary, { force: true }).catch(() => undefined);
        const message = `VM metadata could not be saved; inspect the existing record and snapshot files before retrying: ${error instanceof Error ? error.message : String(error)}`;
        this.#metadataErrors.set(key, message);
        throw new Error(message);
      }
    })();
    this.#saveQueues.set(key, save);
    try { await save; }
    finally { if (this.#saveQueues.get(key) === save) this.#saveQueues.delete(key); }
  }

  async #computeDirSize(dirPath: string, maxEntries: number): Promise<number> {
    let total = 0;
    let seen = 0;
    const walk = async (cur: string) => {
      if (seen >= maxEntries) return;
      const entries = await readdir(cur, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        if (seen >= maxEntries) return;
        if (isSensitiveSegment(entry.name)) continue;
        seen += 1;
        const full = join(cur, entry.name);
        if (entry.isDirectory()) {
          await walk(full);
        } else if (entry.isFile()) {
          const info = await stat(full).catch(() => null);
          if (info) total += info.size;
        }
      }
    };
    await walk(dirPath);
    return total;
  }

  async #copyWorkspaceTree(
    srcRoot: string,
    curDir: string,
    destRoot: string,
    stats: SnapshotCopyStats,
  ): Promise<void> {
    if (stats.omissions.fileLimitReached || stats.omissions.scanLimitReached) return;
    const directory = await opendir(curDir).catch(() => null);
    if (!directory) { stats.omissions.unreadableEntries++; return; }
    for await (const entry of directory) {
      if (stats.scannedEntries >= MAX_SNAPSHOT_SCANNED_ENTRIES) { stats.omissions.scanLimitReached = true; return; }
      if (stats.fileCount >= MAX_SNAPSHOT_FILES) { stats.omissions.fileLimitReached = true; return; }
      stats.scannedEntries++;
      if (isSensitiveSegment(entry.name)) { stats.omissions.sensitiveEntries++; continue; }
      if (!entry.isDirectory() && !entry.isFile()) { stats.omissions.symlinkOrSpecialEntries++; continue; }
      const srcFull = join(curDir, entry.name);
      const safeSrc = await resolveRealPathInsideRoot(srcRoot, srcFull).catch(() => null);
      if (!safeSrc) { stats.omissions.unreadableEntries++; continue; }
      const rel = relative(srcRoot, safeSrc);
      const destFull = resolvePathInsideRoot(destRoot, rel);
      if (entry.isDirectory()) {
        await mkdir(destFull, { recursive: true });
        await this.#copyWorkspaceTree(srcRoot, safeSrc, destRoot, stats);
        if (stats.omissions.fileLimitReached || stats.omissions.scanLimitReached) return;
      } else {
        // Check and copy from the same opened file, not a second pathname.
        // NOFOLLOW prevents a swapped leaf symlink on platforms that support it.
        const source = await open(safeSrc, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (constants.O_NOFOLLOW ?? 0)).catch(() => null);
        if (!source) { stats.omissions.unreadableEntries++; continue; }
        try {
          const info = await source.stat();
          if (!info.isFile()) { stats.omissions.unreadableEntries++; continue; }
          // A harmless-looking hard link can alias a sensitive workspace file.
          if (info.nlink !== 1) { stats.omissions.symlinkOrSpecialEntries++; continue; }
          if (stats.sizeBytes + info.size > MAX_SNAPSHOT_BYTES) { stats.omissions.overSizeFiles++; continue; }
          await mkdir(dirname(destFull), { recursive: true });
          const destination = await open(destFull, "wx");
          let copied: number;
          try { copied = await copyBoundedFile(source, destination, MAX_SNAPSHOT_BYTES - stats.sizeBytes); }
          finally { await destination.close(); }
          const after = await source.stat().catch(() => null);
          if (!after || copied !== info.size || info.size !== after.size || info.mtimeMs !== after.mtimeMs || info.ctimeMs !== after.ctimeMs) stats.omissions.changedDuringCopy++;
          stats.fileCount++;
          stats.sizeBytes += copied;
        } finally { await source.close(); }
      }
    }
  }

  #killProcess(child: ChildProcess, immediate = false): void {
    const sendSignal = (sig: NodeJS.Signals) => {
      if (process.platform !== "win32" && typeof child.pid === "number" && child.pid > 0) {
        try {
          process.kill(-child.pid, sig);
          return;
        } catch {
          // fallback to direct child signal when child is not a process group leader
        }
      }
      try {
        child.kill(sig);
      } catch {
        // ignore
      }
    };
    if (immediate) { sendSignal("SIGKILL"); return; }
    sendSignal("SIGTERM");
    // The group leader can exit on TERM while a descendant ignores it and
    // keeps the command's pipes open. Escalate until the child closes, not
    // merely until the leader reports an exit status.
    const force = setTimeout(() => sendSignal("SIGKILL"), 300);
    child.once("close", () => clearTimeout(force));
    force.unref();
  }

  async #terminateAndWait(child: ChildProcess): Promise<void> {
    if (child.exitCode !== null || child.signalCode !== null) return;
    await new Promise<void>((resolveWait) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        child.removeListener("exit", done);
        child.removeListener("close", done);
        resolveWait();
      };
      // Keep the wait timer ref'd until termination settles so Node's event loop does not exit early.
      const timer = setTimeout(done, 1_500);
      child.once("exit", done);
      child.once("close", done);
      this.#killProcess(child);
    });
  }
}

export function basenameSafe(value: string): string {
  return basename(value).replace(/[^a-zA-Z0-9._-]/g, "_");
}
