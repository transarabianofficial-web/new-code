import { mkdir, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import type { Skill, SkillFileAttachment, SkillSecurityScanReport } from "@opencrew/contracts";
import { ACCOUNTING_APPROVED_KNOWLEDGE_HOSTS } from "./accounting-roles";
import { DATA_APPROVED_KNOWLEDGE_HOSTS } from "./data-roles";
import { DESIGN_APPROVED_KNOWLEDGE_HOSTS } from "./design-roles";
import { ALL_APPROVED_KNOWLEDGE_HOSTS } from "./engineering-roles";
import { resolveRealPathInsideRoot, safePublicFetchText } from "./path-safety";
import { scanExternalRepoImport } from "./security-scanner";
import { SOCIAL_MARKETING_APPROVED_KNOWLEDGE_HOSTS } from "./social-marketing-roles";
import { dataPaths } from "./paths";
import { id, now, slugify } from "./util";

export interface FetchedKnowledgeResult {
  title: string;
  sourceUrl: string;
  markdown: string;
  excerpt: string;
  attachment: SkillFileAttachment;
  securityReport: SkillSecurityScanReport;
}

const COMBINED_KNOWLEDGE_HOSTS = new Set([
  ...ALL_APPROVED_KNOWLEDGE_HOSTS,
  ...DATA_APPROVED_KNOWLEDGE_HOSTS,
  ...ACCOUNTING_APPROVED_KNOWLEDGE_HOSTS,
  ...DESIGN_APPROVED_KNOWLEDGE_HOSTS,
  ...SOCIAL_MARKETING_APPROVED_KNOWLEDGE_HOSTS,
  "glama.ai",
  "www.stackone.com",
  "api.github.com",
  "raw.githubusercontent.com",
]);
const COMBINED_KNOWLEDGE_SUFFIXES = Array.from(COMBINED_KNOWLEDGE_HOSTS);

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
  if (parsed.username || parsed.password || (parsed.port && parsed.port !== "443")) {
    throw new Error("Knowledge URLs with embedded credentials or non-standard ports are not supported.");
  }
  const host = parsed.hostname.toLowerCase();
  const isApproved =
    COMBINED_KNOWLEDGE_HOSTS.has(host) ||
    COMBINED_KNOWLEDGE_SUFFIXES.some((allowed) => host.endsWith(`.${allowed}`));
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
    const res = await safePublicFetchText(url, {
      allowlistHosts: COMBINED_KNOWLEDGE_HOSTS,
      allowlistSuffixes: COMBINED_KNOWLEDGE_SUFFIXES,
      accept,
      userAgent: "OpenCrew-KnowledgeAgent/0.1",
      maxBytes: 6 * 1024 * 1024,
      maxRedirects: 4,
      timeoutMs: 15_000,
    });
    return {
      ok: res.ok,
      status: res.status,
      contentType: res.contentType,
      text: res.text,
    };
  } catch (err) {
    if (err instanceof Error && /blocked|allowlist|private|redirect|exceeded|credentials|port|scheme/i.test(err.message)) {
      throw err;
    }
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
  enforceSecurity?: boolean;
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

  const nameSlug = slugify(title).slice(0, 48) || "knowledge";
  const fileName = `knowledge-${nameSlug}.md`;
  const check = scanExternalRepoImport({
    filename: fileName,
    sourceUrl,
    buffer: Buffer.from(trimmedBody, "utf8"),
    textContent: trimmedBody,
  });
  if (input.enforceSecurity !== false && check.blocked) {
    throw new Error(`Security Scanner blocked external GitHub/knowledge import from ${sourceUrl} before disk write: ${check.summary}`);
  }

  const dir = join(dataPaths().root, "skill-files");
  await mkdir(dir, { recursive: true });
  const safeSkillId = input.skill.id.replace(/[^a-zA-Z0-9._-]/g, "_") || "skill";
  const storedName = `${safeSkillId}-${fileName}`;
  const storedPath = await resolveRealPathInsideRoot(dir, storedName, { allowMissingLeaf: true });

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

  await writeFile(storedPath, markdown, "utf8");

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
    securityReport: check.report,
  };
}
