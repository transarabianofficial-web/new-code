import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import type { Skill, SkillFileAttachment } from "@opencrew/contracts";
import { dataPaths } from "./paths";
import { parseSkillFromUploadedFile } from "./skill-files";
import { id, now } from "./util";

const execFileAsync = promisify(execFile);

const ALLOWED_HOSTS = new Set([
  "github.com",
  "api.github.com",
  "raw.githubusercontent.com",
  "gitlab.com",
]);

interface ResolvedRemoteFile {
  filename: string;
  content: string;
  sourceUrl: string;
}

function assertAllowedUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Invalid URL format. Provide an https://github.com or https://gitlab.com URL.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("Only https:// GitHub or GitLab URLs are supported.");
  }
  if (!ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(`Unsupported host "${parsed.hostname}". Allowed hosts: github.com, api.github.com, raw.githubusercontent.com, gitlab.com.`);
  }
  return parsed;
}

async function fetchText(url: string, accept = "text/plain, text/markdown, application/json"): Promise<{ ok: boolean; status: number; text: string }> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "OpenCrew-Studio/0.1",
        Accept: accept,
      },
      signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text();
    return { ok: res.ok, status: res.status, text };
  } catch (err) {
    // Some corporate/sandbox proxies inject an OS-trusted root CA that Node's bundled certs lack;
    // fall back cleanly to OS curl (strictly validating system CAs) for our already-allowlisted URL.
    const { stdout } = await execFileAsync(
      "curl",
      ["-sS", "-L", "--max-time", "15", "-w", "\n%{http_code}", "-H", "User-Agent: OpenCrew-Studio/0.1", "-H", `Accept: ${accept}`, url],
      { maxBuffer: 4 * 1024 * 1024 },
    ).catch(() => {
      throw err;
    });
    const lastNl = stdout.lastIndexOf("\n");
    const status = lastNl >= 0 ? Number(stdout.slice(lastNl + 1).trim()) : 200;
    const text = lastNl >= 0 ? stdout.slice(0, lastNl) : stdout;
    return { ok: status >= 200 && status < 300, status, text };
  }
}

/**
 * Fetches one or more SKILL.md / Markdown skill files from a GitHub or GitLab repo or blob URL.
 */
export async function fetchOnlineSkillsFromUrl(rawUrl: string, limit = 6): Promise<ResolvedRemoteFile[]> {
  const url = assertAllowedUrl(rawUrl);
  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);

  // 1. Direct GitHub blob or tree URL: https://github.com/<owner>/<repo>/blob/<ref>/<path...>
  if (host === "github.com" && segments.length >= 2) {
    const owner = segments[0]!;
    const repo = segments[1]!.replace(/\.git$/, "");
    if (segments[2] === "blob" && segments.length >= 5) {
      const ref = segments[3]!;
      const filePath = segments.slice(4).join("/");
      const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${filePath.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(ref)}`;
      const res = await fetchText(apiUrl, "application/vnd.github.raw+json");
      if (!res.ok) throw new Error(`GitHub returned HTTP ${res.status} for ${filePath}`);
      return [{ filename: basename(filePath) || "SKILL.md", content: res.text, sourceUrl: url.toString() }];
    }

    // Repository root or subdirectory tree -> discover SKILL.md files via GitHub Git Trees API
    const subpathPrefix =
      segments[2] === "tree" && segments.length >= 5
        ? segments.slice(4).join("/").replace(/\/+$/, "")
        : "";
    const branchRef = segments[2] === "tree" && segments[3] ? segments[3] : "HEAD";
    const treeUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(branchRef)}?recursive=1`;
    const treeRes = await fetchText(treeUrl, "application/vnd.github+json");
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
      .slice(0, limit);
    const mdCandidates =
      skillFiles.length > 0
        ? skillFiles
        : allBlobs
            .filter((p) => /\.md$/i.test(p) && !/^(README|CHANGELOG|LICENSE|CONTRIBUTING)\.md$/i.test(basename(p)))
            .slice(0, limit);
    const fallbackTargets = mdCandidates.length > 0 ? mdCandidates : allBlobs.filter((p) => /^README\.md$/i.test(p)).slice(0, 1);

    if (fallbackTargets.length === 0) {
      throw new Error(`No SKILL.md or Markdown skill files found in ${owner}/${repo}.`);
    }

    const out: ResolvedRemoteFile[] = [];
    for (const filePath of fallbackTargets) {
      const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${filePath.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(branchRef)}`;
      const res = await fetchText(apiUrl, "application/vnd.github.raw+json");
      if (!res.ok) continue;
      const folderTag = filePath.includes("/") ? basename(filePath.slice(0, filePath.lastIndexOf("/"))) : repo;
      const base = basename(filePath);
      const niceName = /^SKILL\.md$/i.test(base) && folderTag ? `${folderTag}-SKILL.md` : base;
      out.push({
        filename: niceName,
        content: res.text,
        sourceUrl: `https://github.com/${owner}/${repo}/blob/${branchRef}/${filePath}`,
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
      const rawEndpoint = `https://gitlab.com/${projectPath}/-/raw/${encodeURIComponent(ref)}/${filePath}`;
      const res = await fetchText(rawEndpoint);
      if (!res.ok) throw new Error(`GitLab returned HTTP ${res.status} for ${filePath}`);
      return [{ filename: basename(filePath) || "SKILL.md", content: res.text, sourceUrl: url.toString() }];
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
  return [{ filename: name.endsWith(".md") ? name : `${name}.md`, content: direct.text, sourceUrl: url.toString() }];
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
  const dir = join(dataPaths().root, "skill-files");
  await mkdir(dir, { recursive: true });

  const skills: Skill[] = [];
  for (const file of remoteFiles) {
    const buf = Buffer.from(file.content, "utf8");
    const fileId = id("sfile");
    const cleanName = file.filename.replace(/[^\w.\-]+/g, "_") || "SKILL.md";
    const storedName = `${fileId}-${cleanName}`;
    const storedPath = join(dir, storedName);
    await writeFile(storedPath, buf);

    const attachment: SkillFileAttachment = {
      id: fileId,
      name: cleanName,
      format: "md",
      mime: "text/markdown",
      size: buf.length,
      url: `/api/skills/files/${encodeURIComponent(storedName)}`,
      path: storedPath,
      addedAt: now(),
    };
    const parsed = parseSkillFromUploadedFile({
      filename: cleanName,
      mime: "text/markdown",
      buf,
      categoryHint: options.category,
    });
    const tags = Array.from(new Set([...(parsed.tags ?? []), "online-import"]));
    skills.push({
      ...parsed,
      description: parsed.description || `Imported from ${file.sourceUrl}`,
      tags,
      files: [attachment],
    });
  }
  return { skills, sourceUrl: options.url };
}
