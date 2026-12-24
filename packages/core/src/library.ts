import { basename, dirname, extname, join, resolve } from "node:path";
import type { LibraryCategory, LibraryFile, LibraryListing } from "@opencrew/contracts";
import type { AgentRuntime } from "./runtime";
import type { Store } from "./store";
import { secureRoot } from "./secure-fs";

const SYSTEM_INSTRUCTION_FILES = new Set(["AGENTS.md", "CLAUDE.md", "GEMINI.md"]);

const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp", ".ico"]);
const SPREADSHEET_EXTS = new Set([".xlsx", ".xls", ".csv", ".tsv", ".ods", ".numbers"]);
const DOCUMENT_EXTS = new Set([".pdf", ".doc", ".docx", ".md", ".txt", ".rtf", ".odt"]);
const CODE_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".py", ".go", ".rs", ".json", ".yaml", ".yml", ".html", ".css", ".sh"]);
const MEDIA_EXTS = new Set([".mp4", ".webm", ".mov", ".mp3", ".wav", ".ogg", ".m4a", ".flac"]);

const MIME_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".csv": "text/csv",
  ".md": "text/markdown",
  ".txt": "text/plain",
  ".json": "application/json",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
};

export function classifyExtension(ext: string): LibraryCategory {
  const lower = ext.toLowerCase();
  if (IMAGE_EXTS.has(lower)) return "image";
  if (SPREADSHEET_EXTS.has(lower)) return "spreadsheet";
  if (DOCUMENT_EXTS.has(lower)) return "document";
  if (CODE_EXTS.has(lower)) return "code";
  if (MEDIA_EXTS.has(lower)) return "media";
  return "other";
}

export async function listLibraryFiles(
  store: Store,
  runtime: AgentRuntime,
  options: { category?: string; agentId?: string; query?: string } = {},
): Promise<LibraryListing> {
  const files: LibraryFile[] = [];
  const seenKeys = new Set<string>();
  const recentCutoff = Date.now() - 7 * 86_400_000;

  for (const agent of store.agents) {
    const root = runtime.workspaceFor(agent);
    const workspaceName = basename(root);
    if (!workspaceName || workspaceName === "." || workspaceName === "..") continue;
    try {
      const workspaceFs = secureRoot(dirname(root));
      const metadata = await workspaceFs.stat(workspaceName);
      if ((metadata.mode & 0o170000) !== 0o040000) continue;
      await walkWorkspace(workspaceFs, workspaceName, async (rel, name, size, mtime) => {
        if (!rel || name === agent.instructionFile || (rel === name && SYSTEM_INSTRUCTION_FILES.has(name))) return;
        // Skill Factory attachments are managed provenance assets, not generated files in the general Library.
        if (rel === "skill-files" || rel.startsWith("skill-files/") || rel.startsWith("skill-files\\")) return;
        const ext = extname(name).toLowerCase();
        const category = classifyExtension(ext);
        const parts = rel.split("/");
        const folder = parts.length > 1 ? parts.slice(0, -1).join("/") : "";
        const key = `${agent.id}:${rel}`;
        if (seenKeys.has(key)) return;
        seenKeys.add(key);
        files.push({
          id: `lib_${Buffer.from(key).toString("base64url").slice(0, 20)}`,
          name,
          path: rel,
          agentId: agent.id,
          agentName: agent.name,
          agentAvatar: agent.avatar,
          agentColor: agent.color,
          category,
          ext: ext.replace(/^\./, "").toUpperCase() || "FILE",
          mime: MIME_BY_EXT[ext] ?? "application/octet-stream",
          size,
          modifiedAt: mtime.toISOString(),
          folder,
          source: "workspace",
          previewUrl: `/api/files?agentId=${encodeURIComponent(agent.id)}&path=${encodeURIComponent(rel)}`,
        });
      });
    } catch {
      continue;
    }
  }

  for (const msg of store.messages) {
    if (!msg.attachments || msg.attachments.length === 0) continue;
    const conv = store.conversation(msg.conversationId);
    const agent = store.agent(msg.authorId) ?? (conv?.agentIds[0] ? store.agent(conv.agentIds[0]) : undefined);
    if (!agent) continue;
    for (const att of msg.attachments) {
      const ext = extname(att.name).toLowerCase();
      const key = `${agent.id}:att:${att.id}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      files.push({
        id: `lib_${att.id}`,
        name: att.name,
        path: att.path ?? att.url ?? att.name,
        agentId: agent.id,
        agentName: agent.name,
        agentAvatar: agent.avatar,
        agentColor: agent.color,
        category: classifyExtension(ext),
        ext: ext.replace(/^\./, "").toUpperCase() || "FILE",
        mime: att.mime ?? MIME_BY_EXT[ext] ?? "application/octet-stream",
        size: att.size ?? 0,
        modifiedAt: msg.createdAt,
        folder: "Attachments",
        source: "attachment",
        previewUrl: att.url,
      });
    }
  }

  files.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));

  const counts = {
    all: files.length,
    recent: files.filter((f) => Date.parse(f.modifiedAt) >= recentCutoff).length,
    unfoldered: files.filter((f) => !f.folder).length,
    image: files.filter((f) => f.category === "image").length,
    document: files.filter((f) => f.category === "document").length,
    spreadsheet: files.filter((f) => f.category === "spreadsheet").length,
    code: files.filter((f) => f.category === "code").length,
    media: files.filter((f) => f.category === "media").length,
    other: files.filter((f) => f.category === "other").length,
  };

  const agentCounts = new Map<string, number>();
  for (const f of files) {
    agentCounts.set(f.agentId, (agentCounts.get(f.agentId) ?? 0) + 1);
  }
  const byAgent = store.agents.map((a) => ({
    agentId: a.id,
    name: a.name,
    avatar: a.avatar,
    color: a.color,
    count: agentCounts.get(a.id) ?? 0,
  }));

  const q = options.query?.trim().toLowerCase() ?? "";
  const filtered = files.filter((f) => {
    if (options.agentId && f.agentId !== options.agentId) return false;
    if (options.category && options.category !== "all") {
      if (options.category === "recent") {
        if (Date.parse(f.modifiedAt) < recentCutoff) return false;
      } else if (options.category === "unfoldered") {
        if (f.folder) return false;
      } else if (f.category !== options.category) {
        return false;
      }
    }
    if (q && !f.name.toLowerCase().includes(q) && !f.agentName.toLowerCase().includes(q) && !f.path.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  return { files: filtered, counts, byAgent };
}

async function walkWorkspace(
  workspaceFs: ReturnType<typeof secureRoot>,
  workspaceName: string,
  onFile: (relativePath: string, name: string, size: number, mtime: Date) => Promise<void>,
): Promise<void> {
  const entries = await workspaceFs.walkDirectory(workspaceName, {
    maxDepth: 4,
    skip: (entry) => entry.name === "node_modules" || entry.name === ".git" || entry.name.startsWith("."),
  }).catch(() => []);
  for (const entry of entries) {
    if (entry.isDirectory) continue;
    await onFile(
      entry.path,
      entry.name,
      entry.size,
      new Date(Number(entry.mtimeNs) / 1_000_000),
    );
  }
}
