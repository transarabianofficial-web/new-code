import { tmpdir } from "node:os";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { defaultSecurityConfig, type DlpRedactionAction, type SecurityAuditEntry } from "@opencrew/contracts";
import {
  assertLoopbackControlPlaneUrl,
  resolveAgentControlToken,
  getSecurityToolingStatus,
  resolveRealPathInsideRoot,
  runSecurityRedTeamSuite,
  scanAndRedactDlp,
  scanAppSecOwasp,
  scanCodebaseIntegrityTrojans,
  scanPromptInjectionAndAiSafety,
  scanSkillOrMcpPackage,
  scanSkillBundle,
  scanSkillPackageBundle,
  scanWorkspaceSecrets,
  SecurityFirewallEngine,
  verifyAuditHashChain,
} from "@opencrew/core";

const explicitWorkspace = process.env.OPENCREW_WORKSPACE?.trim();
const workspacePath = explicitWorkspace || process.cwd();
const controlBaseUrl = assertLoopbackControlPlaneUrl(
  process.env.OPENCREW_BROWSER_URL ?? "http://127.0.0.1:4777",
);
const envToken = process.env.OPENCREW_BROWSER_TOKEN ?? "";
const agentId = process.env.OPENCREW_AGENT_ID ?? "";
let cachedToken: string | null = null;

async function resolveControlToken(): Promise<string | null> {
  if (cachedToken) return cachedToken;
  try {
    cachedToken = await resolveAgentControlToken({ token: envToken, agentId, dataDir: process.env.OPENCREW_DATA_DIR });
    return cachedToken;
  } catch {
    return null;
  }
}

async function resolveMcpRootDir(rawRootDir: unknown): Promise<string> {
  if (typeof rawRootDir !== "string" || !rawRootDir.trim()) {
    return workspacePath;
  }
  const candidate = rawRootDir.trim();
  if (explicitWorkspace) {
    return resolveRealPathInsideRoot(explicitWorkspace, candidate);
  }
  try {
    return await resolveRealPathInsideRoot(workspacePath, candidate);
  } catch {
    return resolveRealPathInsideRoot(tmpdir(), candidate);
  }
}

// Standalone fallback firewall when invoked outside a live OpenCrew server
const localAudit: SecurityAuditEntry[] = [];
const localTaints: any[] = [];
const localFirewall = new SecurityFirewallEngine({
  listAuditEntries: () => localAudit,
  appendAuditEntry: (e) => localAudit.push(e),
  listTaints: () => localTaints,
  upsertTaint: (t) => {
    const idx = localTaints.findIndex((x) => x.id === t.id);
    if (idx >= 0) localTaints[idx] = t;
    else localTaints.push(t);
  },
  getConfig: () => defaultSecurityConfig(),
});

const TOOLS = [
  {
    name: "sec_scan_skill_bundle",
    description: "Locally review up to 64 supplied text files for co-occurring sensitive-access and network indicators. Advisory heuristic only, not proof of data flow or safety; no files are read or executed.",
    inputSchema: {
      type: "object",
      properties: { files: { type: "array", minItems: 1, maxItems: 64, items: { type: "object", properties: { path: { type: "string", maxLength: 240 }, content: { type: "string" } }, required: ["path", "content"] } } },
      required: ["files"],
    },
  },
  {
    name: "sec_scan_skill_package",
    description: "Scan an explicitly supplied skill bundle using OpenCrew's bounded per-file static checks and sensitive-source/network-sink correlation. Accepts up to 64 UTF-8 text files, 256 KiB per file, 1 MiB total; never reads a target directory, executes files, fetches dependencies, or calls external analyzers. Reports omissions and heuristic limitations.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", minLength: 1, maxLength: 160 },
        files: { type: "array", minItems: 1, maxItems: 64, items: { type: "object", properties: { path: { type: "string", maxLength: 240 }, content: { type: "string", maxLength: 262144 } }, required: ["path", "content"] } },
        declaredPermissions: { type: "array", maxItems: 64, items: { type: "string", maxLength: 160 } },
        omittedFilesCount: { type: "integer", minimum: 0, maximum: 1000000 },
      },
      required: ["name", "files"],
    },
  },
  {
    name: "sec_scan_secrets",
    description:
      "Scan workspace code & configs for hardcoded API keys, private keys, JWT/Slack/GitHub/AWS tokens (AppSec Watchdog / Gitleaks compatible).",
    inputSchema: {
      type: "object",
      properties: { rootDir: { type: "string" } },
    },
  },
  {
    name: "sec_scan_integrity_trojans",
    description:
      "Detect untracked shadow files, typosquatted lookalike filenames, hidden npm install hooks, and covert webhook exfiltration (Codebase Integrity Guard).",
    inputSchema: {
      type: "object",
      properties: { rootDir: { type: "string" } },
    },
  },
  {
    name: "sec_scan_prompt_injection",
    description:
      "Audit prompts, chatbot templates, RAG text, or SKILL.md files for prompt injection, jailbreaks, invisible Unicode smuggling, and unsafe execution sinks (AI Prompt Shield).",
    inputSchema: {
      type: "object",
      properties: {
        content: { type: "string" },
        sourceName: { type: "string" },
      },
      required: ["content"],
    },
  },
  {
    name: "sec_scan_code_owasp",
    description:
      "Scan application source and Dockerfiles for OWASP Top 10 injection, DOM XSS sinks, and root container misconfigurations.",
    inputSchema: {
      type: "object",
      properties: { rootDir: { type: "string" } },
    },
  },
  {
    name: "sec_tooling_and_containment",
    description:
      "Check installed security CLIs (Trivy, Gitleaks, Nuclei, Wazuh, Nmap, Semgrep) and return Trivy MCP config, Git pre-commit hook, and defensive containment commands.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "sec_scan_skill_or_mcp",
    description:
      "OpenCrew's best-effort local heuristic pre-install check, informed by selected SkillSpector and Cisco AI Defense Skill Scanner concepts. Inspects skills or MCP tool schemas for undeclared capabilities, homoglyphs, bidi overrides, hidden comments, and suspicious behavior patterns; not equivalent to either upstream scanner and not a safety certification.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        kind: { type: "string", enum: ["skill", "mcp-server", "mcp-tools", "manifest"] },
        content: { type: "string" },
        declaredPermissions: { type: "array", items: { type: "string" } },
      },
      required: ["name", "content"],
    },
  },
  {
    name: "sec_firewall_evaluate",
    description:
      "Evaluate an agent tool call against OpenCrew's server-side MCP Firewall, IFC Taint Tracker, Policy Kernel, SSRF Egress Guard, and Presidio DLP. If connected-server authorization or transport fails, returns an error instead of substituting a local decision; without a configured agent control credential, standalone mode returns an explicitly marked local advisory result that is not enforcement.",
    inputSchema: {
      type: "object",
      properties: {
        agentId: { type: "string" },
        sessionId: { type: "string" },
        toolName: { type: "string" },
        arguments: { type: "object" },
        userGoal: { type: "string" },
      },
      required: ["toolName"],
    },
  },
  {
    name: "sec_redact_dlp",
    description:
      "Detect and redact PII & credentials (Luhn credit cards, SSN, IBAN, JWTs, API tokens) in untrusted inputs or outbound payloads (Microsoft Presidio model).",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string" },
        action: { type: "string", enum: ["log", "warn", "block", "redact"] },
      },
      required: ["text"],
    },
  },
  {
    name: "sec_verify_audit_chain",
    description:
      "Verify tamper-evident SHA-256 hash-chain integrity across the OpenCrew server audit log. Connected mode does not substitute the MCP process's local empty log if the server is unavailable; standalone mode is explicitly marked local.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "sec_run_red_team",
    description:
      "Execute the connected server's deterministic 12-probe OWASP Agentic/MCP adversarial suite. Requires the server's security-admin authorization; standalone mode is a local simulation and is explicitly marked as such.",
    inputSchema: { type: "object", properties: {} },
  },
];

const server = new Server(
  { name: "opencrew-security-guard", version: "0.2.0" },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args } = req.params;
  const a = (args ?? {}) as Record<string, unknown>;
  const rootDir = await resolveMcpRootDir(a.rootDir);
  let result: unknown;
  switch (name) {
    case "sec_scan_skill_bundle":
      result = scanSkillBundle(a.files as { path: string; content: string }[]);
      break;
    case "sec_scan_skill_package":
      result = scanSkillPackageBundle({
        name: String(a.name ?? ""),
        files: a.files as { path: string; content: string }[],
        declaredPermissions: Array.isArray(a.declaredPermissions) ? a.declaredPermissions.map(String) : undefined,
        omittedFilesCount: typeof a.omittedFilesCount === "number" ? a.omittedFilesCount : undefined,
      });
      break;
    case "sec_scan_secrets":
      result = await scanWorkspaceSecrets(rootDir);
      break;
    case "sec_scan_integrity_trojans":
      result = await scanCodebaseIntegrityTrojans(rootDir);
      break;
    case "sec_scan_prompt_injection":
      result = scanPromptInjectionAndAiSafety(
        String(a.content ?? ""),
        typeof a.sourceName === "string" ? a.sourceName : "input",
      );
      break;
    case "sec_scan_code_owasp":
      result = await scanAppSecOwasp(rootDir);
      break;
    case "sec_tooling_and_containment":
      result = getSecurityToolingStatus();
      break;
    case "sec_scan_skill_or_mcp":
      result = scanSkillOrMcpPackage({
        name: String(a.name ?? "package"),
        kind: (a.kind as "skill" | "mcp-server" | "mcp-tools" | "manifest") ?? "skill",
        content: String(a.content ?? ""),
        declaredPermissions: Array.isArray(a.declaredPermissions) ? a.declaredPermissions.map(String) : undefined,
      });
      break;
    case "sec_firewall_evaluate": {
      const evalInput = {
        agentId: typeof a.agentId === "string" ? a.agentId : process.env.OPENCREW_AGENT_ID || "agent_mcp",
        sessionId: typeof a.sessionId === "string" ? a.sessionId : undefined,
        toolName: String(a.toolName ?? ""),
        arguments: a.arguments ?? {},
        userGoal: typeof a.userGoal === "string" ? a.userGoal : undefined,
      };
      const tok = await resolveControlToken();
      if (!tok) {
        result = { ...localFirewall.evaluateToolCall(evalInput), source: "standalone-local-advisory" };
        break;
      }
      let resp: Response;
      try {
        resp = await fetch(`${controlBaseUrl}/api/security/firewall/evaluate`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${tok}` },
          body: JSON.stringify(evalInput),
        });
      } catch {
        throw new Error("Security control plane is unavailable; refusing to substitute a standalone firewall decision.");
      }
      if (!resp.ok) {
        const error = (await resp.json().catch(() => ({}))) as { error?: unknown };
        throw new Error(typeof error.error === "string" ? error.error : `Security firewall API ${resp.status}`);
      }
      result = await resp.json();
      break;
    }
    case "sec_redact_dlp":
      result = scanAndRedactDlp(
        String(a.text ?? ""),
        (typeof a.action === "string" ? a.action : "redact") as DlpRedactionAction,
      );
      break;
    case "sec_verify_audit_chain": {
      const tok = await resolveControlToken();
      if (!tok) {
        result = { ...verifyAuditHashChain(localAudit), source: "standalone-local" };
        break;
      }
      let resp: Response;
      try {
        resp = await fetch(`${controlBaseUrl}/api/security/audit/verify`, {
          method: "GET",
          headers: { authorization: `Bearer ${tok}` },
        });
      } catch {
        throw new Error("Security control plane is unavailable; the local audit log is not a substitute for the server audit chain.");
      }
      if (!resp.ok) {
        const error = (await resp.json().catch(() => ({}))) as { error?: unknown };
        throw new Error(typeof error.error === "string" ? error.error : `Security audit API ${resp.status}`);
      }
      result = await resp.json();
      break;
    }
    case "sec_run_red_team": {
      const tok = await resolveControlToken();
      if (!tok) {
        result = { ...runSecurityRedTeamSuite(), source: "standalone-local" };
        break;
      }
      let resp: Response;
      try {
        resp = await fetch(`${controlBaseUrl}/api/security/redteam`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${tok}` },
          body: JSON.stringify({}),
        });
      } catch {
        throw new Error("Security control plane is unavailable; refusing to substitute a local red-team run.");
      }
      if (!resp.ok) {
        const error = (await resp.json().catch(() => ({}))) as { error?: unknown };
        throw new Error(typeof error.error === "string" ? error.error : `Security red-team API ${resp.status}`);
      }
      result = await resp.json();
      break;
    }
    default:
      throw new Error(`Unknown security tool: ${name}`);
  }
  return {
    content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
  };
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
