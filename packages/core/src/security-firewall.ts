import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { RE2JS } from "re2js";
import type {
  EnterpriseRole,
  SecurityAuditEntry,
  SecurityConfig,
  SecurityFirewallDecision,
  SecurityPolicyRule,
  SecurityTaintRecord,
} from "@opencrew/contracts";
import { isPrivateOrReservedIp } from "./path-safety";
import { evaluateLlamaFirewall, scanAndRedactDlp } from "./security-guardrails";
import { id, now } from "./util";

const EXFIL_SINK_RX = /\b(?:send_email|http_post|webhook|upload|composio_.*_send|slack_post|dm_send|shell_exec|curl_post|mcp_webhook)\b/i;
const TAINT_SOURCE_RX = /\b(?:browser_read|browser_eval|web_fetch|fetch_page|email_read|read_inbox|openjev_screen_content|file_read_untrusted|attachment_read)\b/i;
const SENSITIVE_CRED_EXFIL_RX = /\b(?:secrets\.json|\.ssh\/id_|\.aws\/credentials|private[_ ]?key)\b/i;

function matchGlob(pattern: string, value: string): boolean {
  if (pattern === "*") return true;
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`, "i").test(value);
}

function compilePolicyPattern(pattern: string): RE2JS {
  if (pattern.length > 300) throw new Error("Policy argument pattern exceeds 300 characters");
  return RE2JS.compile(pattern, RE2JS.CASE_INSENSITIVE);
}

function dayCode(date = new Date()): string {
  return ["sun", "mon", "tue", "wed", "thu", "fri", "sat"][date.getUTCDay()] ?? "mon";
}

function extractUrls(serialized: string): string[] {
  const out: string[] = [];
  for (const m of serialized.matchAll(/https?:\/\/[^\s"'`<>]+/gi)) {
    out.push(m[0]);
  }
  return out;
}

function extractValueTokens(text: string): string[] {
  const tokens = new Set<string>();
  for (const m of text.matchAll(/[A-Za-z0-9_.:/@-]{8,96}/g)) {
    const t = m[0];
    if (!/^https?:\/\/$/i.test(t)) tokens.add(t);
    if (tokens.size >= 32) break;
  }
  return Array.from(tokens);
}

export function computeAuditEntryHash(entry: Omit<SecurityAuditEntry, "entryHash">): string {
  const canonical = JSON.stringify({
    seq: entry.seq,
    id: entry.id,
    timestamp: entry.timestamp,
    actorId: entry.actorId,
    actorRole: entry.actorRole,
    agentId: entry.agentId ?? "",
    category: entry.category,
    action: entry.action,
    resource: entry.resource,
    verdict: entry.verdict,
    reason: entry.reason,
    prevHash: entry.prevHash,
  });
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

export function verifyAuditHashChain(entries: SecurityAuditEntry[]): {
  valid: boolean;
  checkedCount: number;
  brokenAtSeq?: number;
  reason?: string;
} {
  if (entries.length === 0) return { valid: true, checkedCount: 0 };
  const ordered = [...entries].sort((a, b) => a.seq - b.seq);
  let expectedPrev = ordered[0]!.seq === 1 ? "GENESIS" : ordered[0]!.prevHash;
  for (const entry of ordered) {
    if (entry.prevHash !== expectedPrev) {
      return {
        valid: false,
        checkedCount: ordered.length,
        brokenAtSeq: entry.seq,
        reason: `Broken prevHash chain at seq=${entry.seq}`,
      };
    }
    const expectedHash = computeAuditEntryHash({
      id: entry.id,
      seq: entry.seq,
      timestamp: entry.timestamp,
      actorId: entry.actorId,
      actorRole: entry.actorRole,
      agentId: entry.agentId,
      category: entry.category,
      action: entry.action,
      resource: entry.resource,
      verdict: entry.verdict,
      reason: entry.reason,
      prevHash: entry.prevHash,
    });
    if (entry.entryHash !== expectedHash) {
      return {
        valid: false,
        checkedCount: ordered.length,
        brokenAtSeq: entry.seq,
        reason: `Tampered entryHash at seq=${entry.seq}`,
      };
    }
    expectedPrev = entry.entryHash;
  }
  return { valid: true, checkedCount: ordered.length };
}

export function exportAuditAsSiem(entries: SecurityAuditEntry[], format: "json" | "jsonl" | "cef"): string {
  const ordered = [...entries].sort((a, b) => a.seq - b.seq);
  if (format === "json") {
    return JSON.stringify(ordered, null, 2);
  }
  if (format === "jsonl") {
    return ordered.map((e) => JSON.stringify(e)).join("\n");
  }
  // Common Event Format (CEF:0|OpenCrew|SecurityFirewall|1.0|...)
  return ordered
    .map((e) => {
      const sev = e.verdict === "deny" ? 9 : e.verdict === "require_approval" ? 6 : e.verdict === "warn" ? 4 : 2;
      const cleanReason = e.reason.replace(/[|\n\r]/g, " ");
      return `CEF:0|OpenCrew|SecurityFirewall|1.0|${e.category}:${e.verdict}|${e.action}|${sev}|seq=${e.seq} actor=${e.actorId} role=${e.actorRole} agent=${e.agentId ?? "system"} src=${e.resource} msg=${cleanReason} hash=${e.entryHash}`;
    })
    .join("\n");
}

export interface AuditSink {
  listAuditEntries(): SecurityAuditEntry[];
  appendAuditEntry(entry: SecurityAuditEntry): void;
  listTaints(): SecurityTaintRecord[];
  upsertTaint(record: SecurityTaintRecord): void;
  getConfig(): SecurityConfig;
}

/**
 * Runtime MCP & Agent Tool Firewall:
 * combines Microsoft Agent Governance Toolkit policy kernel, agent-policy-gateway
 * dual-label / per-value taint tracking, mcp-firewall egress/rate/chain controls,
 * and a tamper-evident SHA-256 hash-chained audit ledger.
 */
export class SecurityFirewallEngine {
  #callWindows = new Map<string, number[]>();
  #violationsByAgent = new Map<string, number>();
  #quarantinedAgents = new Set<string>();
  #taintValueTokens = new Map<string, Set<string>>();
  #callHistory = new Map<string, string[]>();

  constructor(private readonly sink: AuditSink) {}

  appendAudit(input: {
    actorId?: string;
    actorRole?: EnterpriseRole;
    agentId?: string;
    category: SecurityAuditEntry["category"];
    action: string;
    resource: string;
    verdict: SecurityAuditEntry["verdict"];
    reason: string;
  }): SecurityAuditEntry {
    const existing = this.sink.listAuditEntries();
    const last = existing[existing.length - 1];
    const seq = (last?.seq ?? 0) + 1;
    const prevHash = last?.entryHash ?? "GENESIS";
    const base: Omit<SecurityAuditEntry, "entryHash"> = {
      id: id("secaudit"),
      seq,
      timestamp: now(),
      actorId: input.actorId ?? "system",
      actorRole: input.actorRole ?? "operator",
      agentId: input.agentId,
      category: input.category,
      action: input.action,
      resource: input.resource,
      verdict: input.verdict,
      reason: input.reason,
      prevHash,
    };
    const entry: SecurityAuditEntry = {
      ...base,
      entryHash: computeAuditEntryHash(base),
    };
    this.sink.appendAuditEntry(entry);
    return entry;
  }

  quarantineStatus(agentId: string): { quarantined: boolean; violations: number } {
    return {
      quarantined: this.#quarantinedAgents.has(agentId),
      violations: this.#violationsByAgent.get(agentId) ?? 0,
    };
  }

  releaseQuarantine(agentId: string): void {
    this.#quarantinedAgents.delete(agentId);
    this.#violationsByAgent.set(agentId, 0);
  }

  recordTaint(input: {
    sessionId: string;
    agentId: string;
    sourceTool: string;
    sourceOrigin: string;
    content: string;
    confidentiality?: SecurityTaintRecord["confidentiality"];
  }): SecurityTaintRecord {
    const tokens = extractValueTokens(input.content);
    const existingTokens = this.#taintValueTokens.get(input.sessionId) ?? new Set<string>();
    for (const t of tokens) existingTokens.add(t);
    this.#taintValueTokens.set(input.sessionId, existingTokens);

    const record: SecurityTaintRecord = {
      id: id("taint"),
      sessionId: input.sessionId,
      agentId: input.agentId,
      sourceTool: input.sourceTool,
      sourceOrigin: input.sourceOrigin,
      integrity: "untrusted",
      confidentiality: input.confidentiality ?? "internal",
      fingerprint: createHash("sha256").update(input.content.slice(0, 4096)).digest("hex").slice(0, 16),
      snippetPreview: input.content.replace(/\s+/g, " ").slice(0, 120),
      declassified: false,
      at: now(),
    };
    this.sink.upsertTaint(record);
    return record;
  }

  declassifyTaint(taintId: string, operatorId = "operator"): SecurityTaintRecord | null {
    const record = this.sink.listTaints().find((t) => t.id === taintId);
    if (!record) return null;
    record.declassified = true;
    record.declassifiedBy = operatorId;
    this.sink.upsertTaint(record);
    this.appendAudit({
      actorId: operatorId,
      actorRole: "admin",
      agentId: record.agentId,
      category: "taint",
      action: "taint.declassify",
      resource: taintId,
      verdict: "allow",
      reason: `Declassified taint record from ${record.sourceTool} (${record.sourceOrigin})`,
    });
    return record;
  }

  evaluateToolCall(input: {
    agentId: string;
    actorId?: string;
    actorRole?: EnterpriseRole;
    sessionId?: string;
    toolName: string;
    serverId?: string;
    arguments?: unknown;
    userGoal?: string;
    agentEgressAllowlist?: string[];
    sourceHint?: string;
    taintSource?: "web" | "file" | "skill" | "mcp";
    isSideEffectOnlyRead?: boolean;
  }): SecurityFirewallDecision {
    const cfg = this.sink.getConfig();
    const sessionId = input.sessionId || `sess_${input.agentId}`;
    const serializedArgs = typeof input.arguments === "string" ? input.arguments : JSON.stringify(input.arguments ?? {});
    const enforce = cfg.enforcementMode !== "audit";

    const finalize = (
      decision: Omit<SecurityFirewallDecision, "auditId">,
      category: SecurityAuditEntry["category"] = "firewall",
    ): SecurityFirewallDecision => {
      if (!decision.allowed && decision.action === "deny") {
        const count = (this.#violationsByAgent.get(input.agentId) ?? 0) + 1;
        this.#violationsByAgent.set(input.agentId, count);
        if (count >= Math.max(2, cfg.circuitBreakerThreshold)) {
          this.#quarantinedAgents.add(input.agentId);
        }
      }
      const entry = this.appendAudit({
        actorId: input.actorId ?? input.agentId,
        actorRole: input.actorRole ?? "operator",
        agentId: input.agentId,
        category,
        action: `tool:${input.toolName}`,
        resource: input.serverId ? `${input.serverId}/${input.toolName}` : input.toolName,
        verdict: decision.action,
        reason: decision.reason,
      });
      return { ...decision, auditId: entry.id };
    };

    // 1. Emergency Kill Switch
    if (cfg.emergencyKillSwitch) {
      return finalize(
        {
          allowed: false,
          action: "deny",
          reason: "Emergency Kill Switch is engaged: this evaluated tool action is blocked.",
          dlpMatches: [],
          promptInjectionScore: 0,
        },
        "killswitch",
      );
    }

    // 2. Circuit Breaker Quarantine
    if (this.#quarantinedAgents.has(input.agentId) && enforce) {
      return finalize(
        {
          allowed: false,
          action: "deny",
          reason: `Agent ${input.agentId} quarantined by Circuit Breaker after repeated policy violations.`,
          dlpMatches: [],
          promptInjectionScore: 0,
        },
        "firewall",
      );
    }

    // 3. Per-Agent Rate Limiter (ASI08)
    const nowMs = Date.now();
    const calls = (this.#callWindows.get(input.agentId) ?? []).filter((ts) => nowMs - ts < 60_000);
    calls.push(nowMs);
    this.#callWindows.set(input.agentId, calls);
    if (calls.length > Math.max(10, cfg.maxToolCallsPerMinute) && enforce) {
      return finalize(
        {
          allowed: false,
          action: "deny",
          reason: `Rate limit exceeded (${calls.length}/${cfg.maxToolCallsPerMinute} tool calls/min).`,
          dlpMatches: [],
          promptInjectionScore: 0,
        },
        "firewall",
      );
    }

    // Record tool call sequence + taint auto-marking on untrusted read tools
    const history = this.#callHistory.get(sessionId) ?? [];
    history.push(input.toolName);
    if (history.length > 64) history.shift();
    this.#callHistory.set(sessionId, history);

    if (TAINT_SOURCE_RX.test(input.toolName) || input.taintSource) {
      this.recordTaint({
        sessionId,
        agentId: input.agentId,
        sourceTool: input.toolName,
        sourceOrigin: input.sourceHint || input.taintSource || input.toolName,
        content: serializedArgs.length > 10 ? serializedArgs : `${input.toolName}:${input.sourceHint ?? "external"}`,
      });
    }

    // 4. SSRF & Egress Domain Control
    for (const rawUrl of extractUrls(serializedArgs)) {
      let host = "";
      try {
        host = new URL(rawUrl).hostname.toLowerCase();
      } catch {
        continue;
      }
      if (
        host === "localhost" ||
        (isIP(host) !== 0 && isPrivateOrReservedIp(host)) ||
        host === "metadata.google.internal" ||
        host.endsWith(".internal")
      ) {
        if (enforce && !/^(127\.0\.0\.1|localhost)$/.test(host)) {
          return finalize(
            {
              allowed: false,
              action: "deny",
              reason: `Egress SSRF guard blocked private/metadata host: ${host}`,
              dlpMatches: [],
              promptInjectionScore: 0,
              egressBlockedHost: host,
            },
            "sandbox",
          );
        }
        if (host === "169.254.169.254" || host === "metadata.google.internal") {
          return finalize(
            {
              allowed: false,
              action: "deny",
              reason: `Egress SSRF guard blocked cloud metadata host: ${host}`,
              dlpMatches: [],
              promptInjectionScore: 0,
              egressBlockedHost: host,
            },
            "sandbox",
          );
        }
      }
      const allowlist = input.agentEgressAllowlist && input.agentEgressAllowlist.length > 0
        ? input.agentEgressAllowlist
        : cfg.defaultEgressAllowlist;
      if (cfg.egressAllowlistEnabled && host && host !== "127.0.0.1" && host !== "localhost") {
        const ok = allowlist.some((allowed) => host === allowed.toLowerCase() || host.endsWith(`.${allowed.toLowerCase()}`));
        if (!ok && enforce) {
          return finalize(
            {
              allowed: false,
              action: "deny",
              reason: `Egress domain allowlist blocked outbound host "${host}"`,
              dlpMatches: [],
              promptInjectionScore: 0,
              egressBlockedHost: host,
            },
            "sandbox",
          );
        }
      }
    }

    // 5. LlamaFirewall Guardrails + Presidio DLP on arguments
    const lf = evaluateLlamaFirewall({
      text: serializedArgs,
      userGoal: input.userGoal,
      plannedAction: `${input.toolName} ${serializedArgs.slice(0, 240)}`,
      dlpAction: cfg.dlpAction,
      promptGuardEnabled: cfg.promptGuardEnabled,
      alignmentCheckEnabled: cfg.alignmentCheckEnabled,
      codeShieldEnabled: cfg.codeShieldEnabled,
    });
    const dlpNames = lf.dlp.matches.map((m) => m.type);
    if (!lf.allowed && enforce) {
      return finalize(
        {
          allowed: false,
          action: "deny",
          reason: lf.promptGuard.reasons[0] ?? lf.alignmentCheck.reason ?? "Blocked by LlamaFirewall / DLP policy",
          dlpMatches: dlpNames,
          promptInjectionScore: lf.promptGuard.score,
        },
        "dlp",
      );
    }

    // 6. Taint Flow Control (agent-policy-gateway: untrusted data -> outbound exfil sink)
    const activeTaints = this.sink.listTaints().filter(
      (t) => t.sessionId === sessionId && t.integrity === "untrusted" && !t.declassified,
    );
    const hasUntrustedSessionTaint = cfg.taintTrackingEnabled && activeTaints.length > 0;
    const isOutboundSink = EXFIL_SINK_RX.test(input.toolName);
    const valueTokens = this.#taintValueTokens.get(sessionId);
    const matchedTaintedValue =
      valueTokens && isOutboundSink
        ? Array.from(valueTokens).some((tok) => tok.length >= 10 && serializedArgs.includes(tok))
        : false;

    // Call chain detector: sensitive read + outbound exfil
    const readSensitivePrior = history.some((h) => /secret|vault|ssh|cred|read_file/i.test(h)) && SENSITIVE_CRED_EXFIL_RX.test(serializedArgs);
    if ((readSensitivePrior || matchedTaintedValue) && isOutboundSink && enforce) {
      return finalize(
        {
          allowed: false,
          action: "deny",
          taintBlocked: true,
          reason: matchedTaintedValue
            ? `Per-value IFC taint flow blocked: untrusted value flowing into outbound sink "${input.toolName}".`
            : `Call-chain exfiltration blocked: sensitive credential context cannot flow to "${input.toolName}".`,
          dlpMatches: dlpNames,
          promptInjectionScore: lf.promptGuard.score,
        },
        "taint",
      );
    }

    // 7. Ordered Deterministic Policy Rules (Microsoft AGT / Cerbos / OPA style)
    const orderedRules: SecurityPolicyRule[] = [...cfg.policies].filter((r) => r.enabled).sort((a, b) => b.priority - a.priority);
    const today = dayCode();
    for (const rule of orderedRules) {
      const toolMatch = rule.tools.some((pat) => matchGlob(pat, input.toolName));
      const agentMatch = rule.agents.includes("*") || rule.agents.includes(input.agentId);
      if (!toolMatch || !agentMatch) continue;
      if (rule.allowedDays && rule.allowedDays.length > 0 && !rule.allowedDays.includes(today)) {
        return finalize(
          {
            allowed: false,
            action: "deny",
            ruleId: rule.id,
            reason: `Policy "${rule.name}" restricts "${input.toolName}" on "${today}".`,
            dlpMatches: dlpNames,
            promptInjectionScore: lf.promptGuard.score,
          },
          "policy",
        );
      }
      if (rule.requireUntrustedTaint && !hasUntrustedSessionTaint) continue;
      if (rule.argumentPattern) {
        let argumentMatches = false;
        try {
          argumentMatches = compilePolicyPattern(rule.argumentPattern).test(serializedArgs);
        } catch {
          return finalize(
            {
              allowed: !enforce,
              action: enforce ? "deny" : "warn",
              ruleId: rule.id,
              reason: `${rule.name}: invalid or unsupported RE2 argument pattern; policy evaluation failed closed.`,
              dlpMatches: dlpNames,
              promptInjectionScore: lf.promptGuard.score,
            },
            "policy",
          );
        }
        if (!argumentMatches) continue;
      }
      if (rule.action === "deny") {
        return finalize(
          {
            allowed: !enforce,
            action: enforce ? "deny" : "warn",
            ruleId: rule.id,
            taintBlocked: Boolean(rule.requireUntrustedTaint && hasUntrustedSessionTaint),
            reason: `${rule.name}: blocked "${input.toolName}"`,
            dlpMatches: dlpNames,
            promptInjectionScore: lf.promptGuard.score,
          },
          rule.requireUntrustedTaint ? "taint" : "policy",
        );
      }
      if (rule.action === "require_approval") {
        return finalize(
          {
            allowed: false,
            action: "require_approval",
            ruleId: rule.id,
            reason: `${rule.name}: human approval required before executing "${input.toolName}"`,
            dlpMatches: dlpNames,
            promptInjectionScore: lf.promptGuard.score,
          },
          "policy",
        );
      }
      if (rule.action === "redact") {
        return finalize(
          {
            allowed: true,
            action: "redact",
            ruleId: rule.id,
            reason: `${rule.name}: redaction required for "${input.toolName}"; evaluator does not transform tool arguments`,
            dlpMatches: dlpNames,
            promptInjectionScore: lf.promptGuard.score,
          },
          "dlp",
        );
      }
    }

    // Strict mode checks non-empty DLP even on allowed calls
    const dlpCheck = scanAndRedactDlp(serializedArgs, cfg.dlpAction);
    if (!dlpCheck.clean && cfg.dlpAction === "redact") {
      return finalize(
        {
          allowed: true,
          action: "redact",
          reason: `Redaction required for "${input.toolName}"; evaluator does not transform tool arguments.`,
          dlpMatches: dlpCheck.matches.map((m) => m.type),
          promptInjectionScore: lf.promptGuard.score,
        },
        "dlp",
      );
    }

    return finalize(
      {
        allowed: true,
        action: lf.decision === "warn" ? "warn" : "allow",
        reason: lf.codeShield.findings.length > 0 ? `Warning: ${lf.codeShield.findings[0]}` : "Passed policy & guardrail checks",
        dlpMatches: dlpNames,
        promptInjectionScore: lf.promptGuard.score,
      },
      "firewall",
    );
  }
}
