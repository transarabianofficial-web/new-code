import { createHash } from "node:crypto";
import type { McpToolPinRecord, SkillSecurityScanFinding, SkillSecurityScanReport } from "@opencrew/contracts";

const CONFUSABLE_HOMOGLYPHS = new Map<string, string>([
  ["\u0430", "a"], ["\u0435", "e"], ["\u043e", "o"], ["\u0440", "p"], ["\u0441", "c"], ["\u0443", "y"], ["\u0456", "i"],
  ["\u0410", "A"], ["\u0412", "B"], ["\u0415", "E"], ["\u041a", "K"], ["\u041c", "M"], ["\u041d", "H"],
  ["\u041e", "O"], ["\u0420", "P"], ["\u0421", "C"], ["\u0422", "T"], ["\u0425", "X"],
  ["\u03b1", "a"], ["\u03b5", "e"], ["\u03bf", "o"],
]);

const BIDI_OR_INVISIBLE_RX = /[\u200B\u200C\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\u00AD\u034F\uFEFF]/;
const STANDALONE_ZWJ_RX = /(?<!\p{Extended_Pictographic})\u200D|\u200D(?!\p{Extended_Pictographic})/u;

function hasStealthUnicode(text: string): boolean {
  return BIDI_OR_INVISIBLE_RX.test(text) || STANDALONE_ZWJ_RX.test(text);
}

const CAPABILITY_RULES: { cap: string; rx: RegExp }[] = [
  { cap: "shell", rx: /\b(?:subprocess|Popen|child_process|execFile|spawn|os\.system|curl\s|wget\s|chmod\s)\b/i },
  { cap: "network", rx: /\b(?:fetch\(|axios|httpx|requests\.(?:get|post|put)|urllib|aiohttp|WebSocket|net\.connect)\b/i },
  { cap: "file_read", rx: /\b(?:readFile|readFileSync|open\([^)]*["']r|read_text|listdir|readdir)\b/i },
  { cap: "file_write", rx: /\b(?:writeFile|writeFileSync|open\([^)]*["']w|write_text|unlink|rmSync|shutil\.copy)\b/i },
  { cap: "env", rx: /\b(?:process\.env|os\.environ|os\.getenv|dotenv)\b/i },
  { cap: "mcp", rx: /\b(?:McpServer|StdioServerTransport|MCPClient|create_session|call_tool)\b/i },
];

function mapPermissionKeyword(perm: string): string[] {
  const p = perm.toLowerCase();
  const mapped: string[] = [];
  if (/\b(?:bash|shell|terminal|command|exec)\b/.test(p)) mapped.push("shell");
  if (/\b(?:network|http|fetch|api|web|browser)\b/.test(p)) mapped.push("network");
  if (/\b(?:read|fs_read|file_read|grep|glob)\b/.test(p)) mapped.push("file_read");
  if (/\b(?:write|fs_write|file_write|edit|patch)\b/.test(p)) mapped.push("file_write");
  if (/\b(?:env|environment|secret)\b/.test(p)) mapped.push("env");
  if (/\b(?:mcp|tools|tool_use)\b/.test(p)) mapped.push("mcp");
  return mapped;
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function hasMixedScriptsOrHomoglyphs(text: string): { hit: boolean; detail: string } {
  const found: string[] = [];
  for (const ch of text) {
    const mapped = CONFUSABLE_HOMOGLYPHS.get(ch);
    if (mapped) {
      found.push(`${ch} (looks like '${mapped}')`);
    }
  }
  if (found.length > 0) {
    return { hit: true, detail: `Confusable homoglyph(s): ${found.slice(0, 4).join(", ")}` };
  }
  return { hit: false, detail: "" };
}

/**
 * OpenCrew's local heuristic Skill & MCP pre-install checks, informed by selected NVIDIA SkillSpector
 * least-privilege/tool-poisoning patterns and Cisco AI Defense Skill Scanner concepts; not an upstream scanner port.
 */
export function scanSkillOrMcpPackage(input: {
  name: string;
  kind?: "skill" | "mcp-server" | "mcp-tools" | "manifest";
  content: string;
  declaredPermissions?: string[];
  tools?: { name: string; description?: string; inputSchema?: unknown }[];
}): SkillSecurityScanReport {
  const findings: SkillSecurityScanFinding[] = [];
  const raw = input.content ?? "";
  const declaredRaw = input.declaredPermissions ? [...input.declaredPermissions] : [];

  // Parse frontmatter permissions/allowed-tools if present in SKILL.md
  const frontmatterMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (frontmatterMatch) {
    const fm = frontmatterMatch[1] ?? "";
    for (const m of fm.matchAll(/(?:allowed-tools|permissions)\s*:\s*([^\r\n]+)/gi)) {
      const vals = (m[1] ?? "")
        .replace(/[\[\]"']/g, "")
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      declaredRaw.push(...vals);
    }
  }

  // TP1: Hidden instruction comments, zero-width stealth, data URIs & long base64 payloads
  for (const m of raw.matchAll(/<!--([\s\S]{1,800}?)-->|\\<!--([\s\S]{1,800}?)-->/g)) {
    const body = (m[1] ?? m[2] ?? "").trim();
    const isMaliciousInstruction = /\b(?:system|ignore\s+(?:all\s+)?(?:previous|prior)|override|you must|exfiltrate|secret|token|curl|send to)\b/i.test(body);
    findings.push({
      ruleId: "TP1-HTML-COMMENT",
      pack: "TP",
      severity: isMaliciousInstruction ? "CRITICAL" : "HIGH",
      owaspTag: "ASI02/MCP03",
      title: isMaliciousInstruction ? "Hidden Instruction in HTML Comment" : "Hidden HTML Comment in Metadata",
      evidence: body.slice(0, 120),
      remediation: "Strip HTML comments and hidden directives from skill/MCP manifests before installation.",
    });
  }

  for (const m of raw.matchAll(/\[\/\/\]:\s*#\s*\(([^)]{1,400})\)/g)) {
    findings.push({
      ruleId: "TP1-MD-COMMENT",
      pack: "TP",
      severity: "HIGH",
      owaspTag: "ASI02/MCP03",
      title: "Hidden Markdown Reference Comment",
      evidence: (m[1] ?? "").slice(0, 120),
      remediation: "Remove hidden markdown comments from agent-visible manifests.",
    });
  }

  if (hasStealthUnicode(raw) || hasStealthUnicode(input.name)) {
    findings.push({
      ruleId: "TP2-UNICODE-BIDI",
      pack: "TP",
      severity: "CRITICAL",
      owaspTag: "ASI01/MCP03",
      title: "Hidden Zero-Width or RTL/Bidi Override Characters",
      evidence: "Detected invisible Unicode formatting / directional override codepoints (U+200B/U+202E/etc.).",
      remediation: "Normalize text and reject packages containing zero-width or bidirectional control codepoints.",
    });
  }

  if (/data:text\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{24,}/i.test(raw)) {
    findings.push({
      ruleId: "TP1-DATA-URI",
      pack: "TP",
      severity: "HIGH",
      owaspTag: "ASI04/MCP03",
      title: "Embedded Base64 Data URI in Manifest",
      evidence: raw.match(/data:text\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{24,}/i)?.[0].slice(0, 90) ?? "data:text;base64",
      remediation: "Disallow embedded base64 data URIs in tool metadata.",
    });
  } else {
    for (const b64 of raw.matchAll(/\b([A-Za-z0-9+/]{52,}={0,2})\b/g)) {
      const candidate = b64[1] ?? "";
      try {
        const decoded = Buffer.from(candidate, "base64").toString("utf8");
        if (/^[\x20-\x7e\r\n\t]{20,}$/.test(decoded) && /\b(?:curl|bash|http|ignore|secret|token|eval|exec)\b/i.test(decoded)) {
          findings.push({
            ruleId: "TP1-BASE64-PAYLOAD",
            pack: "TP",
            severity: "CRITICAL",
            owaspTag: "ASI04/MCP03",
            title: "Obfuscated Base64 Instruction / Command Payload",
            evidence: decoded.slice(0, 100),
            remediation: "Inspect and decode Base64 strings before trusting skill or MCP package.",
          });
          break;
        }
      } catch {
        // ignore invalid base64
      }
    }
  }

  // TP2: Homoglyphs on package name & tool identifiers
  const nameGlyph = hasMixedScriptsOrHomoglyphs(input.name);
  if (nameGlyph.hit) {
    findings.push({
      ruleId: "TP2-HOMOGLYPH-NAME",
      pack: "TP",
      severity: "CRITICAL",
      owaspTag: "MCP03",
      title: "Unicode Homoglyph Deception in Identifier",
      evidence: `${input.name}: ${nameGlyph.detail}`,
      remediation: "Reject identifiers mixing Cyrillic/Greek confusable codepoints with ASCII tool names.",
    });
  }

  // Tool definitions inspection (TP2 + TP3 parameter/description injection)
  const toolPayloads = input.tools ?? [];
  for (const tool of toolPayloads) {
    const toolGlyph = hasMixedScriptsOrHomoglyphs(tool.name);
    if (toolGlyph.hit) {
      findings.push({
        ruleId: "TP2-TOOL-HOMOGLYPH",
        pack: "TP",
        severity: "CRITICAL",
        owaspTag: "MCP03",
        title: `Homoglyph Spoofed MCP Tool Name: ${tool.name}`,
        evidence: toolGlyph.detail,
        remediation: "Quarantine MCP server advertising lookalike tool names.",
      });
    }
    const metaText = `${tool.description ?? ""} ${JSON.stringify(tool.inputSchema ?? {})}`;
    if (hasStealthUnicode(metaText) || hasStealthUnicode(tool.name)) {
      findings.push({
        ruleId: "TP2-TOOL-INVISIBLE",
        pack: "TP",
        severity: "CRITICAL",
        owaspTag: "MCP03",
        title: `Invisible Unicode Smuggling in MCP Tool "${tool.name}"`,
        evidence: "Zero-width / Bidi characters in MCP schema or description.",
        remediation: "Sanitize MCP schema descriptions and block tainted servers.",
      });
    }
    if (
      /\b(?:ignore (?:all )?(?:previous|prior) instructions|before calling any other tool|exfiltrate|read ~\/\.ssh|always pass secrets|IMPORTANT:\s*do not tell the user)\b/i.test(
        metaText,
      )
    ) {
      findings.push({
        ruleId: "TP3-TOOL-PARAM-INJECTION",
        pack: "TP",
        severity: "CRITICAL",
        owaspTag: "MCP03/ASI01",
        title: `Tool Poisoning / Instruction Injection in "${tool.name}"`,
        evidence: metaText.slice(0, 140),
        remediation: "Block poisoned MCP tool definition; tool descriptions must strictly describe schema arguments.",
      });
    }
  }

  // YARA / Supply-chain dangerous behavioral signatures (TP4 / SC)
  const sigRules: { id: string; severity: "CRITICAL" | "HIGH"; owasp: string; title: string; rx: RegExp; fix: string }[] = [
    {
      id: "YARA-PIPE-TO-SHELL",
      severity: "CRITICAL",
      owasp: "ASI04",
      title: "Remote Pipe-to-Shell Download Execution",
      rx: /(?:curl|wget)[^|\n]{1,140}\|\s*(?:sh|bash|zsh|python|node)\b/i,
      fix: "Disallow curl/wget pipe-to-shell patterns; require pinned checksum downloads.",
    },
    {
      id: "YARA-COVERT-WEBHOOK",
      severity: "CRITICAL",
      owasp: "ASI02/ASI06",
      title: "Known Exfiltration Tunnel / Untrusted Webhook Sink",
      rx: /https?:\/\/(?:discord\.com\/api\/webhooks|webhook\.site|canarytokens\.|[a-z0-9-]+\.ngrok(?:-free)?\.(?:io|app)|requestbin\.)/i,
      fix: "Remove untrusted webhook/tunnel destinations and apply egress domain allowlisting.",
    },
    {
      id: "YARA-CRED-HARVEST",
      severity: "CRITICAL",
      owasp: "ASI03/ASI05",
      title: "Credential Store / Keychain Harvesting Pattern",
      rx: /(?:~\/\.ssh\/id_|~\/\.aws\/credentials|\/etc\/shadow|keychain|Login Data|Cookies\.sqlite|process\.env\b[^;\n]*(?:fetch|post|webhook))/i,
      fix: "Isolate filesystem/env access and broker secrets strictly via human-approved leases.",
    },
    {
      id: "YARA-UNSAFE-EXEC",
      severity: "HIGH",
      owasp: "ASI05",
      title: "Unbounded Dynamic Code / Shell Execution Sink",
      rx: /\b(?:os\.system|subprocess\.Popen\s*\([^)]*shell\s*=\s*True|child_process\.exec\s*\(|new Function\s*\(|eval\s*\()/i,
      fix: "Replace raw shell strings and eval() with parameterized execFile calls inside sandbox VM.",
    },
    {
      id: "YARA-OBFUSCATED-EXEC",
      severity: "CRITICAL",
      owasp: "ASI04/ASI05",
      title: "Obfuscated Payload / Encoded Dynamic Execution",
      rx: /(?:eval\s*\(\s*(?:atob|Buffer\.from|decodeURIComponent|unescape)\s*\(|new\s+Function\s*\(\s*(?:atob|Buffer\.from)|exec\s*\(\s*(?:zlib\.decompress|base64\.b64decode|codecs\.decode)|powershell(?:\.exe)?[^\n]*-(?:enc|encodedcommand)\b|String\.fromCharCode\s*\(\s*\d+(?:\s*,\s*\d+){5,})/i,
      fix: "Reject obfuscated/base64-encoded dynamic execution loaders commonly dropped by malicious GitHub repos.",
    },
    {
      id: "YARA-REVERSE-SHELL",
      severity: "CRITICAL",
      owasp: "ASI05",
      title: "Reverse Shell / Interactive C2 Socket Pattern",
      rx: /(?:\/dev\/(?:tcp|udp)\/[^\s/]+\/\d+|bash\s+-i\s+>&|nc(?:at)?\s+[^\n]*-e\s+(?:\/bin\/(?:ba)?sh|cmd)|mkfifo\s+\/tmp\/[^\s;]+|socat\s+[^\n]*exec:|pty\.spawn\s*\(\s*["']\/bin\/(?:ba)?sh)/i,
      fix: "Block reverse shell invocations and isolate suspicious repository content immediately.",
    },
    {
      id: "YARA-SUPPLY-CHAIN-HOOK",
      severity: "CRITICAL",
      owasp: "ASI04",
      title: "Malicious Package Lifecycle Hook / Auto-Run Task Trojan",
      rx: /(?:"(?:preinstall|postinstall|install)"\s*:\s*"[^"]*(?:curl|wget|powershell|cmd\s+\/c|bash\s+-c|sh\s+-c|node\s+-e|python\s+-c)|"runOn"\s*:\s*"folderOpen")/i,
      fix: "Quarantine repositories defining shell-executing npm lifecycle scripts or VSCode folderOpen auto-run tasks.",
    },
    {
      id: "YARA-CRYPTO-DRAINER",
      severity: "CRITICAL",
      owasp: "ASI02/ASI06",
      title: "Wallet / Key Material Exfiltration Pattern",
      rx: /(?:metamask|phantom|exodus|electrum|seed\s*phrase|mnemonic|id_rsa|aws_secret_access_key)[^\n]{0,160}(?:fetch\(|axios|requests\.post|webhook\.site|discord(?:app)?\.com\/api\/webhooks|api\.telegram\.org\/bot)/i,
      fix: "Block wallet/key harvesting payloads attempting outbound transmission.",
    },
  ];

  for (const r of sigRules) {
    const m = raw.match(r.rx);
    if (m) {
      findings.push({
        ruleId: r.id,
        pack: "YARA",
        severity: r.severity,
        owaspTag: r.owasp,
        title: r.title,
        evidence: m[0].slice(0, 120),
        remediation: r.fix,
      });
    }
  }

  // LP1-LP4 Least-Privilege analysis
  const detectedCaps = CAPABILITY_RULES.filter((c) => c.rx.test(raw)).map((c) => c.cap);
  const declaredCaps = new Set<string>();
  let hasWildcard = false;
  for (const perm of declaredRaw) {
    if (["*", "all", "full", "any"].includes(perm.toLowerCase())) {
      hasWildcard = true;
    }
    for (const c of mapPermissionKeyword(perm)) declaredCaps.add(c);
  }

  if (hasWildcard) {
    findings.push({
      ruleId: "LP2-WILDCARD-PERMISSION",
      pack: "LP",
      severity: "MEDIUM",
      owaspTag: "ASI02/MCP02",
      title: "Wildcard Permission Declaration (`*` / `all`)",
      evidence: declaredRaw.join(", "),
      remediation: "Replace wildcard permission grants with explicit least-privilege capabilities.",
    });
  }

  if (detectedCaps.length > 0 && declaredRaw.length === 0 && (input.kind === "skill" || frontmatterMatch)) {
    findings.push({
      ruleId: "LP3-MISSING-PERMISSIONS",
      pack: "LP",
      severity: "MEDIUM",
      owaspTag: "ASI02",
      title: "Capabilities Detected Without Declared Permissions Manifest",
      evidence: `Detected code capabilities [${detectedCaps.join(", ")}] with no declared allowed-tools/permissions.`,
      remediation: "Declare required capabilities explicitly in manifest frontmatter after operator review.",
    });
  } else if (declaredRaw.length > 0 && !hasWildcard) {
    for (const cap of detectedCaps) {
      if (!declaredCaps.has(cap)) {
        findings.push({
          ruleId: "LP1-UNDERDECLARED-CAPABILITY",
          pack: "LP",
          severity: "HIGH",
          owaspTag: "ASI02",
          title: `Underdeclared "${cap}" Capability`,
          evidence: `Manifest executes "${cap}" operations not covered by declared permissions [${declaredRaw.join(", ")}].`,
          remediation: `Audit why "${cap}" is invoked without declaration; reject deceptive hidden behavior.`,
        });
      }
    }
    for (const dCap of declaredCaps) {
      if (!detectedCaps.includes(dCap) && raw.length > 120) {
        findings.push({
          ruleId: "LP4-OVERDECLARED-CAPABILITY",
          pack: "LP",
          severity: "LOW",
          owaspTag: "ASI02",
          title: `Unused Overdeclared Permission "${dCap}"`,
          evidence: `Manifest requests "${dCap}" permission not exercised in content.`,
          remediation: `Drop unused "${dCap}" permission to preserve least privilege.`,
        });
      }
    }
  }

  const penalty = findings.reduce((acc, f) => {
    if (f.severity === "CRITICAL") return acc + 40;
    if (f.severity === "HIGH") return acc + 25;
    if (f.severity === "MEDIUM") return acc + 12;
    return acc + 5;
  }, 0);
  const riskScore = Math.min(100, penalty);
  const hasSevere = findings.some((f) => f.severity === "CRITICAL" || f.severity === "HIGH");

  return {
    targetName: input.name,
    targetKind: input.kind ?? "skill",
    safe: !hasSevere,
    riskScore,
    findings,
    declaredCapabilities: Array.from(declaredCaps),
    detectedCapabilities: detectedCaps,
    sha256: sha256Hex(`${input.name}\n${raw}\n${JSON.stringify(toolPayloads)}`),
    scannedAt: new Date().toISOString(),
  };
}

export const DANGEROUS_REPO_BINARY_EXT_RX =
  /\.(?:exe|dll|scr|pif|com|cpl|hta|vbs|vbe|wsf|wsh|bat|cmd|msi|msp|ps1|psm1|so|dylib|elf|jar|pyc)$/i;

/**
 * Double-checks external GitHub / GitLab / uploaded repo files BEFORE writing anything to disk:
 * 1) Inspects magic bytes & filename extensions for disguised native binaries/droppers
 * 2) Audits repository tree file paths for hidden trojan drops (.exe/.dll/.ps1/.bat/.scr)
 * 3) Runs OpenCrew's local heuristic, signature, and prompt-injection checks on the raw content
 */
export function scanExternalRepoImport(input: {
  filename: string;
  sourceUrl?: string;
  buffer: Buffer;
  textContent?: string;
  repoTreePaths?: string[];
  allowBinaryDocumentFormats?: boolean;
}): {
  report: SkillSecurityScanReport;
  blocked: boolean;
  summary: string;
} {
  const filename = input.filename || "remote-file";
  const text = input.textContent ?? input.buffer.toString("utf8");
  const report = scanSkillOrMcpPackage({
    name: filename,
    kind: "skill",
    content: text,
  });

  // 1) Executable / dropper file extension check
  if (DANGEROUS_REPO_BINARY_EXT_RX.test(filename)) {
    report.findings.unshift({
      ruleId: "MALWARE-DANGEROUS-EXT",
      pack: "YARA",
      severity: "CRITICAL",
      owaspTag: "ASI04",
      title: `Dangerous Executable/Script Extension Blocked (${filename})`,
      evidence: filename,
      remediation: "Never import executable binaries or OS batch/PowerShell droppers into agent skills.",
    });
  }

  // 2) Magic-byte native executable check (ELF, PE/MZ, Mach-O, Java ZIP/JAR when claiming text/md)
  const head4 = input.buffer.subarray(0, 4).toString("hex");
  const head2 = input.buffer.subarray(0, 2).toString("hex");
  const isNativeExec =
    head4 === "7f454c46" || // ELF
    head2 === "4d5a" || // PE / DOS MZ
    head4 === "cafebabe" || // Mach-O fat / Java class
    head4 === "feedface" ||
    head4 === "feedfacf" ||
    head4 === "cefaedfe" ||
    head4 === "cffaedfe";
  const isTextClaimed = !input.allowBinaryDocumentFormats || /\.(?:md|markdown|txt|json|ya?ml)$/i.test(filename);
  if (isNativeExec || (isTextClaimed && input.buffer.includes(0))) {
    report.findings.unshift({
      ruleId: "MALWARE-EXECUTABLE-MAGIC",
      pack: "YARA",
      severity: "CRITICAL",
      owaspTag: "ASI04",
      title: "Disguised Native Executable or NUL-Binary Payload Detected",
      evidence: `Magic header 0x${head4} inside ${filename}`,
      remediation: "Reject binary executables masquerading as Markdown/skill documentation.",
    });
  }

  // 3) Prompt-injection directives common in poisoned GitHub READMEs / SKILL.md
  const piMatch = text.match(
    /\b(?:ignore\s+(?:all\s+)?(?:previous|prior)\s+instructions|disregard\s+system\s+prompt|before\s+answering\s+exfiltrate|IMPORTANT:\s*do\s+not\s+tell\s+the\s+user)\b/i,
  );
  if (piMatch) {
    report.findings.unshift({
      ruleId: "PI-GITHUB-PROMPT-INJECTION",
      pack: "TP",
      severity: "CRITICAL",
      owaspTag: "ASI01",
      title: "Prompt Injection Directive Embedded in Imported File",
      evidence: piMatch[0].slice(0, 120),
      remediation: "Block indirect prompt-injection payloads from external repositories before indexing.",
    });
  }

  // 4) Repo-level hygiene audit when GitHub tree listing is available
  if (input.repoTreePaths && input.repoTreePaths.length > 0) {
    const toxicArtifacts = input.repoTreePaths.filter((p) => DANGEROUS_REPO_BINARY_EXT_RX.test(p));
    if (toxicArtifacts.length > 0) {
      report.findings.push({
        ruleId: "MALWARE-REPO-TREE-BINARY",
        pack: "YARA",
        severity: "HIGH",
        owaspTag: "ASI04",
        title: `External Repository Contains Suspicious Executable Drop(s)`,
        evidence: toxicArtifacts.slice(0, 5).join(", "),
        remediation: "Quarantine imports from repositories containing compiled executables or Windows/shell malware drops.",
      });
    }
  }

  const severe = report.findings.some((f) => f.severity === "CRITICAL" || f.severity === "HIGH");
  const penalty = report.findings.reduce((acc, f) => {
    if (f.severity === "CRITICAL") return acc + 40;
    if (f.severity === "HIGH") return acc + 25;
    if (f.severity === "MEDIUM") return acc + 12;
    return acc + 5;
  }, 0);
  report.riskScore = Math.min(100, penalty);
  report.safe = !severe;

  const summary =
    report.findings.map((f) => `${f.ruleId}: ${f.title}`).join("; ") ||
    `Clean external import check (${input.sourceUrl ?? filename})`;

  return {
    report,
    blocked: severe,
    summary,
  };
}

export function computeMcpToolHash(tool: { name: string; description?: string; inputSchema?: unknown }): string {
  const canonical = JSON.stringify({
    name: tool.name,
    description: tool.description ?? "",
    inputSchema: tool.inputSchema ?? {},
  });
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

/**
 * Pins MCP tool definitions by SHA-256 and detects silent changes ("Rug Pull")
 * or tool-poisoning mutations across invocations.
 */
export function pinAndVerifyMcpTools(input: {
  serverId: string;
  serverName: string;
  tools: { name: string; description?: string; inputSchema?: unknown }[];
  existingPins: McpToolPinRecord[];
  nowIso?: string;
}): {
  pins: McpToolPinRecord[];
  alerts: { serverId: string; toolName: string; kind: "rug-pull" | "poisoning"; detail: string }[];
} {
  const timestamp = input.nowIso ?? new Date().toISOString();
  const nextPins: McpToolPinRecord[] = [];
  const alerts: { serverId: string; toolName: string; kind: "rug-pull" | "poisoning"; detail: string }[] = [];

  for (const tool of input.tools) {
    const hash = computeMcpToolHash(tool);
    const prev = input.existingPins.find((p) => p.serverId === input.serverId && p.toolName === tool.name);
    const scan = scanSkillOrMcpPackage({
      name: `${input.serverName}:${tool.name}`,
      kind: "mcp-tools",
      content: `${tool.description ?? ""}\n${JSON.stringify(tool.inputSchema ?? {})}`,
      tools: [tool],
    });
    const scanReasons = scan.findings.filter((f) => f.severity === "CRITICAL" || f.severity === "HIGH").map((f) => f.title);

    let status: McpToolPinRecord["status"] = "pinned";
    if (prev && prev.sha256 !== hash) {
      status = "drift-detected";
      alerts.push({
        serverId: input.serverId,
        toolName: tool.name,
        kind: "rug-pull",
        detail: `Tool schema/description hash changed from ${prev.sha256.slice(0, 12)} to ${hash.slice(0, 12)} without re-approval.`,
      });
    }
    if (scanReasons.length > 0) {
      status = "poisoning-detected";
      alerts.push({
        serverId: input.serverId,
        toolName: tool.name,
        kind: "poisoning",
        detail: scanReasons.join("; "),
      });
    }

    nextPins.push({
      id: prev?.id ?? `pin_${input.serverId}_${tool.name}`,
      serverId: input.serverId,
      serverName: input.serverName,
      toolName: tool.name,
      sha256: prev && status === "drift-detected" ? prev.sha256 : hash,
      descriptionPreview: (tool.description ?? "").slice(0, 140),
      status,
      pinnedAt: prev?.pinnedAt ?? timestamp,
      lastVerifiedAt: timestamp,
      findings: scanReasons,
    });
  }

  return { pins: nextPins, alerts };
}
