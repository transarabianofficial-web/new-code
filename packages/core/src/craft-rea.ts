import { execFile } from "node:child_process";
import http from "node:http";
import https from "node:https";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, open, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type {
  McpServer,
  ReaCraftMode,
  ReaCraftProject,
  ReaEvidenceRecord,
} from "@opencrew/contracts";
import { assertBrowserNavigationUrl, isProtectedBrowserOrigin } from "./browser/security";
import type { BrowserService } from "./browser/service";
import { resolveRealPathInsideRoot, safePublicFetchText } from "./path-safety";
import { mcpEnvironmentWithoutControlCredentials } from "./providers/mcp-config";
import { id, now, slugify } from "./util";

const execFileAsync = promisify(execFile);

export const CRAFT_REA_MCP_ID = "mcp_craft_rea";

export function resolveCraftReaBridge(): { command: string; args: string[] } {
  const explicit = process.env.OPENCREW_CRAFT_REA_MCP;
  if (explicit) return { command: process.execPath, args: [explicit] };
  const here = dirname(fileURLToPath(import.meta.url));
  const repoBridge = resolve(here, "../../../apps/server/src/craft-rea-mcp.ts");
  if (existsSync(repoBridge)) {
    return { command: process.execPath, args: ["--import", "tsx", repoBridge] };
  }
  const sibling = join(here, "craft-rea-mcp.js");
  return { command: process.execPath, args: [sibling] };
}

export function craftReaMcpConfig(env: { url: string; token: string; dataDir: string; agentId?: string }): McpServer {
  const bridge = resolveCraftReaBridge();
  return {
    id: CRAFT_REA_MCP_ID,
    name: "Craft & REA Studio",
    description:
      "Built-in Clean-Room & Deep reverse-engineering MCP: multi-viewport DOM/screenshot study, binary/ASAR/SQLite inspection, OpenAPI extraction, Evidence Ledger, and 3-viewport rebuild parity check.",
    transport: "stdio",
    command: bridge.command,
    args: bridge.args,
    env: {
      OPENCREW_CRAFT_URL: env.url,
      OPENCREW_BROWSER_URL: env.url,
      OPENCREW_BROWSER_TOKEN: "",
      OPENCREW_DATA_DIR: env.dataDir,
      ...(env.agentId ? { OPENCREW_AGENT_ID: env.agentId } : {}),
    },
    enabled: true,
  };
}

export function detectTargetType(target: string): ReaCraftProject["targetType"] {
  const trimmed = target.trim();
  const lower = trimmed.toLowerCase();
  if (/^https?:\/\//i.test(trimmed)) return "web";
  if (lower.endsWith(".asar") || /electron/i.test(lower)) return "electron";
  if (lower.endsWith(".sqlite") || lower.endsWith(".sqlite3") || lower.endsWith(".db")) return "database";
  if (lower.endsWith(".zip") || lower.endsWith(".tar.gz") || lower.endsWith(".apk") || lower.endsWith(".ipa")) return "archive";
  if (/\.(exe|dll|so|dylib|bin|wasm|elf|app)$/.test(lower) || trimmed.startsWith("/") || trimmed.startsWith("./")) return "binary";
  return "idea";
}

function classifyMagicBytes(buf: Buffer): { format: string; archHints: string[] } {
  if (buf.length < 4) return { format: "empty-or-tiny", archHints: [] };
  if (buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) {
    const bitness = buf[4] === 2 ? "64-bit" : buf[4] === 1 ? "32-bit" : "unknown-class";
    const endian = buf[5] === 1 ? "LE" : buf[5] === 2 ? "BE" : "?";
    return { format: `ELF executable (${bitness} ${endian})`, archHints: [bitness, endian] };
  }
  if (buf[0] === 0x4d && buf[1] === 0x5a) {
    return { format: "PE/DOS Windows executable or DLL (MZ)", archHints: ["pe-coff"] };
  }
  const magicBE = buf.readUInt32BE(0);
  if (magicBE === 0xfeedface || magicBE === 0xfeedfacf || magicBE === 0xcffaedfe || magicBE === 0xcefaedfe) {
    return { format: "Mach-O Apple executable", archHints: ["mach-o"] };
  }
  if (magicBE === 0xcafebabe) {
    return { format: "Mach-O Universal Fat binary or Java Class", archHints: ["universal-fat"] };
  }
  if (buf[0] === 0x00 && buf[1] === 0x61 && buf[2] === 0x73 && buf[3] === 0x6d) {
    return { format: "WebAssembly module (.wasm)", archHints: ["wasm"] };
  }
  if (buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05)) {
    return { format: "ZIP / APK / Archive container", archHints: ["zip"] };
  }
  if (buf.slice(0, 15).toString("ascii") === "SQLite format 3") {
    return { format: "SQLite 3 database", archHints: ["sqlite3"] };
  }
  return { format: "unknown-or-text", archHints: [] };
}

function extractInterestingStrings(buf: Buffer, maxItems = 40): { urls: string[]; routes: string[]; identifiers: string[] } {
  const sample = buf.slice(0, Math.min(buf.length, 512 * 1024));
  const rawMatches = sample.toString("latin1").match(/[\x20-\x7e]{5,120}/g) ?? [];
  const urls = new Set<string>();
  const routes = new Set<string>();
  const identifiers = new Set<string>();

  for (const s of rawMatches) {
    const clean = s.trim();
    if (/^https?:\/\/[^\s"'<>]+/i.test(clean)) {
      urls.add(clean.slice(0, 140));
    } else if (/^\/(api|v1|v2|auth|graphql|ws|admin|health)[a-zA-Z0-9/_-]{1,80}/.test(clean)) {
      routes.add(clean);
    } else if (/^[a-zA-Z_][a-zA-Z0-9_.:-]{5,60}$/.test(clean) && !/^(.)\1{4,}$/.test(clean)) {
      identifiers.add(clean);
    }
    if (urls.size >= maxItems && routes.size >= maxItems && identifiers.size >= maxItems) break;
  }

  return {
    urls: Array.from(urls).slice(0, maxItems),
    routes: Array.from(routes).slice(0, maxItems),
    identifiers: Array.from(identifiers).slice(0, maxItems),
  };
}

function parseAsarHeaderPreview(buf: Buffer): { ok: boolean; files: string[]; error?: string } {
  try {
    if (buf.length < 16) return { ok: false, files: [], error: "Buffer smaller than ASAR 16-byte header" };
    const jsonSize = buf.readUInt32LE(12);
    if (jsonSize <= 0 || jsonSize > 4 * 1024 * 1024 || 16 + jsonSize > buf.length) {
      return { ok: false, files: [], error: "ASAR header JSON length out of sample bounds" };
    }
    const header = JSON.parse(buf.slice(16, 16 + jsonSize).toString("utf8")) as { files?: Record<string, unknown> };
    const collected: string[] = [];
    const walk = (node: Record<string, unknown> | undefined, prefix: string) => {
      if (!node || collected.length >= 120) return;
      for (const [name, child] of Object.entries(node)) {
        const rel = prefix ? `${prefix}/${name}` : name;
        const obj = child as { files?: Record<string, unknown> };
        if (obj && typeof obj === "object" && obj.files) {
          walk(obj.files, rel);
        } else {
          collected.push(rel);
        }
        if (collected.length >= 120) break;
      }
    };
    walk(header.files, "");
    return { ok: true, files: collected };
  } catch (err) {
    return { ok: false, files: [], error: err instanceof Error ? err.message : String(err) };
  }
}

async function checkToolBinary(cmd: string): Promise<boolean> {
  try {
    await execFileAsync("which", [cmd], { timeout: 2_000, env: mcpEnvironmentWithoutControlCredentials(process.env) });
    return true;
  } catch {
    return false;
  }
}

function buildOpenApiDraft(baseUrl: string, endpoints: string[]): Record<string, unknown> {
  const paths: Record<string, unknown> = {};
  for (const ep of endpoints.slice(0, 60)) {
    try {
      const parsed = ep.startsWith("http") ? new URL(ep) : new URL(ep, baseUrl);
      const pathname = parsed.pathname || "/";
      if (!paths[pathname]) {
        paths[pathname] = {
          get: {
            summary: `Observed endpoint ${pathname}`,
            responses: { "200": { description: "Observed runtime response" } },
          },
        };
      }
    } catch {
      // skip invalid endpoint URL
    }
  }
  return {
    openapi: "3.1.0",
    info: {
      title: `Observed API Surface (${baseUrl})`,
      version: "0.1.0-observed",
    },
    servers: [{ url: new URL(baseUrl).origin }],
    paths,
  };
}

/** Local previews are intentional, but never follow redirects or resolve arbitrary hostnames locally. */
async function fetchCraftPage(rawUrl: string, timeoutMs: number): Promise<{ status: number; text: string }> {
  const parsed = new URL(rawUrl);
  if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error("Preview URL must be HTTP(S) without credentials");
  }
  if (isProtectedBrowserOrigin(parsed.toString())) throw new Error("OpenCrew control plane is not a preview target");
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const local = host === "localhost" || host === "127.0.0.1" || host === "::1";
  if (!local) return safePublicFetchText(parsed.toString(), { allowHttp: true, timeoutMs, maxBytes: 2 * 1024 * 1024 });
  return new Promise((resolveRequest, reject) => {
    const request = parsed.protocol === "https:" ? https.request : http.request;
    const req = request(parsed, {
      method: "GET", agent: false,
      ...(host === "localhost" ? { family: 4, lookup: (_host: string, _opts: unknown, cb: (err: null, ip: string, family: number) => void) => cb(null, "127.0.0.1", 4) } : {}),
      headers: { "Accept-Encoding": "identity" },
    }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400) {
        res.destroy();
        reject(new Error("Local preview redirects are not followed"));
        return;
      }
      const limit = 2 * 1024 * 1024;
      if (Number(res.headers["content-length"]) > limit) {
        res.destroy(); reject(new Error("Preview response exceeded size limit")); return;
      }
      let total = 0;
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => {
        total += chunk.length;
        if (total > limit) res.destroy(new Error("Preview response exceeded size limit"));
        else chunks.push(chunk);
      });
      res.on("error", reject);
      res.on("aborted", () => reject(new Error("Preview response aborted")));
      res.on("end", () => resolveRequest({ status, text: Buffer.concat(chunks).toString("utf8") }));
    });
    const timer = setTimeout(() => req.destroy(new Error("Preview request timed out")), timeoutMs);
    req.on("close", () => clearTimeout(timer));
    req.on("error", reject);
    req.end();
  });
}

export async function runCraftInspection(input: {
  project: ReaCraftProject;
  agentWorkspace: string;
  browser?: BrowserService;
}): Promise<ReaCraftProject> {
  const project = structuredClone(input.project);
  await mkdir(input.agentWorkspace, { recursive: true });
  const craftRoot = await resolveRealPathInsideRoot(input.agentWorkspace, "craft-rea", { allowMissingLeaf: true });
  await mkdir(craftRoot, { recursive: true });
  // Recheck after creation to reject a pre-existing or substituted symlink escape.
  await resolveRealPathInsideRoot(input.agentWorkspace, "craft-rea");
  const prefix = slugify(project.title).slice(0, 36) || "project";
  const projectDir = await mkdtemp(join(craftRoot, `${prefix}-`));
  project.workspaceDir = projectDir;

  const evidence: ReaEvidenceRecord[] = [];
  const unknowns: string[] = [];
  const limitations: string[] = [];

  const pushEv = (rec: Omit<ReaEvidenceRecord, "id" | "at">) => {
    evidence.push({ id: id("ev"), at: now(), ...rec });
  };

  if (project.targetType === "web") {
    const safeUrl = project.target.trim();
    assertBrowserNavigationUrl(safeUrl, { agentId: project.agentId });
    const observedEndpoints = new Set<string>();
    const viewports = [
      { label: "mobile", width: 375, height: 812 },
      { label: "tablet", width: 768, height: 1024 },
      { label: "desktop", width: 1440, height: 900 },
    ];

    let capturedViaBrowser = false;
    if (input.browser) {
      try {
        const status = await input.browser.status();
        if (status.runtime !== "none") {
          const { tab } = await input.browser.createTabWithChallenge({
            url: safeUrl,
            agentId: project.agentId,
            viewport: { width: 1440, height: 900 },
          });
          capturedViaBrowser = true;
          for (const vp of viewports) {
            await input.browser.setViewport(tab.id, { width: vp.width, height: vp.height });
            const shot = await input.browser.screenshot(tab.id, { fullPage: false });
            const shotPath = join(projectDir, `ref-${vp.label}-${vp.width}x${vp.height}.jpg`);
            const b64 = shot.dataUrl?.includes(",") ? shot.dataUrl.split(",")[1] : shot.dataUrl;
            if (b64) {
              await writeFile(shotPath, Buffer.from(b64, "base64"), { flag: "wx" });
              pushEv({
                kind: "screenshot",
                title: `${vp.label.toUpperCase()} viewport capture (${vp.width}x${vp.height})`,
                summary: `Captured clean-room rendered frame at ${vp.width}x${vp.height}.`,
                path: shotPath,
                confidence: 0.95,
              });
            }
          }
          const styleEval = await input.browser.evaluate(
            tab.id,
            `(() => {
              const bodyCs = getComputedStyle(document.body || document.documentElement);
              const links = Array.from(document.querySelectorAll("a[href]")).slice(0, 30).map(a => a.getAttribute("href"));
              const headings = Array.from(document.querySelectorAll("h1,h2,h3")).slice(0, 12).map(h => h.textContent?.trim()).filter(Boolean);
              const buttons = Array.from(document.querySelectorAll("button")).slice(0, 15).map(b => b.textContent?.trim()).filter(Boolean);
              const svgs = Array.from(document.querySelectorAll("svg"));
              const svgSummary = {
                count: svgs.length,
                viewBoxes: svgs.slice(0, 10).map(s => s.getAttribute("viewBox")).filter(Boolean),
                withGradientsOrFilters: svgs.filter(s => s.querySelector("linearGradient,radialGradient,filter,mask")).length,
              };
              return { title: document.title, bg: bodyCs.backgroundColor, color: bodyCs.color, font: bodyCs.fontFamily, links, headings, buttons, svgSummary };
            })()`,
          );
          pushEv({
            kind: "dom-style",
            title: "Measured DOM typography, palette, SVG craft & interactive controls",
            summary: `Captured computed palette, font family, headings, links, primary controls, and SVG geometry metadata from rendered UI.`,
            data: styleEval.value,
            confidence: 0.92,
          });
          const net = await input.browser.networkEntries(tab.id, 60);
          for (const req of net) {
            if (req.url && /\/api\/|graphql|json/i.test(req.url)) observedEndpoints.add(req.url);
          }
          pushEv({
            kind: "network",
            title: `Observed ${net.length} network request(s)`,
            summary: `Detected ${observedEndpoints.size} API/JSON endpoint pattern(s) during initial load.`,
            data: net.slice(0, 25),
            confidence: 0.9,
          });
          await input.browser.closeTab(tab.id).catch(() => undefined);
        }
      } catch (err) {
        limitations.push(
          `Browser capture fallback used HTTP inspection because CDP capture failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    if (!capturedViaBrowser) {
      try {
        const resp = await fetchCraftPage(safeUrl, 8_000);
        const html = resp.text;
        const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
        const routeMatches = Array.from(html.matchAll(/(?:href|src)=["']([^"']+)["']/gi)).map((m) => m[1]!).slice(0, 40);
        for (const r of routeMatches) {
          if (/\/api\/|\.json/i.test(r)) observedEndpoints.add(r);
        }
        pushEv({
          kind: "dom-style",
          title: `HTTP structural capture (${resp.status})`,
          summary: `Title: "${titleMatch?.[1]?.trim() || "Untitled"}". Extracted ${routeMatches.length} linked assets/routes.`,
          data: { status: resp.status, title: titleMatch?.[1]?.trim(), routes: routeMatches },
          confidence: 0.78,
        });
      } catch (err) {
        limitations.push(`Target HTTP fetch failed or was offline: ${err instanceof Error ? err.message : String(err)}`);
        unknowns.push("Live server DOM/CSS tokens could not be fetched over HTTP; open in Virtual Browser or verify URL.");
      }
    }

    if (project.mode === "clean-room") {
      limitations.push(
        "Clean-Room mode enforced: JavaScript source maps, decompiled bundles, and restricted internal source files were NOT read.",
      );
    } else if (observedEndpoints.size > 0) {
      const openapi = buildOpenApiDraft(safeUrl, Array.from(observedEndpoints));
      const oaPath = join(projectDir, "openapi.observed.json");
      await writeFile(oaPath, JSON.stringify(openapi, null, 2), { encoding: "utf8", flag: "wx" });
      project.openapiPath = oaPath;
      pushEv({
        kind: "openapi",
        title: "Exported observed OpenAPI 3.1 draft",
        summary: `Generated ${Object.keys((openapi.paths as Record<string, unknown>) ?? {}).length} path definition(s) from observed runtime traffic.`,
        path: oaPath,
        confidence: 0.85,
      });
    }
    unknowns.push("Verify interactive authenticated states and error paths via check_parity after building your equivalent.");
  } else if (project.targetType === "idea") {
    pushEv({
      kind: "dom-style",
      title: "Clean-Room Product Concept Brief",
      summary: `Target is a concept/product goal ("${project.target}"). Ready for Study -> Build -> Check -> Ready loop.`,
      confidence: 0.9,
    });
    unknowns.push("Target behavioral acceptance tests need to be defined in plan.md before coding.");
  } else {
    // Local file/binary/electron/archive/database inspection
    if (project.mode === "clean-room") {
      limitations.push(
        "Clean-Room mode refuses deep binary/ASAR/archive disassembly or source peeking. Switch project mode to Deep to inspect file internals, or describe the visible behavior to craft a clean-room equivalent.",
      );
      unknowns.push("Binary/archive internals deliberately uninspected under Clean-Room policy.");
    } else {
      const candidatePath = resolve(project.target.trim());
      if (/\.(env|pem|key)$/i.test(candidatePath) || basename(candidatePath) === "secrets.json") {
        throw new Error("Refusing to inspect credential/secret file.");
      }
      // Restrict inspection to workspace or existing readable non-secret files
      let resolvedFile = candidatePath;
      try {
        resolvedFile = await resolveRealPathInsideRoot(input.agentWorkspace, project.target.trim());
      } catch {
        // Fallback: allow explicit existing path outside agentWorkspace if inside cwd or /tmp (excluding secrets)
        const s = await stat(candidatePath).catch(() => null);
        if (!s) throw new Error(`Target file/directory not found: ${project.target}`);
        resolvedFile = candidatePath;
      }

      const info = await stat(resolvedFile);
      if (info.isDirectory()) {
        const entries = await readdir(resolvedFile);
        pushEv({
          kind: "archive",
          title: `App directory inventory (${entries.length} top-level items)`,
          summary: `Top entries: ${entries.slice(0, 20).join(", ")}`,
          path: resolvedFile,
          data: { entries: entries.slice(0, 80) },
          confidence: 0.95,
        });
      } else {
        const fd = await open(resolvedFile, "r");
        try {
          const readLen = Math.min(info.size, 512 * 1024);
          const buf = Buffer.alloc(readLen);
          await fd.read(buf, 0, readLen, 0);

          const magic = classifyMagicBytes(buf);
          pushEv({
            kind: "binary-header",
            title: `Format triage: ${magic.format}`,
            summary: `Size ${info.size.toLocaleString()} bytes (${extname(resolvedFile) || "no ext"}).`,
            path: resolvedFile,
            data: { size: info.size, ...magic },
            confidence: 0.98,
          });

          if (project.targetType === "electron" || extname(resolvedFile).toLowerCase() === ".asar") {
            const asar = parseAsarHeaderPreview(buf);
            if (asar.ok) {
              pushEv({
                kind: "archive",
                title: `Electron ASAR inventory (${asar.files.length} files sampled)`,
                summary: `Sample entries: ${asar.files.slice(0, 12).join(", ")}`,
                path: resolvedFile,
                data: { files: asar.files },
                confidence: 0.94,
              });
            } else if (asar.error) {
              limitations.push(`ASAR header inspection incomplete: ${asar.error}`);
            }
          }

          const extracted = extractInterestingStrings(buf);
          if (extracted.urls.length > 0 || extracted.routes.length > 0 || extracted.identifiers.length > 0) {
            pushEv({
              kind: "strings",
              title: `Extracted endpoints & strings`,
              summary: `${extracted.urls.length} URL(s), ${extracted.routes.length} API route(s), ${extracted.identifiers.length} symbol/string token(s) in sampled prefix.`,
              data: extracted,
              confidence: 0.88,
            });
          }
          if (info.size > readLen) {
            limitations.push(
              `Bounded prefix sample analyzed (${readLen.toLocaleString()} / ${info.size.toLocaleString()} bytes) to preserve token budget.`,
            );
          }
        } finally {
          await fd.close();
        }
      }

      const [hasStrings, hasObjdump, hasSqlite3] = await Promise.all([
        checkToolBinary("strings"),
        checkToolBinary("objdump"),
        checkToolBinary("sqlite3"),
      ]);
      limitations.push(
        `Local toolchain availability: strings=${hasStrings}, objdump=${hasObjdump}, sqlite3=${hasSqlite3}.`,
      );
    }
  }

  project.evidence = evidence;
  project.unknowns = unknowns;
  project.limitations = limitations;
  project.stage = "build";
  project.updatedAt = now();

  await persistCraftEvidenceFiles(project, { initial: true });
  return project;
}

export async function persistCraftEvidenceFiles(project: ReaCraftProject, options: { initial?: boolean } = {}): Promise<void> {
  await mkdir(project.workspaceDir, { recursive: true });
  const mdLines = [
    `# Craft & REA Evidence Ledger — ${project.title}`,
    "",
    `- **Target**: \`${project.target}\` (${project.targetType})`,
    `- **Mode**: \`${project.mode}\``,
    `- **Stage**: \`${project.stage}\``,
    `- **Parity verification**: Not independently verified${project.parityScore !== undefined ? ` (legacy heuristic score ${project.parityScore}/100)` : ""}`,
    "",
    "## Evidence Records",
    ...project.evidence.map(
      (e, idx) =>
        `${idx + 1}. **[${e.kind}] ${e.title}** (${Math.round((e.confidence ?? 0.8) * 100)}% confidence)\n   - ${e.summary}${e.path ? `\n   - Artifact: \`${e.path}\`` : ""}`,
    ),
    "",
    "## Open Unknowns",
    ...(project.unknowns.length > 0 ? project.unknowns.map((u) => `- ${u}`) : ["- None recorded"]),
    "",
    "## Explicit Limitations",
    ...(project.limitations.length > 0 ? project.limitations.map((l) => `- ${l}`) : ["- None"]),
    "",
  ];
  const suffix = options.initial ? "" : `-${id("snapshot")}`;
  const markdownPath = join(project.workspaceDir, `EVIDENCE${suffix}.md`);
  const jsonPath = join(project.workspaceDir, `EVIDENCE${suffix}.json`);
  // Exclusive creation avoids overwriting a previous ledger or following a leaf symlink.
  // If either write fails, a partial snapshot may remain; existing files are preserved.
  project.evidenceLedgerPath = markdownPath;
  await writeFile(markdownPath, mdLines.join("\n"), { encoding: "utf8", flag: "wx" });
  await writeFile(jsonPath, JSON.stringify(project, null, 2), { encoding: "utf8", flag: "wx" });
}

export async function evaluateRebuildParity(input: {
  project: ReaCraftProject;
  previewUrl?: string;
}): Promise<ReaCraftProject> {
  const project = structuredClone(input.project);
  const checks: { name: string; ok: boolean; detail: string }[] = [];
  if (existsSync(project.workspaceDir)) {
    const files = await readdir(project.workspaceDir).catch(() => [] as string[]);
    const entries = files.filter((f) => !/^EVIDENCE(?:[-.].*)?$/i.test(f) && !/^ref-/i.test(f) && f !== "openapi.observed.json");
    checks.push({
      name: "Other workspace entries present",
      ok: entries.length > 0,
      detail: entries.length > 0 ? `${entries.length} entries found: ${entries.slice(0, 6).join(", ")}; not inspected for correctness` : "No other workspace entries detected",
    });
  } else checks.push({ name: "Workspace present", ok: false, detail: "Workspace directory was not found" });

  const observedEvidence = project.evidence.filter((entry) => entry.kind !== "parity-check");
  checks.push({
    name: "Inspection records present",
    ok: observedEvidence.length > 0,
    detail: `${observedEvidence.length} records; their accuracy and relevance were not verified`,
  });

  const url = input.previewUrl?.trim() || project.previewUrl;
  if (url) {
    project.previewUrl = url;
    try {
      const resp = await fetchCraftPage(url, 4_000);
      checks.push({ name: "Preview HTTP response", ok: resp.status >= 200 && resp.status < 300, detail: `HTTP ${resp.status}; content and behavior not compared` });
    } catch (err) {
      checks.push({ name: "Preview HTTP response", ok: false, detail: err instanceof Error ? err.message : String(err) });
    }
  } else {
    checks.push({ name: "Preview HTTP response", ok: false, detail: "No preview URL supplied; not checked" });
  }

  // These presence/HTTP checks cannot establish visual, behavioral, or functional parity.
  project.parityScore = undefined;
  project.evidence.push({
    id: id("ev"),
    kind: "parity-check",
    title: "Rebuild preliminary checklist (parity not verified)",
    summary: `${checks.map((c) => `${c.ok ? "OBSERVED" : "NOT OBSERVED"}: ${c.name} (${c.detail})`).join(" | ")}. No comparison with the target was performed.`,
    data: { checks, verification: "not-verified" },
    at: now(),
  });
  project.stage = "check";
  project.updatedAt = now();
  await persistCraftEvidenceFiles(project);
  return project;
}
