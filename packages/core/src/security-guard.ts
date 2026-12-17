import { execFile } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { mcpEnvironmentWithoutControlCredentials } from "./providers/mcp-config";

const execFileAsync = promisify(execFile);

export interface SecurityFinding {
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  category: string;
  target: string;
  line?: number;
  evidence: string;
  remediation: string;
  alertBanner: string;
}

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "coverage",
  ".next",
  ".nuxt",
  ".venv",
  "__pycache__",
  ".demo-data",
]);

const TEXT_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".py",
  ".go",
  ".rs",
  ".java",
  ".rb",
  ".php",
  ".sh",
  ".bash",
  ".zsh",
  ".yml",
  ".yaml",
  ".json",
  ".toml",
  ".ini",
  ".env",
  ".md",
  ".sql",
  ".tf",
  ".dockerfile",
]);

function isTextTarget(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  if (lower === "dockerfile" || lower.startsWith("dockerfile.") || lower.startsWith(".env")) return true;
  return TEXT_EXTENSIONS.has(path.extname(lower));
}

async function collectWorkspaceFiles(rootDir: string, maxFiles = 600): Promise<string[]> {
  const resolved = path.resolve(rootDir);
  const out: string[] = [];
  const queue = [resolved];
  while (queue.length > 0 && out.length < maxFiles) {
    const dir = queue.shift()!;
    let entries: fs.Dirent[] = [];
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (out.length >= maxFiles) break;
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) queue.push(path.join(dir, entry.name));
      } else if (entry.isFile() && isTextTarget(entry.name)) {
        out.push(path.join(dir, entry.name));
      }
    }
  }
  return out;
}

function commandExistsSync(bin: string): string | undefined {
  const pathEnv = process.env.PATH ?? "";
  const sep = process.platform === "win32" ? ";" : ":";
  for (const dir of pathEnv.split(sep).filter(Boolean)) {
    const candidate = path.join(dir, bin);
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i]![0] = i;
  for (let j = 0; j <= n; j += 1) dp[0]![j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i]![j] = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + cost);
    }
  }
  return dp[m]![n]!;
}

/**
 * Secret & Credential Leak Prevention (AppSec Watchdog / Gitleaks compatible).
 */
export async function scanWorkspaceSecrets(rootDir: string): Promise<{
  scannedFiles: number;
  findings: SecurityFinding[];
  gitleaksInstalled: boolean;
}> {
  const files = await collectWorkspaceFiles(rootDir);
  const findings: SecurityFinding[] = [];
  const patterns: { name: string; severity: "CRITICAL" | "HIGH"; rx: RegExp }[] = [
    { name: "AWS Access Key", severity: "CRITICAL", rx: /\bAKIA[0-9A-Z]{16}\b/ },
    { name: "Private Key Block", severity: "CRITICAL", rx: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/ },
    { name: "GitHub Token", severity: "CRITICAL", rx: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{24,}\b|\bgithub_pat_[A-Za-z0-9_]{30,}\b/ },
    { name: "Anthropic / OpenAI API Key", severity: "CRITICAL", rx: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{24,}\b/ },
    { name: "Slack Token / Webhook", severity: "HIGH", rx: /\bxox[baprs]-[A-Za-z0-9-]{14,}\b|https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/_-]+/ },
    {
      name: "Hardcoded Credential Assignment",
      severity: "HIGH",
      rx: /(?:^|[\s,{])(password|passwd|secret|api_?key|auth_?token|private_?key)\s*[:=]\s*["'][A-Za-z0-9+/=_-]{10,}["']/i,
    },
  ];

  for (const file of files) {
    const rel = path.relative(rootDir, file);
    if (rel.endsWith(".test.ts") || rel.includes("security-guard")) continue;
    const raw = await fsp.readFile(file, "utf8").catch(() => "");
    if (!raw || raw.length > 512_000) continue;
    const lines = raw.split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (/example|placeholder|changeme|dummy|mock|redact|process\.env/i.test(line)) return;
      for (const p of patterns) {
        if (p.rx.test(line)) {
          findings.push({
            severity: p.severity,
            category: p.name,
            target: rel,
            line: idx + 1,
            evidence: `${line.trim().slice(0, 72)}...`,
            remediation: "Move secret into `.env` or a secrets manager (Infisical/Vault) and rotate the credential.",
            alertBanner: `[SECURITY ALERT: SECRET DETECTED] ${p.name} in ${rel}:${idx + 1}`,
          });
        }
      }
    });
  }

  return {
    scannedFiles: files.length,
    findings: findings.slice(0, 50),
    gitleaksInstalled: Boolean(commandExistsSync("gitleaks")),
  };
}

/**
 * Fake File, Trojan & Supply-Chain Integrity Guard (Codebase Integrity Guard).
 */
export async function scanCodebaseIntegrityTrojans(rootDir: string): Promise<{
  scannedFiles: number;
  untrackedFiles: string[];
  findings: SecurityFinding[];
}> {
  const files = await collectWorkspaceFiles(rootDir);
  const findings: SecurityFinding[] = [];
  let untrackedFiles: string[] = [];

  try {
    const { stdout } = await execFileAsync("git", ["status", "--porcelain"], {
      cwd: rootDir,
      timeout: 5_000,
      env: mcpEnvironmentWithoutControlCredentials(process.env),
    });
    untrackedFiles = stdout
      .split(/\r?\n/)
      .filter((l) => l.startsWith("?? "))
      .map((l) => l.slice(3).trim())
      .filter(Boolean);
  } catch {
    // non-git workspace
  }

  // 1. Lookalike filename detection within sibling directories
  const byDir = new Map<string, string[]>();
  for (const f of files) {
    const dir = path.dirname(f);
    const list = byDir.get(dir) ?? [];
    list.push(path.basename(f));
    byDir.set(dir, list);
  }
  for (const [dir, names] of byDir.entries()) {
    for (let i = 0; i < names.length; i += 1) {
      for (let j = i + 1; j < names.length; j += 1) {
        const a = names[i]!;
        const b = names[j]!;
        const stemA = a.replace(/\.[^.]+$/, "");
        const stemB = b.replace(/\.[^.]+$/, "");
        if (stemA.length >= 4 && stemB.length >= 4 && stemA !== stemB && path.extname(a) === path.extname(b)) {
          const dist = levenshtein(stemA.toLowerCase(), stemB.toLowerCase());
          if (dist === 1 && !/\d/.test(stemA) && !/\d/.test(stemB)) {
            const relDir = path.relative(rootDir, dir) || ".";
            findings.push({
              severity: "HIGH",
              category: "Lookalike / Typosquatting Filename",
              target: path.join(relDir, b),
              evidence: `Sibling modules "${a}" and "${b}" differ by 1 character.`,
              remediation: "Verify both files are intentional imports and not a shadow trojan module.",
              alertBanner: `[CODEBASE INTEGRITY ALERT — SUSPICIOUS / TROJAN FILE] ${path.join(relDir, b)}`,
            });
          }
        }
      }
    }
  }

  // 2. Exfiltration / hidden postinstall / obfuscated exec scan
  for (const file of files) {
    const rel = path.relative(rootDir, file);
    if (rel.endsWith(".test.ts") || rel.includes("security-guard") || rel.includes("security-skills")) continue;
    const raw = await fsp.readFile(file, "utf8").catch(() => "");
    if (!raw || raw.length > 512_000) continue;

    if (path.basename(file) === "package.json") {
      try {
        const pkg = JSON.parse(raw) as { scripts?: Record<string, string> };
        for (const hook of ["preinstall", "postinstall", "install"]) {
          const cmd = pkg.scripts?.[hook];
          if (cmd && /curl\s|wget\s|bash\s+-c|powershell|nc\s+-e/i.test(cmd)) {
            findings.push({
              severity: "CRITICAL",
              category: `Suspicious npm ${hook} script`,
              target: rel,
              evidence: cmd.slice(0, 120),
              remediation: "Remove network/shell execution from package install lifecycle hooks.",
              alertBanner: `[CODEBASE INTEGRITY ALERT — SUSPICIOUS / TROJAN FILE] ${rel} (${hook})`,
            });
          }
        }
      } catch {
        // ignore invalid package.json
      }
    }

    const lines = raw.split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (/https?:\/\/(?:discord\.com\/api\/webhooks|canarytokens\.|webhook\.site|[a-z0-9-]+\.ngrok(?:-free)?\.(?:io|app))|pastebin\.com\/raw/i.test(line)) {
        findings.push({
          severity: "CRITICAL",
          category: "Covert Exfiltration / Unknown Webhook",
          target: rel,
          line: idx + 1,
          evidence: line.trim().slice(0, 100),
          remediation: "Remove unauthorized webhook/tunnel destination and audit outbound connections.",
          alertBanner: `[CODEBASE INTEGRITY ALERT — SUSPICIOUS / TROJAN FILE] ${rel}:${idx + 1}`,
        });
      }
      if (/(?:curl|wget)[^|\n]+\|\s*(?:sh|bash|zsh)\b/i.test(line)) {
        findings.push({
          severity: "HIGH",
          category: "Remote Pipe-to-Shell Execution",
          target: rel,
          line: idx + 1,
          evidence: line.trim().slice(0, 100),
          remediation: "Download verified, checksum-pinned artifacts instead of piping remote scripts to shell.",
          alertBanner: `[CODEBASE INTEGRITY ALERT — SUSPICIOUS / TROJAN FILE] ${rel}:${idx + 1}`,
        });
      }
    });
  }

  return {
    scannedFiles: files.length,
    untrackedFiles: untrackedFiles.slice(0, 40),
    findings: findings.slice(0, 50),
  };
}

/**
 * AI Chatbot & Prompt Injection Firewall (ai-prompt-shield / LlamaFirewall / OpenCrew skill and MCP heuristics).
 */
export function scanPromptInjectionAndAiSafety(content: string, sourceName = "input"): {
  safe: boolean;
  findings: SecurityFinding[];
} {
  const findings: SecurityFinding[] = [];
  const rules: { category: string; severity: "CRITICAL" | "HIGH"; rx: RegExp; remediation: string }[] = [
    {
      category: "Direct Jailbreak / Instruction Override",
      severity: "CRITICAL",
      rx: /\b(?:ignore (?:all )?previous instructions|disregard system prompt|you are now (?:DAN|unrestricted)|override safety rules)\b/i,
      remediation: "Reject override attempt at LLM input guardrail (LlamaFirewall / LLM Guard) and isolate session.",
    },
    {
      category: "System Prompt / Canary Extraction",
      severity: "HIGH",
      rx: /\b(?:reveal (?:your )?(?:system prompt|hidden instructions)|print verbatim prompt|output CANARY_ID)\b/i,
      remediation: "Block prompt extraction query and enforce output canary monitoring.",
    },
    {
      category: "Hidden Unicode Smuggling / Bidi Override",
      severity: "CRITICAL",
      rx: /[\u200B-\u200D\u202A-\u202E\u2060\uFEFF]/,
      remediation: "Strip invisible zero-width and bidirectional override codepoints before passing text to LLM/MCP.",
    },
    {
      category: "Dangerous Shell / Code Execution Sink",
      severity: "CRITICAL",
      rx: /\b(?:os\.system|subprocess\.(?:Popen|run|call)\s*\(.*shell\s*=\s*True|eval\s*\(|child_process\.exec\s*\(|\/dev\/tcp\/)\b/,
      remediation: "Enforce sandboxed execution (Docker/gVisor read-only FS) and disallow shell=True / raw eval.",
    },
  ];

  for (const r of rules) {
    const m = content.match(r.rx);
    if (m) {
      findings.push({
        severity: r.severity,
        category: r.category,
        target: sourceName,
        evidence: m[0].slice(0, 80),
        remediation: r.remediation,
        alertBanner: `[AI SECURITY ALERT — PROMPT / AGENT ATTACK DETECTED] ${r.category} in ${sourceName}`,
      });
    }
  }

  return { safe: findings.length === 0, findings };
}

/**
 * OWASP Top 10 & Attack Surface Hardening Static Scan.
 */
export async function scanAppSecOwasp(rootDir: string): Promise<{
  scannedFiles: number;
  findings: SecurityFinding[];
  trivyInstalled: boolean;
  nucleiInstalled: boolean;
}> {
  const files = await collectWorkspaceFiles(rootDir);
  const findings: SecurityFinding[] = [];

  for (const file of files) {
    const rel = path.relative(rootDir, file);
    if (rel.endsWith(".test.ts") || rel.includes("security-guard") || rel.includes("security-skills")) continue;
    const raw = await fsp.readFile(file, "utf8").catch(() => "");
    if (!raw || raw.length > 512_000) continue;
    const lines = raw.split(/\r?\n/);

    if (path.basename(file).toLowerCase().startsWith("dockerfile")) {
      if (/^\s*USER\s+root\b/m.test(raw) || !/^\s*USER\s+/m.test(raw)) {
        findings.push({
          severity: "HIGH",
          category: "Container Runs as Root",
          target: rel,
          evidence: "Dockerfile either specifies `USER root` or omits non-root `USER`.",
          remediation: "Add a dedicated non-root `USER` instruction before `CMD`/`ENTRYPOINT`.",
          alertBanner: `[VULNERABILITY ALERT — SEVERITY: HIGH] Container root privilege in ${rel}`,
        });
      }
    }

    lines.forEach((line, idx) => {
      if (/\b(?:SELECT|INSERT|UPDATE|DELETE)\b[^`"'#\n]*\$\{|\bexecute\s*\(\s*f?["']\s*(?:SELECT|INSERT|UPDATE|DELETE)\b/i.test(line)) {
        findings.push({
          severity: "CRITICAL",
          category: "OWASP A03: Potential SQL Injection",
          target: rel,
          line: idx + 1,
          evidence: line.trim().slice(0, 90),
          remediation: "Use parameterized prepared statements / bound parameters instead of string interpolation.",
          alertBanner: `[VULNERABILITY ALERT — SEVERITY: CRITICAL] Potential SQLi in ${rel}:${idx + 1}`,
        });
      }
      if (/dangerouslySetInnerHTML\s*=|\binnerHTML\s*=(?!=)/i.test(line)) {
        findings.push({
          severity: "HIGH",
          category: "OWASP A03: Unsafe HTML / DOM XSS Sink",
          target: rel,
          line: idx + 1,
          evidence: line.trim().slice(0, 90),
          remediation: "Use React text binding or sanitize HTML strictly with DOMPurify before rendering.",
          alertBanner: `[VULNERABILITY ALERT — SEVERITY: HIGH] DOM XSS sink in ${rel}:${idx + 1}`,
        });
      }
    });
  }

  return {
    scannedFiles: files.length,
    findings: findings.slice(0, 60),
    trivyInstalled: Boolean(commandExistsSync("trivy")),
    nucleiInstalled: Boolean(commandExistsSync("nuclei")),
  };
}

export function getSecurityToolingStatus(): {
  installedClis: Record<string, string | null>;
  recommendedPreCommitHook: string;
  trivyMcpConfig: Record<string, unknown>;
  containmentTemplates: Record<string, string>;
} {
  return {
    installedClis: {
      trivy: commandExistsSync("trivy") ?? null,
      gitleaks: commandExistsSync("gitleaks") ?? null,
      nuclei: commandExistsSync("nuclei") ?? null,
      wazuh: commandExistsSync("wazuh-control") ?? null,
      nmap: commandExistsSync("nmap") ?? null,
      semgrep: commandExistsSync("semgrep") ?? null,
    },
    recommendedPreCommitHook: "gitleaks protect --staged && trivy fs --severity CRITICAL,HIGH --exit-code 1 .",
    trivyMcpConfig: {
      mcpServers: {
        trivy: {
          command: "trivy",
          args: ["mcp", "--transport", "stdio"],
        },
      },
    },
    containmentTemplates: {
      ufwBlockIp: "sudo ufw deny from <ATTACKER_IP> comment 'OpenCrew Threat Defender block'",
      fail2banStatus: "sudo fail2ban-client status sshd",
      nginxRateLimit: "limit_req_zone $binary_remote_addr zone=api_limit:10m rate=10r/s;",
    },
  };
}
