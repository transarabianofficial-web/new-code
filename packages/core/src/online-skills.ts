import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { basename, extname, join } from "node:path";
import { promisify } from "node:util";
import type { Skill, SkillFileAttachment } from "@opencrew/contracts";
import { dataPaths } from "./paths";
import { secureRoot } from "./secure-fs";
import { normalizeSkillFormat, parseSkillFromUploadedFile } from "./skill-files";
import { id, now } from "./util";

const execFileAsync = promisify(execFile);

const ALLOWED_HOSTS = new Set([
  "github.com",
  "api.github.com",
  "raw.githubusercontent.com",
  "gitlab.com",
]);
const MAX_REMOTE_SKILL_BYTES = 2 * 1024 * 1024;
const MAX_REMOTE_METADATA_BYTES = 4 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const SKILL_TEXT_EXTENSIONS = new Set([".md", ".markdown", ".mdx", ".txt"]);

interface ResolvedRemoteFile {
  filename: string;
  content: string;
  sourceUrl: string;
}

function assertAllowedUrl(rawUrl: string): URL {
  if (rawUrl.trim().length > 2_048) throw new Error("URL is too long.");
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Invalid URL format. Provide an https://github.com or https://gitlab.com URL.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("Only https:// GitHub or GitLab URLs are supported.");
  }
  if (parsed.username || parsed.password || (parsed.port && parsed.port !== "443")) {
    throw new Error("Credentials and non-standard ports are not allowed in skill source URLs.");
  }
  if (!ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(`Unsupported host "${parsed.hostname}". Allowed hosts: github.com, api.github.com, raw.githubusercontent.com, gitlab.com.`);
  }
  return parsed;
}

function sourceLink(rawUrl: string): string {
  const parsed = assertAllowedUrl(rawUrl);
  parsed.username = "";
  parsed.password = "";
  parsed.search = "";
  parsed.hash = "";
  return parsed.toString();
}

function assertSkillTextPath(path: string): void {
  const extension = extname(path).toLowerCase();
  if (!SKILL_TEXT_EXTENSIONS.has(extension)) {
    throw new Error("Remote skill imports must point to a Markdown or plain-text skill file.");
  }
}

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    await response.body?.cancel();
    throw new Error(`Remote response exceeds the ${maxBytes}-byte import limit.`);
  }
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      total += chunk.length;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error(`Remote response exceeds the ${maxBytes}-byte import limit.`);
      }
      chunks.push(chunk);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  }
  return Buffer.concat(chunks, total).toString("utf8");
}

function isRedirectStatus(status: number): boolean {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}

function isCurlSizeLimitError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as { code?: unknown }).code;
  return code === 63 || code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER";
}

async function fetchWithCurl(
  url: URL,
  accept: string,
  maxBytes: number,
  originalError: unknown,
  maxRedirects: number,
): Promise<{ ok: boolean; status: number; text: string }> {
  let current = url;
  for (let redirects = 0; redirects <= maxRedirects; redirects++) {
    // A per-request marker makes the body/metadata boundary unambiguous even when the body has newlines.
    const metadataMarker = `\n__OPENCREW_CURL_META_${randomUUID()}__`;
    let stdout: string;
    try {
      ({ stdout } = await execFileAsync(
        "curl",
        [
          "-sS",
          "--proto",
          "=https",
          "--max-time",
          "15",
          "--max-filesize",
          String(maxBytes),
          "-w",
          `${metadataMarker}%{http_code}\n%{redirect_url}`,
          "-H",
          "User-Agent: OpenCrew-Studio/0.1",
          "-H",
          `Accept: ${accept}`,
          current.toString(),
        ],
        { maxBuffer: maxBytes + 65_536 },
      ));
    } catch (error) {
      if (isCurlSizeLimitError(error)) {
        throw new Error(`Remote response exceeds the ${maxBytes}-byte import limit.`);
      }
      throw originalError;
    }

    const metadataIndex = stdout.lastIndexOf(metadataMarker);
    if (metadataIndex < 0) throw new Error("Could not parse the remote response from curl.");
    const metadata = stdout.slice(metadataIndex + metadataMarker.length);
    const statusEnd = metadata.indexOf("\n");
    const statusText = (statusEnd >= 0 ? metadata.slice(0, statusEnd) : metadata).trim();
    if (!/^\d{3}$/.test(statusText)) throw new Error("Could not parse the HTTP status from curl.");
    const redirectUrl = statusEnd >= 0 ? metadata.slice(statusEnd + 1).trim() : "";
    const responseText = stdout.slice(0, metadataIndex);
    if (Buffer.byteLength(responseText, "utf8") > maxBytes) {
      throw new Error(`Remote response exceeds the ${maxBytes}-byte import limit.`);
    }
    const status = Number(statusText);
    if (isRedirectStatus(status)) {
      if (!redirectUrl || redirects === maxRedirects) {
        throw new Error("Remote skill source redirected too many times or omitted its redirect target.");
      }
      current = assertAllowedUrl(new URL(redirectUrl, current).toString());
      continue;
    }
    return { ok: status >= 200 && status < 300, status, text: responseText };
  }
  throw new Error("Remote skill source redirected too many times.");
}

async function fetchText(
  rawUrl: string,
  accept = "text/plain, text/markdown, application/json",
  maxBytes = MAX_REMOTE_SKILL_BYTES,
): Promise<{ ok: boolean; status: number; text: string }> {
  let current = assertAllowedUrl(rawUrl);
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
    let response: Response;
    try {
      response = await fetch(current, {
        headers: {
          "User-Agent": "OpenCrew-Studio/0.1",
          Accept: accept,
        },
        redirect: "manual",
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      return fetchWithCurl(current, accept, maxBytes, error, MAX_REDIRECTS - redirects);
    }
    if (isRedirectStatus(response.status)) {
      const location = response.headers.get("location");
      if (!location || redirects === MAX_REDIRECTS) throw new Error("Remote skill source redirected too many times or omitted its redirect target.");
      await response.body?.cancel().catch(() => undefined);
      current = assertAllowedUrl(new URL(location, current).toString());
      continue;
    }
    const responseText = await readBoundedText(response, maxBytes);
    return { ok: response.ok, status: response.status, text: responseText };
  }
  throw new Error("Remote skill source redirected too many times.");
}

/**
 * Fetches one or more SKILL.md / Markdown skill files from a GitHub or GitLab repo or blob URL.
 */
export async function fetchOnlineSkillsFromUrl(rawUrl: string, limit = 6): Promise<ResolvedRemoteFile[]> {
  const url = assertAllowedUrl(rawUrl);
  // Skill URLs are public source locators; query strings and fragments are not needed to resolve them and may carry tokens.
  url.search = "";
  url.hash = "";
  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);
  const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.min(24, Math.floor(limit))) : 6;

  // 1. Direct GitHub blob or tree URL: https://github.com/<owner>/<repo>/blob/<ref>/<path...>
  if (host === "github.com" && segments.length >= 2) {
    const owner = segments[0]!;
    const repo = segments[1]!.replace(/\.git$/, "");
    if (segments[2] === "blob" && segments.length >= 5) {
      const ref = segments[3]!;
      const filePath = segments.slice(4).join("/");
      assertSkillTextPath(filePath);
      const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${filePath.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(ref)}`;
      const res = await fetchText(apiUrl, "application/vnd.github.raw+json");
      if (!res.ok) throw new Error(`GitHub returned HTTP ${res.status} for ${filePath}`);
      if (!res.text.trim()) throw new Error(`The remote skill file ${filePath} is empty.`);
      return [{ filename: basename(filePath) || "SKILL.md", content: res.text, sourceUrl: sourceLink(url.toString()) }];
    }

    // Repository root or subdirectory tree -> discover SKILL.md files via GitHub Git Trees API
    const subpathPrefix =
      segments[2] === "tree" && segments.length >= 5
        ? segments.slice(4).join("/").replace(/\/+$/, "")
        : "";
    const branchRef = segments[2] === "tree" && segments[3] ? segments[3] : "HEAD";
    const treeUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(branchRef)}?recursive=1`;
    const treeRes = await fetchText(treeUrl, "application/vnd.github+json", MAX_REMOTE_METADATA_BYTES);
    if (!treeRes.ok) {
      throw new Error(`Could not list files in ${owner}/${repo} (HTTP ${treeRes.status}).`);
    }
    const parsedTree = JSON.parse(treeRes.text) as { tree?: { path?: string; type?: string }[] };
    const allBlobs = (parsedTree.tree ?? [])
      .filter((entry) => entry.type === "blob" && typeof entry.path === "string")
      .map((entry) => entry.path as string)
      .filter((p) => !subpathPrefix || p.startsWith(subpathPrefix + "/") || p === subpathPrefix);

    const skillFiles = allBlobs
      .filter((p) => /(?:^|\/)SKILL\.md$/i.test(p))
      .slice(0, safeLimit);
    const mdCandidates =
      skillFiles.length > 0
        ? skillFiles
        : allBlobs
            .filter((p) => /\.md$/i.test(p) && !/^(README|CHANGELOG|LICENSE|CONTRIBUTING)\.md$/i.test(basename(p)))
            .slice(0, safeLimit);
    const fallbackTargets = mdCandidates.length > 0 ? mdCandidates : allBlobs.filter((p) => /^README\.md$/i.test(p)).slice(0, 1);

    if (fallbackTargets.length === 0) {
      throw new Error(`No SKILL.md or Markdown skill files found in ${owner}/${repo}.`);
    }

    const out: ResolvedRemoteFile[] = [];
    for (const filePath of fallbackTargets) {
      const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${filePath.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(branchRef)}`;
      const res = await fetchText(apiUrl, "application/vnd.github.raw+json");
      if (!res.ok || !res.text.trim()) continue;
      const folderTag = filePath.includes("/") ? basename(filePath.slice(0, filePath.lastIndexOf("/"))) : repo;
      const base = basename(filePath);
      const niceName = /^SKILL\.md$/i.test(base) && folderTag ? `${folderTag}-SKILL.md` : base;
      out.push({
        filename: niceName,
        content: res.text,
        sourceUrl: sourceLink(`https://github.com/${owner}/${repo}/blob/${branchRef}/${filePath}`),
      });
    }
    if (out.length === 0) throw new Error(`Failed to fetch skill content from ${owner}/${repo}.`);
    return out;
  }

  // 2. GitLab blob URL: https://gitlab.com/<group>/<repo>/-/blob/<ref>/<path>
  if (host === "gitlab.com" && segments.length >= 2) {
    const dashIndex = segments.indexOf("-");
    if (dashIndex >= 2 && (segments[dashIndex + 1] === "blob" || segments[dashIndex + 1] === "raw")) {
      const projectPath = segments.slice(0, dashIndex).join("/");
      const ref = segments[dashIndex + 2] ?? "main";
      const filePath = segments.slice(dashIndex + 3).join("/");
      assertSkillTextPath(filePath);
      const rawEndpoint = `https://gitlab.com/${projectPath}/-/raw/${encodeURIComponent(ref)}/${filePath}`;
      const res = await fetchText(rawEndpoint);
      if (!res.ok) throw new Error(`GitLab returned HTTP ${res.status} for ${filePath}`);
      if (!res.text.trim()) throw new Error(`The remote skill file ${filePath} is empty.`);
      return [{ filename: basename(filePath) || "SKILL.md", content: res.text, sourceUrl: sourceLink(url.toString()) }];
    }
    const projectPath = segments.slice(0, 2).join("/");
    const fallbackRaw = `https://gitlab.com/${projectPath}/-/raw/main/SKILL.md`;
    const res = await fetchText(fallbackRaw);
    if (!res.ok) throw new Error(`Could not find SKILL.md in GitLab repo ${projectPath} (HTTP ${res.status}).`);
    return [{ filename: `${segments[1]}-SKILL.md`, content: res.text, sourceUrl: fallbackRaw }];
  }

  // 3. Direct raw URL (raw.githubusercontent.com or api.github.com)
  const direct = await fetchText(url.toString(), "application/vnd.github.raw+json, text/plain");
  if (!direct.ok) throw new Error(`Remote fetch returned HTTP ${direct.status}`);
  const name = basename(url.pathname) || "SKILL.md";
  assertSkillTextPath(name);
  if (!direct.text.trim()) throw new Error("The remote skill file is empty.");
  return [{ filename: name, content: direct.text, sourceUrl: sourceLink(url.toString()) }];
}

/**
 * Persists downloaded Markdown skill files into skillFilesDir and returns ready-to-save Skill records.
 */
export async function importSkillsFromUrl(options: {
  url: string;
  category?: Skill["category"];
  limit?: number;
}): Promise<{ skills: Skill[]; sourceUrl: string }> {
  const remoteFiles = await fetchOnlineSkillsFromUrl(options.url, options.limit ?? 6);
  const publicSourceUrl = sourceLink(options.url);
  const dataRoot = dataPaths().root;
  const dir = join(dataRoot, "skill-files");
  const dataFs = secureRoot(dataRoot);
  await dataFs.mkdir("skill-files");

  const skills: Skill[] = [];
  for (const file of remoteFiles) {
    const buf = Buffer.from(file.content, "utf8");
    if (buf.length === 0 || buf.length > MAX_REMOTE_SKILL_BYTES) {
      throw new Error(`Remote skill file must be between 1 byte and ${MAX_REMOTE_SKILL_BYTES} bytes.`);
    }
    const fileId = id("sfile");
    const cleanName = file.filename.replace(/[^\w.\-]+/g, "_") || "SKILL.md";
    const storedName = `${fileId}-${cleanName}`;
    const storedPath = join(dir, storedName);
    await dataFs.writeFile(join("skill-files", storedName), buf, { exclusive: true, mode: 0o600 });

    const retrievedAt = now();
    const format = normalizeSkillFormat(cleanName, "text/markdown");
    const mime = format === "txt" ? "text/plain" : "text/markdown";
    const attachment: SkillFileAttachment = {
      id: fileId,
      name: cleanName,
      format,
      mime,
      size: buf.length,
      url: `/api/skills/files/${encodeURIComponent(storedName)}`,
      path: storedPath,
      sourceUrl: sourceLink(file.sourceUrl),
      retrievedAt,
      addedAt: retrievedAt,
    };
    const parsed = parseSkillFromUploadedFile({
      filename: cleanName,
      mime,
      buf,
      categoryHint: options.category,
    });
    const tags = Array.from(new Set([...(parsed.tags ?? []), "online-import"]));
    skills.push({
      ...parsed,
      description: parsed.description || `Imported from ${sourceLink(file.sourceUrl)}`,
      tags,
      files: [attachment],
    });
  }
  return { skills, sourceUrl: publicSourceUrl };
}
