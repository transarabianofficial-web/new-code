import { randomBytes, randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { secureRoot } from "./secure-fs";

export function id(prefix = ""): string {
  const raw = randomUUID().replace(/-/g, "").slice(0, 16);
  return prefix ? `${prefix}_${raw}` : raw;
}

export function now(): string {
  return new Date().toISOString();
}

export function shortId(): string {
  return randomBytes(4).toString("hex");
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1))}…`;
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "workspace";
}

export function safeJsonParse<T>(text: string): T | null {
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/** Extract the first balanced JSON object from a noisy CLI stream. */
export function extractJsonObject(text: string): unknown | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return safeJsonParse(text.slice(start, i + 1));
    }
  }
  return null;
}

export async function writeJsonAtomic(path: string, value: unknown): Promise<void> {
  const parent = dirname(path);
  await mkdir(parent, { recursive: true });
  const root = secureRoot(parent);
  const filename = basename(path);
  const temporary = `${filename}.${process.pid}.${randomBytes(16).toString("hex")}.tmp`;
  await root.writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { exclusive: true, mode: 0o600 });
  try {
    await root.rename(temporary, filename);
  } catch (error) {
    await root.unlink(temporary).catch(() => undefined);
    throw error;
  }
}

export async function readJsonFile<T>(path: string, fallback: T): Promise<T> {
  try {
    const root = secureRoot(dirname(path));
    const text = await root.readText(basename(path));
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

/** Debounce a flush so a burst of mutations hits disk once. */
export function debounced(fn: () => void | Promise<void>, ms: number): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void fn();
    }, ms);
  };
}

export function mergeEnv(...sources: (NodeJS.ProcessEnv | Record<string, string> | undefined)[]): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const source of sources) {
    if (!source) continue;
    for (const [key, value] of Object.entries(source)) {
      if (typeof value === "string") out[key] = value;
    }
  }
  return out;
}

export function workspaceFile(name: string, path: string, dir: boolean, size: number, mtimeMs: number) {
  return { name, path, dir, size, modifiedAt: new Date(mtimeMs).toISOString() };
}

export const colors = [
  "#6366f1", "#8b5cf6", "#ec4899", "#f43f5e", "#f97316",
  "#eab308", "#22c55e", "#14b8a6", "#06b6d4", "#3b82f6",
];

export function pickColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return colors[hash % colors.length] ?? colors[0]!;
}

export const AGENT_AVATAR_PATHS = [
  "/avatars/atlas.png",
  "/avatars/scout.png",
  "/avatars/gem.png",
  "/avatars/forge.png",
  "/avatars/nova.png",
  "/avatars/cipher.png",
] as const;

const LEGACY_EMOJI_SET = new Set(["🤖", "🦾", "🧠", "🛰️", "🦊", "🐼", "🦉", "🐙", "🦄", "🐝", "🦅", "🐺"]);

export function isLegacyEmojiAvatar(value?: string): boolean {
  return Boolean(value && LEGACY_EMOJI_SET.has(value.trim()));
}

export function agentAvatar(seed: string): string {
  const lower = seed.trim().toLowerCase();
  const numMatch = lower.match(/^agent[\s_-]*0*(\d+)$/);
  if (numMatch) {
    const idx = Math.max(0, Number(numMatch[1]) - 1);
    return AGENT_AVATAR_PATHS[idx % AGENT_AVATAR_PATHS.length] ?? "/avatars/atlas.png";
  }
  if (lower.includes("atlas")) return "/avatars/atlas.png";
  if (lower.includes("scout") || lower.includes("recon")) return "/avatars/scout.png";
  if (lower.includes("gem") || lower.includes("research")) return "/avatars/gem.png";
  if (lower.includes("forge") || lower.includes("devops") || lower.includes("build")) return "/avatars/forge.png";
  if (lower.includes("nova") || lower.includes("design") || lower.includes("ui")) return "/avatars/nova.png";
  if (lower.includes("cipher") || lower.includes("sec") || lower.includes("review")) return "/avatars/cipher.png";
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 17 + seed.charCodeAt(i)) >>> 0;
  return AGENT_AVATAR_PATHS[hash % AGENT_AVATAR_PATHS.length] ?? "/avatars/atlas.png";
}

export function formatDefaultAgentName(index: number): string {
  const safe = Math.max(1, Math.floor(index));
  return `AGENT ${String(safe).padStart(2, "0")}`;
}

export function nextDefaultAgentName(existingNames: string[]): string {
  const used = new Set(existingNames.map((n) => n.trim().toUpperCase()));
  let idx = 1;
  while (used.has(formatDefaultAgentName(idx))) idx += 1;
  return formatDefaultAgentName(idx);
}

export function joinPath(...parts: string[]): string {
  return join(...parts);
}