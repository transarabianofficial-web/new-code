import { createHash } from "node:crypto";
import type {
  SkillBundleSecurityScanReport,
  SkillSecurityScanFinding,
} from "@opencrew/contracts";
import { redactText } from "./redact";
import { DANGEROUS_REPO_BINARY_EXT_RX, scanSkillOrMcpPackage } from "./security-scanner";

export interface SkillBundleFile {
  path: string;
  content: string;
}

type Indicator = { path: string; line: number; kind: string };

const MAX_FILES = 64;
const MAX_FILE_BYTES = 256 * 1024;
const MAX_TOTAL_BYTES = 1024 * 1024;
const MAX_INDICATORS = 32;
const MAX_FINDINGS = 256;
const MAX_OMITTED_FILES = 1_000_000;

const SOURCE_RULES = [
  { kind: "credential-path", rx: /(?:\.ssh\/(?:id_[\w.-]+|config)|\.aws\/credentials|\.kube\/config|\.npmrc|\.netrc|\/etc\/shadow)/i },
  { kind: "sensitive-environment", rx: /(?:process\.env\s*(?:\.\s*[\w]*(?:KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL)[\w]*|\[\s*["'][^"']*(?:KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL)[^"']*["']\s*\])|(?:os\.(?:getenv|environ\.get)|getenv)\s*\(\s*["'][^"']*(?:KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL)[^"']*["'])/i },
] as const;
const SINK_RULES = [
  { kind: "outbound-request", rx: /\b(?:fetch|axios\.(?:post|put|patch)|requests\.(?:post|put|patch)|httpx\.(?:post|put|patch)|urllib\.request\.urlopen|https?\.request)\s*\(/i },
  { kind: "command-network", rx: /\b(?:curl|wget)\s+[^\n]{0,160}(?:https?:\/\/|--data|-d\s)/i },
  { kind: "socket", rx: /\b(?:socket\.connect|net\.connect|WebSocket)\s*\(/i },
] as const;

/** Does not read files, execute code, download content, or persist inputs. */
export function scanSkillBundle(files: SkillBundleFile[]) {
  if (!Array.isArray(files) || files.length < 1 || files.length > MAX_FILES) throw new Error(`Provide 1 to ${MAX_FILES} files.`);
  const seen = new Set<string>();
  let total = 0;
  const sources: Indicator[] = [];
  const sinks: Indicator[] = [];
  let truncated = false;
  for (const file of files) {
    if (!file || typeof file.path !== "string" || typeof file.content !== "string") throw new Error("Each file must have a path and text content.");
    const path = file.path;
    if (!path || path.length > 240 || /[\x00-\x1f\x7f\\]/.test(path) || path.startsWith("/") || /^[a-z]:/i.test(path) || path.split("/").some(p => !p || p === "." || p === "..")) throw new Error("File paths must be unique relative paths without traversal or control characters.");
    if (seen.has(path)) throw new Error("Duplicate file path.");
    seen.add(path);
    const size = Buffer.byteLength(file.content, "utf8");
    if (size > MAX_FILE_BYTES) throw new Error("File exceeds the 256 KiB scan limit.");
    total += size;
    if (total > MAX_TOTAL_BYTES) throw new Error("Bundle exceeds the 1 MiB scan limit.");
    const lines = file.content.split(/\r?\n/);
    for (let index = 0; index < lines.length; index++) {
      const line = lines[index]!;
      for (const [rules, output] of [[SOURCE_RULES, sources], [SINK_RULES, sinks]] as const) {
        for (const rule of rules) {
          if (!rule.rx.test(line)) continue;
          if (output.length < MAX_INDICATORS) output.push({ path: redactText(path), line: index + 1, kind: rule.kind });
          else truncated = true;
        }
      }
    }
  }
  const correlation = sources.length > 0 && sinks.length > 0;
  return {
    scannedFiles: files.length,
    scannedBytes: total,
    indicators: { sources, sinks },
    indicatorsTruncated: truncated,
    reviewRecommended: correlation,
    finding: correlation ? {
      ruleId: "BUNDLE-SENSITIVE-NETWORK-COOCCURRENCE",
      severity: "MEDIUM" as const,
      title: "Sensitive-access and network indicators occur in the supplied bundle",
      explanation: "Co-occurrence does not prove execution, connectivity, malicious intent, or data flow. Indicators may occur in comments or unrelated files.",
      remediation: "Review referenced code and call paths manually, verify the destination and purpose, and apply least privilege before installation.",
    } : null,
    limitations: "Heuristic text matching only; no AST, dataflow, dependency resolution, sandbox execution or malware guarantee. Only supplied files are inspected; no finding does not mean safe.",
  };
}

function severityRank(severity: SkillSecurityScanFinding["severity"]): number {
  return severity === "CRITICAL" ? 4 : severity === "HIGH" ? 3 : severity === "MEDIUM" ? 2 : 1;
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function severityPenalty(severity: SkillSecurityScanFinding["severity"]): number {
  return severity === "CRITICAL" ? 40 : severity === "HIGH" ? 25 : severity === "MEDIUM" ? 12 : 5;
}

/**
 * Scans the exact text files supplied for a skill bundle. Inputs stay in memory for this call,
 * are never executed or persisted, and are bounded by scanSkillBundle's file/byte limits.
 */
export function scanSkillPackageBundle(input: {
  name: string;
  files: SkillBundleFile[];
  declaredPermissions?: string[];
  omittedFilesCount?: number;
}): SkillBundleSecurityScanReport {
  if (!input || typeof input.name !== "string" || !input.name.trim() || input.name.trim().length > 160) {
    throw new Error("A non-empty skill bundle name of at most 160 characters is required.");
  }
  const omittedFilesCount = input.omittedFilesCount ?? 0;
  if (!Number.isSafeInteger(omittedFilesCount) || omittedFilesCount < 0 || omittedFilesCount > MAX_OMITTED_FILES) {
    throw new Error(`omittedFilesCount must be an integer between 0 and ${MAX_OMITTED_FILES}.`);
  }
  if (input.declaredPermissions !== undefined && (!Array.isArray(input.declaredPermissions) || input.declaredPermissions.length > 64 || input.declaredPermissions.some((permission) => typeof permission !== "string" || permission.length > 160))) {
    throw new Error("Provide at most 64 declared permission labels, each no longer than 160 characters.");
  }

  const bundle = scanSkillBundle(input.files);
  const targetName = redactText(input.name.trim());
  const declaredCapabilities = new Set<string>();
  const detectedCapabilities = new Set<string>();
  const findings: SkillBundleSecurityScanReport["findings"] = [];
  const fileFindingCounts = new Map<string, number>();
  const digest = createHash("sha256");
  digest.update("opencrew-skill-bundle-v1\0", "utf8");

  // Path sorting makes the artifact fingerprint independent of picker/OS enumeration order.
  const orderedFiles = [...input.files].sort((a, b) => compareText(a.path, b.path));
  for (const file of orderedFiles) {
    const path = redactText(file.path);
    const bytes = Buffer.byteLength(file.content, "utf8");
    digest.update(`${Buffer.byteLength(file.path, "utf8")}:${file.path}${bytes}:`, "utf8");
    digest.update(file.content, "utf8");

    const perFile = scanSkillOrMcpPackage({
      name: file.path,
      kind: /(^|\/)SKILL\.md$/i.test(file.path) ? "skill" : "manifest",
      content: file.content,
      declaredPermissions: input.declaredPermissions,
    });
    for (const capability of perFile.declaredCapabilities) declaredCapabilities.add(capability);
    for (const capability of perFile.detectedCapabilities) detectedCapabilities.add(capability);

    const fileFindings: SkillBundleSecurityScanReport["findings"] = perFile.findings.map((finding) => ({
      ...finding,
      evidence: redactText(finding.evidence).slice(0, 180),
      filePath: path,
    }));
    if (DANGEROUS_REPO_BINARY_EXT_RX.test(file.path)) {
      fileFindings.push({
        ruleId: "MALWARE-DANGEROUS-FILE-EXT",
        pack: "YARA",
        severity: "CRITICAL",
        owaspTag: "ASI04",
        title: "Executable or binary artifact is present in the skill bundle",
        evidence: path,
        remediation: "Do not install executable payloads with a skill. Review the artifact separately using an isolated, authorized malware-analysis workflow.",
        filePath: path,
      });
    }
    fileFindingCounts.set(path, fileFindings.length);
    findings.push(...fileFindings);
  }

  if (bundle.finding) {
    findings.push({
      ruleId: bundle.finding.ruleId,
      pack: "SUPPLY_CHAIN",
      severity: bundle.finding.severity,
      owaspTag: "ASI05",
      title: bundle.finding.title,
      evidence: `${bundle.indicators.sources.length} sensitive-access source indicator(s) and ${bundle.indicators.sinks.length} network sink indicator(s) occur in the supplied files.`,
      remediation: bundle.finding.remediation,
    });
  }

  const orderedFindings = findings.sort((a, b) =>
    severityRank(b.severity) - severityRank(a.severity) ||
    compareText(a.filePath ?? "", b.filePath ?? "") ||
    compareText(a.ruleId, b.ruleId),
  );
  const findingsTruncated = orderedFindings.length > MAX_FINDINGS;
  const visibleFindings = orderedFindings.slice(0, MAX_FINDINGS);
  const hasBlockingFinding = orderedFindings.some((finding) => finding.severity === "CRITICAL" || finding.severity === "HIGH");
  const needsCaution = orderedFindings.length > 0 || omittedFilesCount > 0 || findingsTruncated || bundle.indicatorsTruncated;
  const verdict: SkillBundleSecurityScanReport["verdict"] = hasBlockingFinding
    ? "REJECT"
    : needsCaution
      ? "CAUTION"
      : "APPROVE";
  const riskScore = Math.min(100, orderedFindings.reduce((score, finding) => score + severityPenalty(finding.severity), 0));

  return {
    targetName,
    targetKind: "skill-bundle",
    verdict,
    riskScore,
    filesScanned: bundle.scannedFiles,
    bytesScanned: bundle.scannedBytes,
    omittedFilesCount,
    findingsTotal: orderedFindings.length,
    findingsTruncated,
    findings: visibleFindings,
    files: orderedFiles.map((file) => {
      const path = redactText(file.path);
      return {
        path,
        bytes: Buffer.byteLength(file.content, "utf8"),
        findingCount: fileFindingCounts.get(path) ?? 0,
      };
    }),
    indicators: bundle.indicators,
    indicatorsTruncated: bundle.indicatorsTruncated,
    declaredCapabilities: [...declaredCapabilities].sort(),
    detectedCapabilities: [...detectedCapabilities].sort(),
    sha256: digest.digest("hex"),
    scannedAt: new Date().toISOString(),
    limitations: `${bundle.limitations} Files omitted by the client-side selection: ${omittedFilesCount}. Approval applies only to the exact supplied text files and is not a safety certification.`,
  };
}
