import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";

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
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.${randomBytes(16).toString("hex")}.tmp`;
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  let created = false;
  try {
    // Exclusive creation prevents clobbering a pre-existing temporary file.
    // The DB may contain user conversations and credentials.
    handle = await open(tmp, "wx", 0o600);
    created = true;
    await handle.writeFile(`${JSON.stringify(value, null, 2)}\n`, "utf8");
    await handle.sync();
    await handle.close();
    handle = undefined;
    await rename(tmp, path);
  } catch (error) {
    const cleanupErrors: unknown[] = [];
    if (handle) {
      try { await handle.close(); } catch (closeError) { cleanupErrors.push(closeError); }
    }
    if (created) {
      try { await unlink(tmp); } catch (unlinkError) {
        if ((unlinkError as NodeJS.ErrnoException).code !== "ENOENT") cleanupErrors.push(unlinkError);
      }
    }
    if (cleanupErrors.length) throw new AggregateError([error, ...cleanupErrors], "Atomic JSON save failed and temporary-file cleanup also failed; inspect the data directory.");
    throw error;
  }
}

export async function readJsonFile<T>(path: string, fallback: T): Promise<T> {
  try {
    const text = await readFile(path, "utf8");
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

export type Debounced = (() => void) & {
  /** Cancel a pending timer and wait for a callback that has already started. */
  cancel(): Promise<void>;
  /** Run pending work now, or wait for work that is already running. */
  flush(): Promise<void>;
};

/** Debounce a flush so a burst of mutations hits disk once. */
export function debounced(fn: () => void | Promise<void>, ms: number): Debounced {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight: Promise<void> = Promise.resolve();
  const invoke = (): Promise<void> => {
    const run = inFlight.catch(() => undefined).then(() => fn()).then(() => undefined);
    inFlight = run;
    return run;
  };
  const schedule = (() => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void invoke().catch(() => undefined);
    }, ms);
  }) as Debounced;
  schedule.cancel = async () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    await inFlight;
  };
  schedule.flush = async () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
      await invoke();
      return;
    }
    await inFlight;
  };
  return schedule;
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

// Former marketplace/designer portraits were referenced but never shipped.
// Map only these known built-in paths; leave user-provided images untouched.
const LEGACY_PORTRAIT_PATHS: Record<string, string> = {
  architect: "nova", commander: "atlas", codex: "forge", sentinel: "cipher",
  qa: "scout", pixel: "nova", growth: "nova", closer: "scout", mentor: "gem",
  presenter: "gem", seo: "scout", editor: "gem", radar: "scout", design: "nova",
  ledger: "gem", excel: "gem", inbox: "atlas", strategist: "cipher", hr: "nova",
};

export function normalizeBuiltinAvatar(value: string): string {
  const match = /^\/avatars\/([a-z]+)\.png$/.exec(value);
  const replacement = match?.[1] ? LEGACY_PORTRAIT_PATHS[match[1]] : undefined;
  return replacement ? `/avatars/${replacement}.png` : value;
}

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