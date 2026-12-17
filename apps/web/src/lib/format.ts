export function timeAgo(iso?: string): string {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function clock(iso?: string): string {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function bytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export const formatBytes = bytes;

export function usd(value: number): string {
  if (value <= 0) return "$0";
  if (value < 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(2)}`;
}

export function formatCost(value: number): string {
  if (value <= 0) return "$0.00";
  if (value < 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(2)}`;
}

export function tokens(value: number): string {
  if (value < 1000) return String(value);
  if (value < 1_000_000) return `${(value / 1000).toFixed(1)}k`;
  return `${(value / 1_000_000).toFixed(2)}M`;
}

export function formatTokens(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs < 1000) return `${sign}${abs}`;
  if (abs < 1_000_000) return `${sign}${(abs / 1000).toFixed(2)}K`;
  return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
}

export function formatProviderModel(provider?: string, model?: string): string {
  if (!model) return provider ?? "";
  if (!provider) return model;
  return model.startsWith(`${provider}/`) ? model : `${provider}/${model}`;
}

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

/**
 * Allows same-origin paths and credential-free HTTP(S) URLs for links/media,
 * while rejecting executable schemes, protocol-relative URLs, and URL userinfo.
 */
export function safeHref(raw: string | null | undefined): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    // WHATWG URL parsing treats backslashes as slashes for special schemes.
    // Checking only the string prefix would accept `/\\attacker.example`,
    // which a browser resolves as a cross-origin URL. Resolve against a fixed
    // dummy origin and keep only paths that remain on that origin.
    try {
      const base = new URL("https://safe-href.invalid/");
      const parsed = new URL(trimmed, base);
      if (parsed.origin !== base.origin) return undefined;
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch {
      return undefined;
    }
  }
  try {
    const parsed = new URL(trimmed);
    if ((parsed.protocol === "http:" || parsed.protocol === "https:") && !parsed.username && !parsed.password) {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/** Backdrops are uploaded to this app; never let saved settings trigger remote image requests. */
export function safeBackdropHref(raw: string | null | undefined): string | undefined {
  const href = safeHref(raw);
  return href && /^\/api\/uploads\/att_[a-f0-9]{16}_[A-Za-z0-9._-]{1,80}$/.test(href) ? href : undefined;
}

/** Restrict user-controlled CSS colors to literals; callers interpolate these into CSS functions. */
export function safeHexColor(raw: string | null | undefined, fallback: string): string {
  return typeof raw === "string" && /^#[0-9a-f]{6}$/i.test(raw) ? raw : fallback;
}
