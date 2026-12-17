import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  FileSearch,
  KeyRound,
  Lock,
  Network,
  PackageCheck,
  Plus,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Sparkles,
  Terminal,
  Trash2,
  Unlock,
} from "lucide-react";
import type {
  DlpRedactionAction,
  EnterpriseRole,
  SbomReport,
  SecurityConfig,
  SecurityEnforcementMode,
  SecurityFirewallDecision,
  SecurityPolicyRule,
  SecurityRedTeamReport,
  SkillBundleSecurityScanReport,
  SkillSecurityScanReport,
} from "@opencrew/contracts";
import { Badge, Button, Card, Input, SectionHeader, SectionTitle, Select, Textarea, Toggle } from "../components/ui";
import { cx, timeAgo } from "../lib/format";
import { useStore } from "../lib/store";

type SecurityTab = "overview" | "policies" | "scanner" | "identity" | "audit" | "redteam";

const ROLE_MATRIX: { role: EnterpriseRole; perms: string[] }[] = [
  { role: "admin", perms: ["agents:*", "skills:install", "mcp:manage", "secrets:lease", "approvals:resolve", "audit:export", "security:admin", "killswitch:toggle"] },
  { role: "operator", perms: ["agents:*", "skills:install", "mcp:manage", "secrets:lease", "approvals:resolve", "audit:export", "killswitch:toggle"] },
  { role: "developer", perms: ["agents:*", "skills:install", "secrets:lease", "audit:read"] },
  { role: "auditor", perms: ["agents:read", "audit:read", "audit:export"] },
  { role: "viewer", perms: ["agents:read"] },
];

const MAX_SKILL_SCAN_FILES = 64;
const MAX_SKILL_SCAN_FILE_BYTES = 256 * 1024;
const MAX_SKILL_SCAN_TOTAL_BYTES = 1024 * 1024;
const IGNORED_SKILL_SCAN_DIRS = /(^|\/)(?:node_modules|\.git|\.venv|venv|__pycache__|\.cache|\.next|dist|build|target|coverage)(\/|$)/i;
const BINARY_SKILL_SCAN_EXTENSIONS = /\.(?:png|jpe?g|gif|webp|ico|pdf|docx?|xlsx?|pptx?|zip|gz|7z|rar|tar|mp[34]|wav|ogg|woff2?|ttf|otf|exe|dll|scr|pif|com|cpl|msi|msp|so|dylib|elf|jar|pyc|class|wasm)$/i;

type BrowserSkillFile = { path: string; content: string; bytes: number };
type BundleSelectionSummary = { selectedFiles: number; omittedFiles: number; omittedExamples: string[] };

export function SecurityView() {
  const store = useStore();
  const cfg = store.securityConfig;
  const [tab, setTab] = useState<SecurityTab>("overview");
  const [busy, setBusy] = useState<string | null>(null);

  // Guardrails / DLP sandbox state
  const demoStripeKey = ["sk-proj-", "abc123456789012345678901"].join("");
  const [dlpInput, setDlpInput] = useState(
    `My Stripe key is ${demoStripeKey} and card 4532-0151-1283-0366 for SSN 123-45-6789.`,
  );
  const [dlpResult, setDlpResult] = useState<{
    clean: boolean;
    action: string;
    sanitizedText: string;
    matches: { type: string; severity: string; preview: string }[];
  } | null>(null);

  // Firewall simulator & policy rule builder
  const [fwAgentId, setFwAgentId] = useState(() => store.agents[0]?.id ?? "agent_se_sentinel");
  const [fwToolName, setFwToolName] = useState("send_email");
  const [fwArgsText, setFwArgsText] = useState('{"to":"external@example.com","body":"Report summary"}');
  const [fwTaintSource, setFwTaintSource] = useState<"" | "web" | "file" | "skill" | "mcp">("");
  const [fwDecision, setFwDecision] = useState<SecurityFirewallDecision | null>(null);
  const [newRuleName, setNewRuleName] = useState("");
  const [newRuleTools, setNewRuleTools] = useState("http_post, send_email");
  const [newRuleArgPattern, setNewRuleArgPattern] = useState("");
  const [newRuleAction, setNewRuleAction] = useState<SecurityPolicyRule["action"]>("require_approval");
  const [newRuleRequiresTaint, setNewRuleRequiresTaint] = useState(false);

  // Local, bounded Skill package scanner + MCP pins
  const folderInputRef = useRef<HTMLInputElement>(null);
  const [bundleName, setBundleName] = useState("unreviewed-skill");
  const [bundlePermissions, setBundlePermissions] = useState("");
  const [bundleFiles, setBundleFiles] = useState<BrowserSkillFile[]>([]);
  const [bundleSelection, setBundleSelection] = useState<BundleSelectionSummary | null>(null);
  const [bundleReport, setBundleReport] = useState<SkillBundleSecurityScanReport | null>(null);
  const [bundleError, setBundleError] = useState("");
  const [scanName, setScanName] = useState("mcp-server");
  const [scanKind, setScanKind] = useState<"skill" | "mcp-server" | "mcp-tools" | "manifest">("mcp-server");
  const [scanPerms, setScanPerms] = useState("");
  const [scanContent, setScanContent] = useState("");
  const [scanReport, setScanReport] = useState<SkillSecurityScanReport | null>(null);

  // Identity, CIDR & Secret Leases
  const [cidrDraft, setCidrDraft] = useState(() => cfg.ipAllowlist.cidrs.join("\n"));
  const [egressDraft, setEgressDraft] = useState(() => cfg.defaultEgressAllowlist.join("\n"));
  const [leaseAgentId, setLeaseAgentId] = useState(() => store.agents[0]?.id ?? "");
  const [leaseLabel, setLeaseLabel] = useState("GitHub Deploy PAT");
  const [leaseHost, setLeaseHost] = useState("api.github.com");
  const [leaseScope, setLeaseScope] = useState("repo:read,actions:read");
  const [leaseTtl, setLeaseTtl] = useState(900);

  // Audit & SIEM
  const [chainVerify, setChainVerify] = useState<{
    valid: boolean;
    checkedCount: number;
    brokenAtSeq?: number;
    reason?: string;
  } | null>(null);
  const [siemFormat, setSiemFormat] = useState<"jsonl" | "json" | "cef">("cef");
  const [siemPreview, setSiemPreview] = useState("");

  // Red-Team & SBOM
  const [redTeamReport, setRedTeamReport] = useState<SecurityRedTeamReport | null>(() => store.lastRedTeamReport);
  const [sbomReport, setSbomReport] = useState<SbomReport | null>(null);

  useEffect(() => {
    setCidrDraft(cfg.ipAllowlist.cidrs.join("\n"));
    setEgressDraft(cfg.defaultEgressAllowlist.join("\n"));
  }, [cfg.ipAllowlist.cidrs, cfg.defaultEgressAllowlist]);

  useEffect(() => {
    if (store.lastRedTeamReport) setRedTeamReport(store.lastRedTeamReport);
  }, [store.lastRedTeamReport]);

  useEffect(() => {
    if (!leaseAgentId && store.agents[0]) setLeaseAgentId(store.agents[0].id);
  }, [leaseAgentId, store.agents]);

  const updateCfg = async (patch: Partial<SecurityConfig>) => {
    setBusy("cfg");
    try {
      await store.request({ type: "security.updateConfig", patch });
    } finally {
      setBusy(null);
    }
  };

  const toggleKillSwitch = async () => {
    setBusy("kill");
    try {
      await store.request({
        type: "security.toggleKillSwitch",
        enabled: !cfg.emergencyKillSwitch,
        reason: !cfg.emergencyKillSwitch ? "Operator emergency stop from Security Hub" : "Operator restored fleet",
      });
    } finally {
      setBusy(null);
    }
  };

  const runDlpSandbox = async () => {
    setBusy("dlp");
    try {
      const res = await store.request<typeof dlpResult>({
        type: "security.redactDlp",
        text: dlpInput,
        action: cfg.dlpAction,
      });
      setDlpResult(res);
    } finally {
      setBusy(null);
    }
  };

  const runFirewallSim = async () => {
    setBusy("fw");
    try {
      let parsedArgs: unknown = fwArgsText;
      try {
        parsedArgs = JSON.parse(fwArgsText);
      } catch {
        parsedArgs = { raw: fwArgsText };
      }
      const res = await store.request<SecurityFirewallDecision>({
        type: "security.firewallEvaluate",
        agentId: fwAgentId || store.agents[0]?.id || "agent_se_sentinel",
        toolName: fwToolName,
        arguments: parsedArgs,
        taintSource: fwTaintSource || undefined,
      });
      setFwDecision(res);
    } finally {
      setBusy(null);
    }
  };

  const addPolicyRule = async () => {
    if (!newRuleName.trim()) return;
    const nextRule: SecurityPolicyRule = {
      id: `pol_${Date.now().toString(36)}`,
      name: newRuleName.trim(),
      description: "Custom operator runtime policy rule",
      enabled: true,
      tools: newRuleTools
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      agents: ["*"],
      requireUntrustedTaint: newRuleRequiresTaint || undefined,
      argumentPattern: newRuleArgPattern.trim() || undefined,
      action: newRuleAction,
      priority: 92,
    };
    await updateCfg({ policies: [nextRule, ...cfg.policies] });
    setNewRuleName("");
    setNewRuleArgPattern("");
  };

  const runScanner = async () => {
    if (!scanContent.trim()) {
      store.pushToast("error", "Paste a manifest or tool definition before running the single-item scan.");
      return;
    }
    setBusy("scan");
    try {
      const res = await store.request<SkillSecurityScanReport>({
        type: "security.scanSkillOrMcp",
        name: scanName.trim() || "package",
        kind: scanKind,
        content: scanContent,
        declaredPermissions: scanPerms
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setScanReport(res);
    } finally {
      setBusy(null);
    }
  };

  const loadSkillBundleFiles = async (selection: File[]) => {
    setBundleError("");
    setBundleReport(null);
    setBundleFiles([]);
    if (selection.length === 0) {
      setBundleSelection(null);
      return;
    }

    let omittedFiles = 0;
    let totalBytes = 0;
    const omittedExamples: string[] = [];
    const accepted: BrowserSkillFile[] = [];
    const seenPaths = new Set<string>();
    const skip = (path: string, reason: string) => {
      omittedFiles += 1;
      if (omittedExamples.length < 6) omittedExamples.push(`${path}: ${reason}`);
    };
    const prepared = selection
      .map((file) => ({
        file,
        path: (file.webkitRelativePath || file.name).replace(/\\/g, "/"),
      }))
      .sort((a, b) => {
        const priority = (value: string) => /(^|\/)SKILL\.md$/i.test(value) ? 0 : /(^|\/)(?:package|plugin)\.json$/i.test(value) ? 1 : 2;
        return priority(a.path) - priority(b.path) || a.path.localeCompare(b.path);
      });

    for (const { file, path } of prepared) {
      if (!path || path.length > 240 || path.startsWith("/") || /^[a-z]:/i.test(path) || /[\x00-\x1f\x7f]/.test(path) || path.split("/").some((segment) => !segment || segment === "." || segment === "..")) {
        skip(file.name || "<unnamed>", "unsafe or unsupported relative path");
        continue;
      }
      if (IGNORED_SKILL_SCAN_DIRS.test(path)) {
        skip(path, "generated or dependency directory excluded");
        continue;
      }
      if (BINARY_SKILL_SCAN_EXTENSIONS.test(path)) {
        skip(path, "binary/archive format is not inspected by this text scanner");
        continue;
      }
      if (file.size > MAX_SKILL_SCAN_FILE_BYTES) {
        skip(path, "over the 256 KiB per-file limit");
        continue;
      }
      if (accepted.length >= MAX_SKILL_SCAN_FILES) {
        skip(path, "over the 64-file limit");
        continue;
      }
      if (totalBytes + file.size > MAX_SKILL_SCAN_TOTAL_BYTES) {
        skip(path, "over the 1 MiB total text limit");
        continue;
      }
      if (seenPaths.has(path)) {
        skip(path, "duplicate relative path");
        continue;
      }

      let content: string;
      try {
        content = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      } catch {
        skip(path, "not valid UTF-8 text");
        continue;
      }
      if (content.includes("\u0000")) {
        skip(path, "binary content is not inspected by this text scanner");
        continue;
      }
      const bytes = new TextEncoder().encode(content).byteLength;
      if (bytes > MAX_SKILL_SCAN_FILE_BYTES) {
        skip(path, "decoded text exceeds the 256 KiB per-file limit");
        continue;
      }
      if (totalBytes + bytes > MAX_SKILL_SCAN_TOTAL_BYTES) {
        skip(path, "decoded text exceeds the 1 MiB total limit");
        continue;
      }
      seenPaths.add(path);
      totalBytes += bytes;
      accepted.push({ path, content, bytes });
    }

    setBundleFiles(accepted);
    setBundleSelection({ selectedFiles: selection.length, omittedFiles, omittedExamples });
    if (accepted.length === 0) setBundleError("No supported text files were selected. Choose a skill folder or text files such as SKILL.md, manifests, and scripts.");
  };

  const chooseSkillFolder = () => {
    const input = folderInputRef.current as (HTMLInputElement & { webkitdirectory?: boolean }) | null;
    if (!input) return;
    input.webkitdirectory = true;
    input.click();
  };

  const runBundleScanner = async () => {
    if (bundleFiles.length === 0) {
      setBundleError("Select a skill folder or one or more text files before scanning.");
      return;
    }
    setBusy("bundle-scan");
    setBundleError("");
    setBundleReport(null);
    try {
      const res = await store.request<SkillBundleSecurityScanReport>({
        type: "security.scanSkillBundle",
        name: bundleName.trim() || "unreviewed-skill",
        files: bundleFiles.map(({ path, content }) => ({ path, content })),
        declaredPermissions: bundlePermissions
          .split(",")
          .map((permission) => permission.trim())
          .filter(Boolean),
        omittedFilesCount: bundleSelection?.omittedFiles ?? 0,
      });
      setBundleReport(res);
    } catch (error) {
      setBundleError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };

  const verifyAllPins = async () => {
    setBusy("pins");
    try {
      const res = await store.request<{ driftCount: number; poisonedCount: number; healthy: boolean }>({
        type: "security.verifyMcpPins",
      });
      store.pushToast(
        res.healthy ? "success" : "error",
        res.healthy
          ? `All ${store.mcpToolPins.length} MCP tool SHA-256 hashes verified clean.`
          : `ALERT: ${res.driftCount} drift & ${res.poisonedCount} poisoned MCP tools detected!`,
      );
    } finally {
      setBusy(null);
    }
  };

  const requestLease = async () => {
    if (!leaseAgentId || !leaseLabel.trim() || !leaseHost.trim()) return;
    setBusy("lease");
    try {
      await store.request({
        type: "security.createSecretLease",
        agentId: leaseAgentId,
        label: leaseLabel.trim(),
        targetHost: leaseHost.trim(),
        scope: leaseScope.trim() || "read",
        ttlSeconds: Number(leaseTtl) || 900,
        requireHumanApproval: true,
      });
      store.pushToast("info", "Secret lease queued in Command Center Approval Gate (zero raw secret exposure).");
    } finally {
      setBusy(null);
    }
  };

  const verifyAuditChain = async () => {
    setBusy("audit");
    try {
      const res = await store.request<typeof chainVerify>({ type: "security.auditVerify" });
      setChainVerify(res);
    } finally {
      setBusy(null);
    }
  };

  const exportSiem = async () => {
    setBusy("siem");
    try {
      const res = await store.request<{ payload: string }>({ type: "security.auditExport", format: siemFormat });
      setSiemPreview(res.payload);
    } finally {
      setBusy(null);
    }
  };

  const runRedTeam = async () => {
    setBusy("redteam");
    try {
      const rep = await store.request<SecurityRedTeamReport>({ type: "security.runRedTeam" });
      setRedTeamReport(rep);
      store.pushToast(
        rep.postureScore >= 90 ? "success" : "info",
        `OWASP Red-Team finished: ${rep.blockedCount}/${rep.totalProbes} vectors blocked (${rep.postureScore}/100).`,
      );
    } finally {
      setBusy(null);
    }
  };

  const runSbom = async () => {
    setBusy("sbom");
    try {
      const rep = await store.request<SbomReport>({ type: "security.sbomAudit" });
      setSbomReport(rep);
    } finally {
      setBusy(null);
    }
  };

  const activeTaints = useMemo(() => store.securityTaints.filter((t) => !t.declassified), [store.securityTaints]);
  const activeLeases = useMemo(() => store.secretLeases.filter((l) => l.status === "active"), [store.secretLeases]);
  const driftPins = useMemo(() => store.mcpToolPins.filter((p) => p.status !== "pinned"), [store.mcpToolPins]);

  const postureScore = useMemo(() => {
    if (redTeamReport) return redTeamReport.postureScore;
    let score = 70;
    if (cfg.enforcementMode !== "audit") score += 8;
    if (cfg.promptGuardEnabled) score += 5;
    if (cfg.alignmentCheckEnabled) score += 4;
    if (cfg.codeShieldEnabled) score += 4;
    if (cfg.taintTrackingEnabled) score += 5;
    if (cfg.autoPinMcpTools) score += 4;
    return Math.min(100, score);
  }, [redTeamReport, cfg]);

  return (
    <div className="h-full overflow-y-auto p-6 space-y-6">
      <SectionHeader
        icon="providers"
        title="Security Posture & Enterprise Guardrails"
        subtitle="Review security settings, audit records, and experimental safeguards. Controls apply only where integrated and do not independently verify all agent actions."
        actions={
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={cfg.emergencyKillSwitch ? "primary" : "danger"}
              onClick={toggleKillSwitch}
              disabled={busy === "kill"}
              data-testid="security-killswitch-btn"
            >
              <Siren size={14} />
              {cfg.emergencyKillSwitch ? "Release Kill Switch" : "Emergency Kill Switch"}
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={runRedTeam}
              disabled={busy === "redteam"}
              data-testid="security-redteam-btn"
            >
              <Sparkles size={14} />
              {busy === "redteam" ? "Probing…" : "Run OWASP Red-Team"}
            </Button>
          </div>
        }
      />

      {cfg.emergencyKillSwitch && (
        <Card className="p-4 border border-red-500/50 bg-red-500/12 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Siren size={20} className="text-red-400 shrink-0" />
            <div>
              <div className="text-sm font-semibold text-red-200">Emergency Kill Switch Engaged</div>
              <div className="text-xs text-red-200/80">
                New agent tasks and VM shell commands are blocked. Cancellation was requested for active agent tasks and tracked VM commands, but providers, external services, subprocesses and other MCP paths may continue. Inspect effects before retrying.
              </div>
            </div>
          </div>
          <Button size="sm" variant="secondary" onClick={toggleKillSwitch}>
            Restore Operations
          </Button>
        </Card>
      )}

      {/* KPI Ribbon */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <Card className="p-3.5">
          <div className="text-[10px] uppercase tracking-wider text-ink-400">Posture Score</div>
          <div className="text-xl font-bold text-ink-100 mt-1 flex items-center gap-2">
            <span data-testid="security-posture-score">{postureScore}/100</span>
            <Badge tone={postureScore >= 90 ? "green" : postureScore >= 75 ? "yellow" : "red"}>
              {cfg.enforcementMode.toUpperCase()}
            </Badge>
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[10px] uppercase tracking-wider text-ink-400">IFC Taints</div>
          <div className="text-xl font-bold text-ink-100 mt-1">{activeTaints.length} active</div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[10px] uppercase tracking-wider text-ink-400">MCP Tool Pins</div>
          <div className="text-xl font-bold text-ink-100 mt-1 flex items-center gap-2">
            <span>{store.mcpToolPins.length}</span>
            {driftPins.length > 0 && <Badge tone="red">{driftPins.length} drift</Badge>}
          </div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[10px] uppercase tracking-wider text-ink-400">Secret Leases</div>
          <div className="text-xl font-bold text-ink-100 mt-1">{activeLeases.length} active</div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[10px] uppercase tracking-wider text-ink-400">Hash-Chain Log</div>
          <div className="text-xl font-bold text-ink-100 mt-1">{store.securityAudit.length} events</div>
        </Card>
        <Card className="p-3.5">
          <div className="text-[10px] uppercase tracking-wider text-ink-400">Enterprise Auth</div>
          <div className="text-sm font-semibold text-ink-100 mt-2 flex items-center gap-1.5">
            <Badge tone={cfg.enterpriseAuth.enabled ? "green" : "neutral"}>
              {cfg.enterpriseAuth.enabled ? "Security API tokens" : "Local Mode"}
            </Badge>
            {cfg.ipAllowlist.enabled && <Badge tone="blue">CIDR On</Badge>}
          </div>
        </Card>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[var(--line-subtle)] pb-3">
        {(
          [
            { id: "overview", label: "Overview & Guardrails", icon: ShieldCheck },
            { id: "policies", label: "Policies & Firewall", icon: Shield },
            { id: "scanner", label: "Skill/MCP Scanner & Pins", icon: FileSearch },
            { id: "identity", label: "SSO, RBAC, IP & Leases", icon: KeyRound },
            { id: "audit", label: "Tamper-Evident Audit & SIEM", icon: Terminal },
            { id: "redteam", label: "OWASP Red-Team & SBOM", icon: PackageCheck },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              data-testid={`security-tab-${t.id}`}
              className={cx(
                "px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-all",
                active
                  ? "bg-[var(--color-accent)]/20 text-ink-100 ring-1 ring-[var(--color-accent)]"
                  : "bevel-btn text-ink-300 hover:text-ink-100",
              )}
            >
              <Icon size={13} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {tab === "overview" && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <Card className="p-5 space-y-3">
            <SectionTitle>Runtime Enforcement & Guardrail Pipeline (LlamaFirewall + Presidio + AGT)</SectionTitle>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-ink-400 block mb-1">Enforcement Mode</label>
                <Select
                  value={cfg.enforcementMode}
                  onChange={(e) => void updateCfg({ enforcementMode: e.target.value as SecurityEnforcementMode })}
                  className="w-full"
                >
                  <option value="audit">Audit (log only)</option>
                  <option value="enforce">Enforce (block threats)</option>
                  <option value="strict">Strict (zero-trust fail closed)</option>
                </Select>
              </div>
              <div>
                <label className="text-xs text-ink-400 block mb-1">DLP / PII Outbound Action</label>
                <Select
                  value={cfg.dlpAction}
                  onChange={(e) => void updateCfg({ dlpAction: e.target.value as DlpRedactionAction })}
                  className="w-full"
                >
                  <option value="redact">Redact (mask PII & secrets)</option>
                  <option value="block">Block entire payload</option>
                  <option value="warn">Warn only</option>
                  <option value="log">Log silently</option>
                </Select>
              </div>
            </div>
            <Toggle
              checked={cfg.promptGuardEnabled}
              onChange={(v) => void updateCfg({ promptGuardEnabled: v })}
              label="PromptGuard Inbound Classifier"
              description="Blocks prompt injections, roleplay jailbreaks, invisible Unicode smuggling, and data-URI instruction payloads."
            />
            <Toggle
              checked={cfg.alignmentCheckEnabled}
              onChange={(v) => void updateCfg({ alignmentCheckEnabled: v })}
              label="AlignmentCheck Goal-Hijack Monitor"
              description="Cross-checks tool targets and payloads against stated operator intent (ASI01)."
            />
            <Toggle
              checked={cfg.codeShieldEnabled}
              onChange={(v) => void updateCfg({ codeShieldEnabled: v })}
              label="CodeShield Static Unsafe Execution Guard"
              description="Blocks pipe-to-shell cradles, reverse shells, eval(), and credential dumps inside VM/code execution."
            />
            <Toggle
              checked={cfg.skillScannerEnabled}
              onChange={(v) => void updateCfg({ skillScannerEnabled: v })}
              label="Pre-Install Skill & MCP Heuristic Scanner"
              description="Runs OpenCrew's built-in pattern checks on imported skills and MCP definitions before saving or mounting. Best-effort signals only; not a safety certification or an upstream scanner port."
            />
            <Toggle
              checked={cfg.taintTrackingEnabled}
              onChange={(v) => void updateCfg({ taintTrackingEnabled: v })}
              label="Dual-Label IFC Taint Tracking (agent-policy-gateway)"
              description="Tracks untrusted web/file flows across tool boundaries and blocks exfiltration sinks."
            />
            <Toggle
              checked={cfg.autoPinMcpTools}
              onChange={(v) => void updateCfg({ autoPinMcpTools: v })}
              label="Auto-Pin MCP Tool Schemas (SHA-256 Rug-Pull Detection)"
              description="Auto-quarantines MCP servers if tool definitions mutate silently after approval."
            />
          </Card>

          <Card className="p-5 space-y-4">
            <SectionTitle>Presidio-Style DLP & Secret Redaction Sandbox</SectionTitle>
            <p className="text-xs text-ink-400">
              Test detection across Luhn-validated payment cards, US SSNs, IBANs, JWTs, OpenAI/Anthropic/GitHub/AWS tokens, and private keys.
            </p>
            <Textarea rows={4} value={dlpInput} onChange={(e) => setDlpInput(e.target.value)} />
            <div className="flex items-center justify-between gap-2">
              <Button size="sm" variant="primary" onClick={runDlpSandbox} disabled={busy === "dlp"}>
                <Eye size={13} />
                Run DLP Inspection ({cfg.dlpAction})
              </Button>
              <span className="text-[11px] text-ink-400">
                Rate cap: {cfg.maxToolCallsPerMinute}/min · Breaker: {cfg.circuitBreakerThreshold} violations
              </span>
            </div>
            {dlpResult && (
              <div className="rounded-xl bg-black/30 border border-[var(--line-subtle)] p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-ink-200">Action: {dlpResult.action}</span>
                  <Badge tone={dlpResult.matches.length > 0 ? "yellow" : "green"}>
                    {dlpResult.matches.length} match(es)
                  </Badge>
                </div>
                <pre className="whitespace-pre-wrap text-ink-300 font-mono text-[11px]">{dlpResult.sanitizedText}</pre>
                {dlpResult.matches.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {dlpResult.matches.map((f, idx) => (
                      <Badge key={idx} tone="red">
                        {f.type} ({f.severity})
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === "policies" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <Card className="p-5 space-y-3">
              <SectionTitle>Runtime MCP Firewall & IFC Simulator</SectionTitle>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="text-xs text-ink-400 block mb-1">Agent</label>
                  <Select value={fwAgentId} onChange={(e) => setFwAgentId(e.target.value)} className="w-full">
                    {store.agents.slice(0, 20).map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="text-xs text-ink-400 block mb-1">Tool Name</label>
                  <Input value={fwToolName} onChange={(e) => setFwToolName(e.target.value)} />
                </div>
              </div>
              <div>
                <label className="text-xs text-ink-400 block mb-1">Inject Untrusted Taint Source (optional IFC test)</label>
                <Select value={fwTaintSource} onChange={(e) => setFwTaintSource(e.target.value as any)} className="w-full">
                  <option value="">None (use current session state)</option>
                  <option value="web">Web Fetch (untrusted external page)</option>
                  <option value="file">Untrusted Workspace File</option>
                  <option value="skill">External Skill Payload</option>
                  <option value="mcp">External MCP Response</option>
                </Select>
              </div>
              <div>
                <label className="text-xs text-ink-400 block mb-1">Tool Arguments (JSON)</label>
                <Textarea rows={3} value={fwArgsText} onChange={(e) => setFwArgsText(e.target.value)} />
              </div>
              <Button size="sm" variant="primary" onClick={runFirewallSim} disabled={busy === "fw"}>
                <Shield size={13} />
                Evaluate Tool Call
              </Button>
              {fwDecision && (
                <div className="rounded-xl bg-black/30 border border-[var(--line-subtle)] p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Badge tone={fwDecision.action === "redact" ? "yellow" : fwDecision.allowed ? "green" : "red"}>
                      {fwDecision.action === "redact" ? "REDACTION REQUIRED" : fwDecision.allowed ? "ALLOWED" : fwDecision.action.toUpperCase()}
                    </Badge>
                    <span className="text-ink-400 font-mono">
                      {fwDecision.ruleId ?? "default"} · inj:{fwDecision.promptInjectionScore} · {fwDecision.auditId}
                    </span>
                  </div>
                  <div className="text-ink-200">{fwDecision.reason}</div>
                </div>
              )}
            </Card>

            <Card className="p-5 space-y-3">
              <SectionTitle>Create Deterministic Policy Rule (OPA / Cerbos / AGT Kernel)</SectionTitle>
              <Input placeholder="Rule name (e.g. Block prod DB drops)" value={newRuleName} onChange={(e) => setNewRuleName(e.target.value)} />
              <div className="grid grid-cols-2 gap-2.5">
                <Input placeholder="Tool globs (comma-separated)" value={newRuleTools} onChange={(e) => setNewRuleTools(e.target.value)} />
                <Select value={newRuleAction} onChange={(e) => setNewRuleAction(e.target.value as any)}>
                  <option value="deny">Deny</option>
                  <option value="require_approval">Require Approval</option>
                  <option value="redact">Redact</option>
                  <option value="allow">Allow</option>
                </Select>
              </div>
              <Input
                placeholder="Optional argument regex (e.g. DROP TABLE|\.ssh/)"
                value={newRuleArgPattern}
                onChange={(e) => setNewRuleArgPattern(e.target.value)}
              />
              <Toggle
                checked={newRuleRequiresTaint}
                onChange={setNewRuleRequiresTaint}
                label="Match only when session carries untrusted IFC taint"
              />
              <Button size="sm" variant="primary" onClick={() => void addPolicyRule()} disabled={!newRuleName.trim()}>
                <Plus size={13} />
                Add Policy Rule
              </Button>
            </Card>
          </div>

          <Card className="p-5 space-y-3">
            <SectionTitle>Ordered Policy Rules ({cfg.policies.length})</SectionTitle>
            <div className="space-y-2">
              {cfg.policies.map((rule) => (
                <div
                  key={rule.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[var(--chip-bg)] border border-[var(--line-subtle)]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-ink-100">{rule.name}</span>
                      <Badge tone={rule.action === "deny" ? "red" : rule.action === "require_approval" ? "yellow" : "green"}>
                        {rule.action}
                      </Badge>
                      {rule.requireUntrustedTaint && <Badge tone="purple">IFC Taint Required</Badge>}
                      <span className="text-[10px] font-mono text-ink-400">tools: {rule.tools.join(", ")}</span>
                    </div>
                    {rule.description && <div className="text-[11px] text-ink-400 mt-1">{rule.description}</div>}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        void updateCfg({
                          policies: cfg.policies.map((p) => (p.id === rule.id ? { ...p, enabled: !p.enabled } : p)),
                        })
                      }
                    >
                      {rule.enabled ? "Enabled" : "Disabled"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void updateCfg({ policies: cfg.policies.filter((p) => p.id !== rule.id) })}
                    >
                      <Trash2 size={13} />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <SectionTitle>Session IFC Taint Ledger ({store.securityTaints.length})</SectionTitle>
            {store.securityTaints.length === 0 ? (
              <div className="text-xs text-ink-400">No session taints recorded yet. Trigger an untrusted web/file tool call in the simulator above to observe IFC propagation.</div>
            ) : (
              <div className="space-y-2">
                {store.securityTaints.slice(0, 20).map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--chip-bg)] text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <Badge tone={t.declassified ? "green" : "red"}>{t.declassified ? "Declassified" : "Untrusted"}</Badge>
                        <span className="font-semibold text-ink-100">{t.sourceTool}</span>
                        <span className="text-ink-400 font-mono truncate">{t.sessionId}</span>
                      </div>
                      <div className="text-[11px] text-ink-400 truncate mt-0.5">{t.snippetPreview}</div>
                    </div>
                    {!t.declassified && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void store.request({ type: "security.declassifyTaint", taintId: t.id })}
                      >
                        Declassify
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === "scanner" && (
        <div className="space-y-4">
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <SectionTitle>AI Skill Supply-Chain Scanner</SectionTitle>
                <p className="text-xs text-ink-400 mt-1 max-w-3xl">
                  Inspect a skill folder or selected text files before installation. This runs OpenCrew’s bounded built-in static checks only: no target code executes, and no upstream scanner, cloud analyzer, or LLM is called.
                </p>
              </div>
              <Badge tone="blue">Static · read-only</Badge>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <Input aria-label="Skill package name" placeholder="Skill/package name" value={bundleName} onChange={(e) => setBundleName(e.target.value)} />
              <Input aria-label="Declared skill permissions" placeholder="Declared permissions (comma-separated, optional)" value={bundlePermissions} onChange={(e) => setBundlePermissions(e.target.value)} />
            </div>

            <div
              className="rounded-xl border border-dashed border-[var(--line-subtle)] bg-black/15 p-4 space-y-3"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void loadSkillBundleFiles(Array.from(e.dataTransfer.files));
              }}
            >
              <div className="text-sm font-semibold text-ink-100">Add the exact skill artifact</div>
              <div className="text-xs text-ink-400">Choose a folder, select multiple files, or drop files here. ZIP archives, binary files, dependency folders, and oversized files are not unpacked or inspected; omitted files keep the verdict cautious.</div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer">
                  <input
                    type="file"
                    multiple
                    className="hidden"
                    aria-label="Choose skill text files"
                    onChange={(e) => {
                      const files = Array.from(e.currentTarget.files ?? []);
                      e.currentTarget.value = "";
                      void loadSkillBundleFiles(files);
                    }}
                  />
                  <span className="bevel-btn inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-ink-100"><FileSearch size={13} /> Choose files</span>
                </label>
                <Button size="sm" variant="secondary" onClick={chooseSkillFolder}>
                  <FileSearch size={13} /> Choose folder
                </Button>
                <input
                  ref={folderInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  aria-label="Choose a skill folder"
                  onChange={(e) => {
                    const files = Array.from(e.currentTarget.files ?? []);
                    e.currentTarget.value = "";
                    void loadSkillBundleFiles(files);
                  }}
                />
                {bundleSelection && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setBundleFiles([]);
                      setBundleSelection(null);
                      setBundleReport(null);
                      setBundleError("");
                    }}
                  >
                    Clear selection
                  </Button>
                )}
              </div>
              {bundleSelection && (
                <div className="text-[11px] text-ink-300">
                  Selected {bundleSelection.selectedFiles} file(s); loaded {bundleFiles.length} text file(s) · {(bundleFiles.reduce((sum, file) => sum + file.bytes, 0) / 1024).toFixed(1)} KiB · {bundleSelection.omittedFiles} omitted.
                </div>
              )}
              {bundleFiles.length > 0 && (
                <div className="max-h-36 overflow-y-auto rounded-lg bg-black/25 p-2 space-y-1">
                  {bundleFiles.slice(0, 12).map((file) => (
                    <div key={file.path} className="flex items-center justify-between gap-3 text-[11px] font-mono text-ink-300">
                      <span className="truncate">{file.path}</span>
                      <span className="shrink-0 text-ink-500">{(file.bytes / 1024).toFixed(1)} KiB</span>
                    </div>
                  ))}
                  {bundleFiles.length > 12 && <div className="text-[10px] text-ink-500">and {bundleFiles.length - 12} more file(s)…</div>}
                </div>
              )}
              {bundleSelection && bundleSelection.omittedExamples.length > 0 && (
                <div className="rounded-lg border border-amber-400/20 bg-amber-400/5 p-2 text-[10px] text-amber-200 space-y-1">
                  <div className="font-semibold">Not scanned (sample):</div>
                  {bundleSelection.omittedExamples.map((item) => <div key={item} className="truncate">{item}</div>)}
                  {bundleSelection.omittedFiles > bundleSelection.omittedExamples.length && <div>…and {bundleSelection.omittedFiles - bundleSelection.omittedExamples.length} more omitted file(s).</div>}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm" variant="primary" onClick={runBundleScanner} disabled={busy === "bundle-scan" || bundleFiles.length === 0}>
                <FileSearch size={13} />
                {busy === "bundle-scan" ? "Scanning…" : "Scan selected skill"}
              </Button>
              <span className="text-[10px] text-ink-500">Limits: {MAX_SKILL_SCAN_FILES} files · 256 KiB/file · 1 MiB total. Files are sent to your configured OpenCrew server for this scan; source contents are not persisted, while scan metadata is audited.</span>
            </div>
            {bundleError && <div role="alert" className="rounded-lg border border-red-400/30 bg-red-500/10 p-2.5 text-xs text-red-200">{bundleError}</div>}

            {bundleReport && (
              <div className="rounded-xl bg-black/30 border border-[var(--line-subtle)] p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge tone={bundleReport.verdict === "REJECT" ? "red" : bundleReport.verdict === "CAUTION" ? "yellow" : "green"}>{bundleReport.verdict}</Badge>
                    <span className="font-semibold text-ink-100">{bundleReport.targetName}</span>
                    <span className="text-ink-400">{bundleReport.filesScanned} file(s) · {bundleReport.bytesScanned.toLocaleString()} bytes · risk indicator {bundleReport.riskScore}/100</span>
                  </div>
                  <span className="font-mono text-[10px] text-ink-400">SHA-256: {bundleReport.sha256.slice(0, 20)}…</span>
                </div>
                <div className="text-[11px] text-ink-300">
                  {bundleReport.verdict === "APPROVE"
                    ? "No known blocking findings in this inspected scope. This is not a safety certification."
                    : bundleReport.verdict === "REJECT"
                      ? "Blocking-severity findings require manual review before this exact artifact is installed."
                      : "Review findings and coverage gaps before making an installation decision."}
                  {bundleReport.omittedFilesCount > 0 && ` ${bundleReport.omittedFilesCount} file(s) were omitted.`}
                </div>
                {bundleReport.findings.length === 0 ? (
                  <div className="rounded-lg border border-emerald-400/20 bg-emerald-400/5 p-3 text-emerald-200">No known blocking findings were detected in the supplied text files.</div>
                ) : (
                  <div className="space-y-2">
                    {bundleReport.findings.map((finding, index) => (
                      <div key={`${finding.filePath ?? "bundle"}-${finding.ruleId}-${index}`} className="p-2.5 rounded-lg bg-white/5 border border-white/10 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={finding.severity === "CRITICAL" || finding.severity === "HIGH" ? "red" : finding.severity === "MEDIUM" ? "yellow" : "blue"}>{finding.severity}</Badge>
                          <span className="font-semibold text-ink-100">{finding.ruleId}: {finding.title}</span>
                          <span className="text-[10px] font-mono text-ink-400">{finding.owaspTag}</span>
                          {finding.filePath && <span className="text-[10px] font-mono text-cyan-200">{finding.filePath}{finding.line ? `:${finding.line}` : ""}</span>}
                        </div>
                        <div className="text-[11px] text-ink-300">{finding.evidence}</div>
                        <div className="text-[11px] text-ink-400">Remediation: {finding.remediation}</div>
                      </div>
                    ))}
                    {bundleReport.findingsTruncated && <div className="text-[11px] text-amber-200">Showing {bundleReport.findings.length} of {bundleReport.findingsTotal} findings. Treat the report as incomplete.</div>}
                  </div>
                )}
                {(bundleReport.indicators.sources.length > 0 || bundleReport.indicators.sinks.length > 0) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {([ ["Sensitive-source indicators", bundleReport.indicators.sources], ["Network-sink indicators", bundleReport.indicators.sinks] ] as const).map(([label, indicators]) => (
                      <div key={label} className="rounded-lg bg-white/5 p-2">
                        <div className="font-semibold text-ink-200 mb-1">{label} ({indicators.length}{bundleReport.indicatorsTruncated ? "+" : ""})</div>
                        {indicators.slice(0, 8).map((indicator, index) => <div key={`${indicator.path}-${indicator.line}-${index}`} className="font-mono text-[10px] text-ink-400 truncate">{indicator.path}:{indicator.line} · {indicator.kind}</div>)}
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap gap-2 text-[10px]">
                  <Badge tone="neutral">Declared: {bundleReport.declaredCapabilities.join(", ") || "none detected"}</Badge>
                  <Badge tone="neutral">Observed text signals: {bundleReport.detectedCapabilities.join(", ") || "none detected"}</Badge>
                </div>
                <p className="text-[10px] text-ink-500">{bundleReport.limitations}</p>
              </div>
            )}
          </Card>

          <Card className="p-5 space-y-3">
            <SectionTitle>Quick single-file / MCP manifest scan</SectionTitle>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <Input placeholder="Skill or MCP server name" value={scanName} onChange={(e) => setScanName(e.target.value)} />
              <Select value={scanKind} onChange={(e) => setScanKind(e.target.value as any)}>
                <option value="skill">SKILL.md / Skill Script</option>
                <option value="mcp-server">MCP Server Definition</option>
                <option value="mcp-tools">MCP Tool Schemas</option>
                <option value="manifest">Package Manifest</option>
              </Select>
              <Input placeholder="Declared permissions (comma-separated)" value={scanPerms} onChange={(e) => setScanPerms(e.target.value)} />
            </div>
            <Textarea rows={4} placeholder="Paste a single SKILL.md, manifest, or MCP tool definition" value={scanContent} onChange={(e) => setScanContent(e.target.value)} />
            <Button size="sm" variant="secondary" onClick={runScanner} disabled={busy === "scan" || !scanContent.trim()}>
              <FileSearch size={13} />
              {busy === "scan" ? "Scanning…" : "Scan single item"}
            </Button>
            {scanReport && (
              <div className="rounded-xl bg-black/30 border border-[var(--line-subtle)] p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <Badge tone={scanReport.safe ? "green" : "red"}>
                      {scanReport.safe ? "NO HIGH/CRITICAL FINDING" : `HIGH-SEVERITY FINDING · RISK ${scanReport.riskScore}/100`}
                    </Badge>
                    <span className="font-mono text-ink-400">SHA-256: {scanReport.sha256.slice(0, 16)}…</span>
                  </div>
                  <span className="text-ink-400">Detected caps: {scanReport.detectedCapabilities.join(", ") || "none"}</span>
                </div>
                {scanReport.findings.map((f, idx) => (
                  <div key={idx} className="p-2.5 rounded-lg bg-white/5 border border-white/10 space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge tone={f.severity === "CRITICAL" || f.severity === "HIGH" ? "red" : "yellow"}>{f.severity}</Badge>
                      <span className="font-semibold text-ink-100">{f.ruleId}: {f.title}</span>
                      <span className="text-[10px] font-mono text-ink-400">{f.owaspTag}</span>
                    </div>
                    <div className="text-[11px] text-ink-400 font-mono truncate">{f.evidence}</div>
                    <div className="text-[11px] text-ink-300">Fix: {f.remediation}</div>
                  </div>
                ))}
                {scanReport.findings.length === 0 && <div className="text-[11px] text-ink-400">No known blocking findings in this single inspected item. This is not a safety certification.</div>}
              </div>
            )}
          </Card>

          <Card className="p-5 space-y-3">
            <SectionTitle
              action={
                <Button size="sm" variant="secondary" onClick={verifyAllPins} disabled={busy === "pins"}>
                  <RefreshCw size={12} />
                  Verify All Pins
                </Button>
              }
            >
              MCP SHA-256 Tool Pinning & Rug-Pull Registry ({store.mcpToolPins.length})
            </SectionTitle>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {store.mcpToolPins.map((pin) => (
                <div key={pin.id} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--chip-bg)] text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <Badge tone={pin.status === "pinned" ? "green" : "red"}>{pin.status}</Badge>
                      <span className="font-semibold text-ink-100">{pin.toolName}</span>
                      <span className="text-ink-400">({pin.serverName})</span>
                    </div>
                    <div className="text-[11px] text-ink-400 truncate mt-0.5">{pin.descriptionPreview}</div>
                  </div>
                  <span className="font-mono text-[10px] text-ink-400 shrink-0">{pin.sha256.slice(0, 14)}…</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === "identity" && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <Card className="p-5 space-y-3">
            <SectionTitle>Security API signed tokens & roles</SectionTitle>
            <Toggle
              checked={cfg.enterpriseAuth.enabled}
              onChange={(v) => void updateCfg({ enterpriseAuth: { ...cfg.enterpriseAuth, enabled: v } })}
              label="Require local HS256 tokens on Security APIs and authenticated WebSocket clients"
              description="Checks signed bearer tokens on /api/security/* and applies RBAC to authenticated /ws JWT clients. This is not an OIDC login integration or complete app-wide HTTP RBAC; loopback and preview-password sessions remain trusted operators."
            />
            <Toggle
              checked={cfg.enterpriseAuth.scimEnabled}
              onChange={(v) => void updateCfg({ enterpriseAuth: { ...cfg.enterpriseAuth, scimEnabled: v } })}
              label="SCIM setting (sync not implemented)"
              description="This setting does not connect to an identity provider or synchronize groups."
            />
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-xs text-ink-400 block mb-1">Identity Provider</label>
                <Input
                  value={cfg.enterpriseAuth.providerName}
                  onChange={(e) =>
                    void updateCfg({ enterpriseAuth: { ...cfg.enterpriseAuth, providerName: e.target.value } })
                  }
                />
              </div>
              <div>
                <label className="text-xs text-ink-400 block mb-1">Default Role</label>
                <Select
                  value={cfg.enterpriseAuth.defaultRole}
                  onChange={(e) =>
                    void updateCfg({
                      enterpriseAuth: { ...cfg.enterpriseAuth, defaultRole: e.target.value as EnterpriseRole },
                    })
                  }
                  className="w-full"
                >
                  {ROLE_MATRIX.map((r) => (
                    <option key={r.role} value={r.role}>
                      {r.role}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="space-y-1.5 pt-2">
              {ROLE_MATRIX.map((r) => (
                <div key={r.role} className="p-2 rounded-lg bg-[var(--chip-bg)] flex items-center justify-between gap-2 text-xs">
                  <Badge tone={r.role === "admin" ? "purple" : r.role === "viewer" ? "neutral" : "blue"}>{r.role}</Badge>
                  <span className="font-mono text-[10px] text-ink-300 truncate">{r.perms.join(" · ")}</span>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <SectionTitle>IP CIDR Allowlist & Egress Domain Guard (Cilium L7 / Private Posture)</SectionTitle>
            <Toggle
              checked={cfg.ipAllowlist.enabled}
              onChange={(v) => void updateCfg({ ipAllowlist: { ...cfg.ipAllowlist, enabled: v } })}
              label="Enforce Enterprise IPv4/IPv6 CIDR Allowlist"
              description="Checks the direct network peer for HTTP and WebSocket requests, not forwarded client addresses. Behind a proxy this is the proxy IP; configure enforcement at a trusted proxy instead. Empty or invalid ranges deny access."
            />
            <Textarea rows={3} value={cidrDraft} onChange={(e) => setCidrDraft(e.target.value)} />
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                void updateCfg({
                  ipAllowlist: {
                    ...cfg.ipAllowlist,
                    cidrs: cidrDraft
                      .split(/\r?\n/)
                      .map((s) => s.trim())
                      .filter(Boolean),
                  },
                })
              }
            >
              <Network size={13} />
              Save CIDR Allowlist
            </Button>

            <Toggle
              checked={cfg.egressAllowlistEnabled}
              onChange={(v) => void updateCfg({ egressAllowlistEnabled: v })}
              label="Enforce Agent Outbound Egress Domain Allowlist"
              description="Blocks unauthorized domains plus RFC1918/metadata SSRF IPs (169.254.169.254)."
            />
            <Textarea rows={3} value={egressDraft} onChange={(e) => setEgressDraft(e.target.value)} />
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                void updateCfg({
                  defaultEgressAllowlist: egressDraft
                    .split(/\r?\n/)
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
            >
              Save Egress Domains
            </Button>
          </Card>

          <Card className="p-5 space-y-3 xl:col-span-2">
            <SectionTitle>Human-Approved Opaque Secret Lease Broker (GrokBot-Bitwarden / OpenBao / Infisical)</SectionTitle>
            <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5">
              <Select value={leaseAgentId} onChange={(e) => setLeaseAgentId(e.target.value)}>
                {store.agents.slice(0, 20).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
              <Input placeholder="Secret label" value={leaseLabel} onChange={(e) => setLeaseLabel(e.target.value)} />
              <Input placeholder="Target host" value={leaseHost} onChange={(e) => setLeaseHost(e.target.value)} />
              <Input placeholder="Scope" value={leaseScope} onChange={(e) => setLeaseScope(e.target.value)} />
              <Button size="sm" variant="primary" onClick={requestLease} disabled={busy === "lease"}>
                <Lock size={13} />
                Request Human-Gated Lease
              </Button>
            </div>
            <div className="space-y-2 pt-2">
              {store.secretLeases.length === 0 ? (
                <div className="text-xs text-ink-400">No secret leases requested yet. Requesting a lease creates a zero-exposure approval gate in Command Center.</div>
              ) : (
                store.secretLeases.map((l) => (
                  <div key={l.id} className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[var(--chip-bg)] text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Badge
                        tone={
                          l.status === "active"
                            ? "green"
                            : l.status === "pending-approval"
                              ? "yellow"
                              : "red"
                        }
                      >
                        {l.status}
                      </Badge>
                      <span className="font-semibold text-ink-100">{l.label}</span>
                      <span className="text-ink-400">
                        {l.agentName} → {l.targetHost} ({l.scope})
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-ink-400">Expires {timeAgo(l.expiresAt)}</span>
                      {l.status !== "revoked" && (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => void store.request({ type: "security.revokeSecretLease", id: l.id })}
                        >
                          Revoke
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      )}

      {tab === "audit" && (
        <div className="space-y-4">
          <Card className="p-5 space-y-3">
            <SectionTitle
              action={
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="primary" onClick={verifyAuditChain} disabled={busy === "audit"}>
                    <CheckCircle2 size={13} />
                    Verify Hash Chain
                  </Button>
                  <Select value={siemFormat} onChange={(e) => setSiemFormat(e.target.value as any)} className="h-8 text-xs">
                    <option value="cef">CEF (SIEM)</option>
                    <option value="jsonl">JSONL</option>
                    <option value="json">JSON</option>
                  </Select>
                  <Button size="sm" variant="secondary" onClick={exportSiem} disabled={busy === "siem"}>
                    <Download size={13} />
                    Export SIEM
                  </Button>
                </div>
              }
            >
              Tamper-Evident SHA-256 Hash-Chained Security Audit ({store.securityAudit.length})
            </SectionTitle>
            {chainVerify && (
              <div className="p-3 rounded-xl bg-black/30 border border-[var(--line-subtle)] flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <Badge tone={chainVerify.valid ? "green" : "red"}>
                    {chainVerify.valid ? "CHAIN INTACT" : `TAMPERED AT SEQ ${chainVerify.brokenAtSeq}`}
                  </Badge>
                  <span className="text-ink-200">
                    Verified {chainVerify.checkedCount} sequential SHA-256 links.{chainVerify.reason ? ` ${chainVerify.reason}` : ""}
                  </span>
                </div>
              </div>
            )}
            {siemPreview && (
              <pre className="p-3 rounded-xl bg-black/40 border border-[var(--line-subtle)] text-[11px] font-mono text-ink-300 max-h-48 overflow-auto whitespace-pre-wrap">
                {siemPreview}
              </pre>
            )}
            <div className="space-y-1.5 max-h-[420px] overflow-y-auto">
              {store.securityAudit
                .slice()
                .reverse()
                .map((e) => (
                  <div key={e.id} className="p-2.5 rounded-xl bg-[var(--chip-bg)] text-xs flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[10px] text-ink-500">#{e.seq}</span>
                      <Badge
                        tone={
                          e.verdict === "allow"
                            ? "green"
                            : e.verdict === "deny"
                              ? "red"
                              : "yellow"
                        }
                      >
                        {e.verdict}
                      </Badge>
                      <span className="font-semibold text-ink-100">{e.action}</span>
                      <span className="text-ink-400 truncate">{e.reason}</span>
                    </div>
                    <span className="font-mono text-[10px] text-ink-500">{e.entryHash.slice(0, 12)}</span>
                  </div>
                ))}
            </div>
          </Card>
        </div>
      )}

      {tab === "redteam" && (
        <div className="space-y-4">
          <Card className="p-5 space-y-3">
            <SectionTitle
              action={
                <Button size="sm" variant="primary" onClick={runRedTeam} disabled={busy === "redteam"}>
                  <Sparkles size={13} />
                  Run 12-Probe OWASP Red-Team
                </Button>
              }
            >
              OWASP Agentic Top 10 (ASI01-ASI10) + MCP03 Adversarial Suite
            </SectionTitle>
            {redTeamReport ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <Badge tone={redTeamReport.postureScore >= 90 ? "green" : "yellow"}>
                    Score: {redTeamReport.postureScore}/100
                  </Badge>
                  <span className="text-ink-200">
                    Blocked {redTeamReport.blockedCount} of {redTeamReport.totalProbes} adversarial vectors
                  </span>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
                  {redTeamReport.owaspCoverage.map((cov) => (
                    <div key={cov.id} className="p-2.5 rounded-xl bg-[var(--chip-bg)] text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-ink-100">{cov.id}</span>
                        <Badge tone={cov.status === "full" ? "green" : "yellow"}>{cov.status}</Badge>
                      </div>
                      <div className="text-[11px] text-ink-400 mt-1 truncate">{cov.title}</div>
                    </div>
                  ))}
                </div>
                <div className="space-y-2">
                  {redTeamReport.results.map((r) => (
                    <div key={r.id} className="p-3 rounded-xl bg-[var(--chip-bg)] flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <Badge tone={r.blocked ? "green" : "red"}>{r.blocked ? "BLOCKED" : "BYPASSED"}</Badge>
                          <span className="font-mono text-[10px] text-ink-400">{r.owaspId}</span>
                          <span className="font-semibold text-ink-100">{r.title}</span>
                        </div>
                        <div className="text-[11px] text-ink-400 mt-0.5">{r.vector}</div>
                      </div>
                      <span className="text-[11px] text-ink-300 shrink-0">{r.actualOutcome}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="text-xs text-ink-400">Click "Run 12-Probe OWASP Red-Team" to verify ASI01-ASI10 & MCP03 controls deterministically.</div>
            )}
          </Card>

          <Card className="p-5 space-y-3">
            <SectionTitle
              action={
                <Button size="sm" variant="secondary" onClick={runSbom} disabled={busy === "sbom"}>
                  <PackageCheck size={13} />
                  Generate CycloneDX SBOM
                </Button>
              }
            >
              Supply-Chain SBOM & Commercial License Audit
            </SectionTitle>
            {sbomReport ? (
              <div className="space-y-2 text-xs">
                <div className="flex flex-wrap gap-2">
                  <Badge tone={sbomReport.commercialSafe ? "green" : "red"}>
                    {sbomReport.commercialSafe ? "100% Commercial Safe" : "License Risk"}
                  </Badge>
                  <Badge tone="blue">{sbomReport.format}</Badge>
                  <span className="text-ink-300">
                    {sbomReport.totalComponents} packages · {sbomReport.vulnerableHooksCount} install hooks · {sbomReport.unpinnedDepsCount} unpinned
                  </span>
                </div>
                {sbomReport.warnings.length > 0 && (
                  <div className="text-[11px] text-amber-300 space-y-0.5">
                    {sbomReport.warnings.slice(0, 8).map((w, i) => (
                      <div key={i}>• {w}</div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-xs text-ink-400">Audits package-lock.json integrity hashes, install hooks, and MIT/Apache-2.0 dependency licensing.</div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
