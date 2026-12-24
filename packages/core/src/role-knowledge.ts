import { execFile } from "node:child_process";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import type { Skill, SkillFileAttachment } from "@opencrew/contracts";
import { ACCOUNTING_APPROVED_KNOWLEDGE_HOSTS } from "./accounting-roles";
import { DATA_APPROVED_KNOWLEDGE_HOSTS } from "./data-roles";
import { DESIGN_APPROVED_KNOWLEDGE_HOSTS } from "./design-roles";
import { ALL_APPROVED_KNOWLEDGE_HOSTS } from "./engineering-roles";
import { SOCIAL_MARKETING_APPROVED_KNOWLEDGE_HOSTS } from "./social-marketing-roles";
import { dataPaths } from "./paths";
import { secureRoot } from "./secure-fs";
import { id, now, slugify } from "./util";

const execFileAsync = promisify(execFile);

export interface FetchedKnowledgeResult {
  title: string;
  sourceUrl: string;
  markdown: string;
  excerpt: string;
  attachment: SkillFileAttachment;
}

function assertApprovedKnowledgeUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Invalid URL format. Provide a valid https:// knowledge site URL.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("Only https:// knowledge URLs are supported.");
  }
  const host = parsed.hostname.toLowerCase();
  const combinedHosts = new Set([
    ...ALL_APPROVED_KNOWLEDGE_HOSTS,
    ...DATA_APPROVED_KNOWLEDGE_HOSTS,
    ...ACCOUNTING_APPROVED_KNOWLEDGE_HOSTS,
    ...DESIGN_APPROVED_KNOWLEDGE_HOSTS,
    ...SOCIAL_MARKETING_APPROVED_KNOWLEDGE_HOSTS,
  ]);
  const isApproved =
    combinedHosts.has(host) ||
    Array.from(combinedHosts).some((allowed) => host.endsWith(`.${allowed}`));
  if (!isApproved) {
    throw new Error(
      `Host "${host}" is not in the approved engineering knowledge site allowlist (llms.txt docs, GitHub raw/roadmaps, W3Schools, Tpoint Tech, GeeksforGeeks, MDN, OWASP, etc.).`,
    );
  }
  return parsed;
}

async function fetchKnowledgeText(
  url: string,
  accept = "text/markdown, text/plain, text/html, application/json",
): Promise<{ ok: boolean; status: number; contentType: string; text: string }> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "OpenCrew-KnowledgeAgent/0.1",
        Accept: accept,
      },
      signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text();
    return {
      ok: res.ok,
      status: res.status,
      contentType: res.headers.get("content-type") ?? "",
      text,
    };
  } catch (err) {
    try {
      const { stdout } = await execFileAsync(
        "curl",
        ["-sS", "-L", "--max-time", "15", "-w", "\n%{http_code}", "-H", "User-Agent: OpenCrew-KnowledgeAgent/0.1", "-H", `Accept: ${accept}`, url],
        { maxBuffer: 6 * 1024 * 1024 },
      );
      const lastNl = stdout.lastIndexOf("\n");
      const status = lastNl >= 0 ? Number(stdout.slice(lastNl + 1).trim()) : 200;
      const text = lastNl >= 0 ? stdout.slice(0, lastNl) : stdout;
      return { ok: status >= 200 && status < 300, status, contentType: "", text };
    } catch {
      const host = (() => {
        try {
          return new URL(url).hostname;
        } catch {
          return url;
        }
      })();
      throw new Error(
        `Could not reach ${host} from this sandbox network (open the URL in browser or retry when outbound host access is enabled).`,
      );
    }
  }
}

function htmlToReadableMarkdown(html: string, fallbackTitle: string): { title: string; body: string } {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = (titleMatch?.[1] ?? fallbackTitle).replace(/\s+/g, " ").trim();
  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<nav[\s\S]*?<\/nav>/gi, "")
    .replace(/<footer[\s\S]*?<\/footer>/gi, "")
    .replace(/<\/(p|div|li|tr|h1|h2|h3|h4|h5|h6|pre|section|article|blockquote)>/gi, "\n")
    .replace(/<(h1|h2|h3)[^>]*>/gi, "\n## ")
    .replace(/<(li)[^>]*>/gi, "\n- ")
    .replace(/<code[^>]*>/gi, "`")
    .replace(/<\/code>/gi, "`")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { title, body: stripped };
}

async function resolveGitHubDirectoryOrFile(parsed: URL): Promise<{ title: string; body: string; sourceUrl: string }> {
  const segs = parsed.pathname.split("/").filter(Boolean);
  if (segs.length < 2) throw new Error("Provide a valid GitHub repository, tree, or file URL.");
  const owner = segs[0]!;
  const repo = segs[1]!.replace(/\.git$/, "");

  if (segs[2] === "blob" && segs.length >= 5) {
    const ref = segs[3]!;
    const filePath = segs.slice(4).join("/");
    const encodedPath = filePath.split("/").map(encodeURIComponent).join("/");
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`;
    let res = await fetchKnowledgeText(apiUrl, "application/vnd.github.raw+json");
    if (res.status === 404) {
      const defaultBranchUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`;
      res = await fetchKnowledgeText(defaultBranchUrl, "application/vnd.github.raw+json");
    }
    if (!res.ok) throw new Error(`GitHub returned HTTP ${res.status} for ${filePath}`);
    return { title: basename(filePath), body: res.text, sourceUrl: parsed.toString() };
  }

  if (segs[2] === "tree" && segs.length >= 4) {
    const ref = segs[3]!;
    const subPath = segs.slice(4).join("/");
    const encodedPath = subPath.split("/").map(encodeURIComponent).join("/");
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`;
    let res = await fetchKnowledgeText(apiUrl, "application/vnd.github+json");
    if (res.status === 404 && subPath) {
      const defaultBranchUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`;
      res = await fetchKnowledgeText(defaultBranchUrl, "application/vnd.github+json");
    }
    if (!res.ok) throw new Error(`GitHub returned HTTP ${res.status} for ${subPath}`);
    const entries = JSON.parse(res.text) as { name: string; path: string; type: string; url?: string; download_url?: string }[];
    if (Array.isArray(entries)) {
      const mdEntries = entries.filter((e) => e.type === "file" && /\.(md|mdx|rst|txt)$/i.test(e.name)).slice(0, 8);
      const sections: string[] = [`# ${owner}/${repo} — ${subPath || ref}`, ""];
      if (mdEntries.length === 0) {
        sections.push("Files/Directories:", ...entries.slice(0, 40).map((e) => `- \`${e.path}\` (${e.type})`));
      } else {
        for (const item of mdEntries) {
          const itemApiUrl =
            item.url ||
            `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${item.path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(ref)}`;
          const raw = await fetchKnowledgeText(itemApiUrl, "application/vnd.github.raw+json").catch(() =>
            item.download_url ? fetchKnowledgeText(item.download_url, "text/plain") : null,
          );
          if (raw?.ok) {
            sections.push(`## ${item.name}`, "", raw.text.slice(0, 8_000).trim(), "");
          }
        }
      }
      return {
        title: `${owner}/${repo} (${subPath || ref})`,
        body: sections.join("\n"),
        sourceUrl: parsed.toString(),
      };
    }
  }

  // Repo root README fallback
  const readmeUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme`;
  const res = await fetchKnowledgeText(readmeUrl, "application/vnd.github.raw+json");
  if (!res.ok) throw new Error(`GitHub returned HTTP ${res.status} for ${owner}/${repo}`);
  return { title: `${owner}/${repo}`, body: res.text, sourceUrl: parsed.toString() };
}

/**
 * Fetches knowledge on demand from an approved site URL (llms.txt, raw GitHub Markdown,
 * roadmap.sh, W3Schools, Tpoint Tech, GeeksforGeeks, MDN, OWASP, etc.), saves it as a
 * cached Markdown reference in <dataDir>/skill-files/knowledge/, and attaches it to the skill.
 */
export async function fetchAndAttachRoleKnowledge(input: {
  skill: Skill;
  url: string;
}): Promise<FetchedKnowledgeResult> {
  const parsed = assertApprovedKnowledgeUrl(input.url);
  const host = parsed.hostname.toLowerCase();

  let title = `${parsed.hostname}${parsed.pathname === "/" ? "" : parsed.pathname}`;
  let body = "";
  let sourceUrl = parsed.toString();

  if (host === "github.com") {
    const resolved = await resolveGitHubDirectoryOrFile(parsed);
    title = resolved.title;
    body = resolved.body;
    sourceUrl = resolved.sourceUrl;
  } else if (host === "raw.githubusercontent.com") {
    const segs = parsed.pathname.split("/").filter(Boolean);
    if (segs.length >= 4) {
      const [owner, repo, ref, ...rest] = segs;
      const ghUrl = new URL(
        `https://github.com/${encodeURIComponent(owner!)}/${encodeURIComponent(repo!)}/blob/${encodeURIComponent(ref!)}/${rest.join("/")}`,
      );
      const resolved = await resolveGitHubDirectoryOrFile(ghUrl);
      title = resolved.title;
      body = resolved.body;
      sourceUrl = parsed.toString();
    } else {
      const res = await fetchKnowledgeText(parsed.toString());
      if (!res.ok) throw new Error(`Site returned HTTP ${res.status} for ${parsed.toString()}`);
      body = res.text;
    }
  } else {
    const res = await fetchKnowledgeText(parsed.toString());
    if (!res.ok) {
      throw new Error(`Site returned HTTP ${res.status} for ${parsed.toString()}`);
    }
    const looksHtml =
      res.contentType.toLowerCase().includes("text/html") ||
      /^\s*<!doctype\s+html/i.test(res.text) ||
      /<html[\s>]/i.test(res.text.slice(0, 500));
    if (looksHtml) {
      const converted = htmlToReadableMarkdown(res.text, title);
      title = converted.title;
      body = converted.body;
    } else {
      body = res.text;
    }
  }

  const trimmedBody = body.trim().slice(0, 120_000);
  if (!trimmedBody) {
    throw new Error(`No readable knowledge content returned from ${sourceUrl}`);
  }

  const dataRoot = dataPaths().root;
  const dir = join(dataRoot, "skill-files");
  const dataFs = secureRoot(dataRoot);
  await dataFs.mkdir("skill-files");
  const nameSlug = slugify(title).slice(0, 48) || "knowledge";
  const fileName = `knowledge-${nameSlug}.md`;
  const skillKey = input.skill.id.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 120) || "skill";
  const storedName = `${skillKey}-${fileName}`;
  const storedPath = join(dir, storedName);

  const markdown = [
    "---",
    `title: ${title}`,
    `source: ${sourceUrl}`,
    `skill: ${input.skill.id}`,
    `fetchedAt: ${now()}`,
    "---",
    "",
    `# ${title}`,
    `Source: ${sourceUrl}`,
    "",
    trimmedBody,
  ].join("\n");

  await dataFs.writeFile(join("skill-files", storedName), markdown, { mode: 0o644 });

  const attachment: SkillFileAttachment = {
    id: id("sfile"),
    name: fileName,
    format: "md",
    mime: "text/markdown",
    size: Buffer.byteLength(markdown, "utf8"),
    url: `/api/skills/files/${encodeURIComponent(storedName)}`,
    path: storedPath,
    addedAt: now(),
  };

  return {
    title,
    sourceUrl,
    markdown,
    excerpt: trimmedBody.replace(/\s+/g, " ").slice(0, 220),
    attachment,
  };
}
