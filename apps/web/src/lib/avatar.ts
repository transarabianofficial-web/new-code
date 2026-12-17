import { safeHref } from "./format";

const LEGACY_EMOJI_AVATAR_MAP: Record<string, string> = {
  "🤖": "/avatars/atlas.png",
  "🦾": "/avatars/gem.png",
  "🧠": "/avatars/gem.png",
  "🛰️": "/avatars/cipher.png",
  "🦊": "/avatars/forge.png",
  "🐼": "/avatars/nova.png",
  "🦉": "/avatars/scout.png",
  "🐙": "/avatars/cipher.png",
  "🦄": "/avatars/nova.png",
  "🐝": "/avatars/atlas.png",
  "🦅": "/avatars/scout.png",
  "🐺": "/avatars/forge.png",
};

export function resolveAvatarSrc(value: string | undefined): { src?: string; fallbackText: string } {
  const raw = (value ?? "").trim();
  if (!raw) return { src: "/avatars/atlas.png", fallbackText: "" };

  const safeSrc = safeHref(raw);
  if (safeSrc && (/^\/avatars\/[A-Za-z0-9._-]+\.(?:png|jpe?g|gif|webp)$/i.test(raw) || /^https?:\/\//i.test(safeSrc))) {
    return { src: safeSrc, fallbackText: "" };
  }

  const mapped = LEGACY_EMOJI_AVATAR_MAP[raw];
  if (mapped) return { src: mapped, fallbackText: "" };
  return { fallbackText: raw };
}
