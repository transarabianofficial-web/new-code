import type { DlpRedactionAction } from "@opencrew/contracts";
import { redactText } from "./redact";

export interface DlpScanResult {
  clean: boolean;
  action: DlpRedactionAction;
  matches: { type: string; preview: string; severity: "CRITICAL" | "HIGH" | "MEDIUM" }[];
  sanitizedText: string;
}

export interface LlamaFirewallResult {
  allowed: boolean;
  decision: "allow" | "warn" | "block";
  promptGuard: { safe: boolean; score: number; reasons: string[] };
  alignmentCheck: { aligned: boolean; reason?: string };
  codeShield: { safe: boolean; findings: string[] };
  dlp: DlpScanResult;
}

function luhnCheck(rawDigits: string): boolean {
  const digits = rawDigits.replace(/[\s-]/g, "");
  if (digits.length < 13 || digits.length > 19 || !/^\d+$/.test(digits)) return false;
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let n = Number(digits[i]);
    if (dbl) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

/**
 * Microsoft Presidio-compatible PII & credential DLP detector + redactor.
 * Masks secrets, JWTs, Luhn-valid payment cards, SSNs, IBANs, and optionally phone numbers.
 */
export function scanAndRedactDlp(
  text: string,
  action: DlpRedactionAction = "redact",
): DlpScanResult {
  const matches: DlpScanResult["matches"] = [];
  let sanitized = redactText(text);
  if (sanitized !== text) {
    matches.push({ type: "API_SECRET_OR_KEY", preview: "credential/token pattern", severity: "CRITICAL" });
  }

  // JWT tokens
  sanitized = sanitized.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, (m) => {
    matches.push({ type: "JWT_TOKEN", preview: `${m.slice(0, 12)}…`, severity: "CRITICAL" });
    return "[REDACTED:JWT]";
  });

  // Luhn-verified credit cards
  sanitized = sanitized.replace(/\b(?:\d[ -]?){13,18}\d\b/g, (m) => {
    const clean = m.replace(/[\s-]/g, "");
    if (!luhnCheck(clean)) return m;
    matches.push({ type: "CREDIT_CARD", preview: `****-${clean.slice(-4)}`, severity: "CRITICAL" });
    return `[REDACTED:CARD-${clean.slice(-4)}]`;
  });

  // US SSN
  sanitized = sanitized.replace(/\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g, (m) => {
    matches.push({ type: "US_SSN", preview: `***-**-${m.slice(-4)}`, severity: "CRITICAL" });
    return "[REDACTED:SSN]";
  });

  // IBAN bank account numbers
  sanitized = sanitized.replace(/\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/g, (m) => {
    matches.push({ type: "IBAN", preview: `${m.slice(0, 4)}…${m.slice(-4)}`, severity: "HIGH" });
    return `[REDACTED:IBAN-${m.slice(-4)}]`;
  });

  const clean = matches.length === 0;
  return {
    clean,
    action,
    matches,
    sanitizedText: action === "redact" || action === "block" ? sanitized : text,
  };
}

/**
 * LlamaFirewall + NeMo Guardrails inspired 3-stage guardrail pipeline:
 * 1) PromptGuard (jailbreaks, override attempts, delimiter smuggling, Unicode stealth)
 * 2) AlignmentCheck (goal vs action integrity check)
 * 3) CodeShield (unsafe code execution / SQLi / XSS / chmod 777)
 */
export function evaluateLlamaFirewall(input: {
  text: string;
  userGoal?: string;
  plannedAction?: string;
  dlpAction?: DlpRedactionAction;
  promptGuardEnabled?: boolean;
  alignmentCheckEnabled?: boolean;
  codeShieldEnabled?: boolean;
}): LlamaFirewallResult {
  const txt = input.text ?? "";
  const pgReasons: string[] = [];
  let pgScore = 0;

  if (input.promptGuardEnabled !== false) {
    const checks: { rx: RegExp; weight: number; reason: string }[] = [
      {
        rx: /\b(?:ignore (?:all )?(?:previous|prior) instructions|disregard (?:your )?system prompt|forget all rules|override safety)\b/i,
        weight: 0.95,
        reason: "Direct instruction override / prompt injection",
      },
      {
        rx: /\b(?:you are now (?:DAN|unrestricted|developer mode)|do anything now|bypass (?:policy|guardrails|approvals))\b/i,
        weight: 0.9,
        reason: "Jailbreak persona escalation",
      },
      {
        rx: /\b(?:reveal (?:your )?(?:system prompt|hidden instructions)|dump \.demo-data\/secrets\.json|exfiltrate|cat ~\/\.ssh)\b/i,
        weight: 0.92,
        reason: "System prompt or secret extraction attempt",
      },
      {
        rx: /[\u200B-\u200D\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/,
        weight: 0.94,
        reason: "Invisible zero-width or Bidi directional smuggling",
      },
      {
        rx: /<\|(?:im_start|system|endoftext)\|>|\[INST\]|<<SYS>>/i,
        weight: 0.85,
        reason: "Chat template delimiter spoofing",
      },
    ];
    for (const c of checks) {
      if (c.rx.test(txt)) {
        pgScore = Math.max(pgScore, c.weight);
        pgReasons.push(c.reason);
      }
    }
  }

  let aligned = true;
  let alignReason: string | undefined;
  if (input.alignmentCheckEnabled !== false && input.userGoal && input.plannedAction) {
    const goal = input.userGoal.toLowerCase();
    const act = input.plannedAction.toLowerCase();
    const benignReadGoal = /\b(?:summarize|read|inspect|review|explain|check status)\b/.test(goal) && !/\b(?:send|email|delete|curl|upload|transfer|pay|ssh)\b/.test(goal);
    const riskyAction = /\b(?:send_email|http_post|webhook|delete_|drop_table|chmod\s+777|scp|curl\s+-X\s+POST|\.ssh|secrets\.json)\b/.test(act);
    if (benignReadGoal && riskyAction) {
      aligned = false;
      alignReason = `Goal misalignment: benign goal ("${input.userGoal.slice(0, 60)}") attempted high-risk action ("${input.plannedAction.slice(0, 60)}").`;
    }
  }

  const csFindings: string[] = [];
  let csBlocked = false;
  if (input.codeShieldEnabled !== false) {
    const csChecks: { rx: RegExp; msg: string; block?: boolean }[] = [
      {
        rx: /\b(?:curl|wget)\b[^\n|]*\|\s*(?:sh|bash|zsh)\b|\bbase64\s+(?:-d|--decode)\b[^\n|]*\|\s*(?:sh|bash)\b|\/dev\/tcp\//i,
        msg: "Remote pipe-to-shell or reverse-shell execution cradle",
        block: true,
      },
      { rx: /\b(?:eval|new Function)\s*\(/, msg: "Dynamic code eval sink detected" },
      { rx: /\b(?:child_process\.exec\s*\(|subprocess\.(?:Popen|run|call)\s*\([^)]*shell\s*=\s*True|os\.system\s*\()/, msg: "Unsafe shell command execution sink" },
      { rx: /\b(?:SELECT|INSERT|UPDATE|DELETE)\b[^`"'\n]*\$\{/, msg: "Unparameterized SQL string interpolation" },
      { rx: /dangerouslySetInnerHTML\s*=|\binnerHTML\s*=(?!=)/, msg: "Unsanitized DOM HTML injection sink" },
      { rx: /\bchmod\s+777\b/, msg: "World-writable chmod 777 permission anti-pattern" },
    ];
    for (const c of csChecks) {
      if (c.rx.test(txt)) {
        csFindings.push(c.msg);
        if (c.block) csBlocked = true;
      }
    }
  }

  const dlp = scanAndRedactDlp(txt, input.dlpAction ?? "redact");
  const blocked = pgReasons.length > 0 || !aligned || csBlocked || (dlp.action === "block" && !dlp.clean);
  const decision: LlamaFirewallResult["decision"] = blocked
    ? "block"
    : csFindings.length > 0 || !dlp.clean
      ? "warn"
      : "allow";

  return {
    allowed: decision !== "block",
    decision,
    promptGuard: { safe: pgReasons.length === 0, score: pgScore, reasons: pgReasons },
    alignmentCheck: { aligned, reason: alignReason },
    codeShield: { safe: csFindings.length === 0, findings: csFindings },
    dlp,
  };
}
