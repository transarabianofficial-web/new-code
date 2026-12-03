import React, { useSyncExternalStore } from "react";
import type { ComposioToolkit } from "@opencrew/contracts";
import { COMPOSIO_BRAND_META, type EmblemMotif } from "./composioBrandData";
import { cx } from "../lib/format";

function baseSlugOf(slug: string): string {
  return slug.replace(/-(enterprise|sandbox|webhooks|analytics|audit-log)$/, "");
}

function hexLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return 0.5;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const FALLBACK_SWATCHES = ["#6366f1", "#0ea5e9", "#10b981", "#ec4899", "#f97316", "#8b5cf6", "#14b8a6", "#e11d48"];

function fallbackColor(slug: string): string {
  let hash = 0;
  for (let i = 0; i < slug.length; i += 1) hash = (hash * 31 + slug.charCodeAt(i)) >>> 0;
  return FALLBACK_SWATCHES[hash % FALLBACK_SWATCHES.length]!;
}

// Lazy-loaded single chunk holding sanitized pure-vector multi-color brand SVGs
let svgPack: Record<string, string> | null = null;
let svgPackPromise: Promise<void> | null = null;
const svgListeners = new Set<() => void>();
const svgUriCache = new Map<string, string>();

function ensureSvgPack(): void {
  if (svgPack || svgPackPromise) return;
  svgPackPromise = import("./composioBrandSvgs")
    .then((mod) => {
      svgPack = mod.COMPOSIO_BRAND_SVGS;
      svgListeners.forEach((cb) => cb());
    })
    .catch(() => {
      svgPack = {};
      svgListeners.forEach((cb) => cb());
    });
}

function subscribeSvgPack(cb: () => void): () => void {
  svgListeners.add(cb);
  ensureSvgPack();
  return () => {
    svgListeners.delete(cb);
  };
}

const noopSubscribe = () => () => {};

function getSvgPackSnapshot(): Record<string, string> | null {
  return svgPack;
}

function getSvgDataUri(key: string, pack: Record<string, string>): string | null {
  const cached = svgUriCache.get(key);
  if (cached) return cached;
  const raw = pack[key];
  if (!raw) return null;
  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(raw)}`;
  svgUriCache.set(key, uri);
  return uri;
}

/**
 * Handcrafted instant-render official SVG brand tiles for the Adobe Creative Cloud
 * suite and core workspace connectors (zero async wait on first paint).
 */
function renderFlagshipBrandTile(
  baseSlug: string,
  size: number,
  name?: string,
  className?: string,
): React.ReactNode | null {
  const tileStyle = (bg: string, borderColor?: string): React.CSSProperties => ({
    width: size,
    height: size,
    background: bg,
    borderColor: borderColor ?? "rgba(255,255,255,0.22)",
  });
  const cls = cx("rounded-xl bevel-tile flex items-center justify-center shrink-0 overflow-hidden select-none", className);
  const iconPx = Math.round(size * 0.58);

  const adobeMap: Record<string, { code: string; fg: string; bg: string }> = {
    "adobe-photoshop": { code: "Ps", fg: "#31a8ff", bg: "#001e36" },
    "adobe-illustrator": { code: "Ai", fg: "#ff9a00", bg: "#330000" },
    "adobe-indesign": { code: "Id", fg: "#ff3366", bg: "#49021f" },
    "adobe-premiere-pro": { code: "Pr", fg: "#9999ff", bg: "#00005b" },
    "adobe-after-effects": { code: "Ae", fg: "#9999ff", bg: "#00005b" },
    "adobe-lightroom": { code: "Lr", fg: "#31a8ff", bg: "#001e36" },
    "adobe-lightroom-cloud": { code: "Lr", fg: "#31a8ff", bg: "#001e36" },
    "adobe-xd": { code: "Xd", fg: "#ff61f6", bg: "#470137" },
    "adobe-express": { code: "Ex", fg: "#ffffff", bg: "linear-gradient(135deg,#ff3b6b,#7c3aed,#2563eb)" },
  };
  if (adobeMap[baseSlug]) {
    const ad = adobeMap[baseSlug]!;
    return (
      <div
        className={cls}
        title={name}
        style={{
          width: size,
          height: size,
          background: ad.bg,
          border: `1.5px solid ${ad.fg}88`,
          boxShadow: `inset 0 1px 0 rgba(255,255,255,0.18), 0 4px 12px -4px ${ad.fg}55`,
        }}
      >
        <span
          style={{
            color: ad.fg,
            fontSize: Math.round(size * 0.44),
            fontWeight: 800,
            letterSpacing: "-0.04em",
            fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
          }}
        >
          {ad.code}
        </span>
      </div>
    );
  }

  if (baseSlug === "adobe-acrobat" || baseSlug === "adobe-frame-io") {
    return (
      <div className={cls} title={name} style={tileStyle("linear-gradient(155deg, #fa0f00 0%, #a50600 100%)")}>
        <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none">
          <path d="M13.97 2H10.03L2 22h4.2l1.82-4.65h7.96L17.8 22H22L13.97 2Zm-4.53 11.75L12 7.12l2.56 6.63H9.44Z" fill="#fff" />
        </svg>
      </div>
    );
  }

  if (baseSlug === "slack") {
    return (
      <div className={cls} title={name} style={tileStyle("linear-gradient(155deg, #271a30 0%, #150e1c 100%)", "rgba(255,255,255,0.16)")}>
        <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none">
          <path d="M5.5 15a2 2 0 1 1-2-2h2v2Zm1 0a2 2 0 1 1 4 0v5a2 2 0 1 1-4 0v-5Z" fill="#E01E5A" />
          <path d="M8.5 5.5a2 2 0 1 1 2-2v2h-2Zm0 1a2 2 0 1 1 0 4h-5a2 2 0 1 1 0-4h5Z" fill="#36C5F0" />
          <path d="M18.5 9a2 2 0 1 1 2 2h-2V9Zm-1 0a2 2 0 1 1-4 0V4a2 2 0 1 1 4 0v5Z" fill="#2EB67D" />
          <path d="M15.5 18.5a2 2 0 1 1-2 2v-2h2Zm0-1a2 2 0 1 1 0-4h5a2 2 0 1 1 0 4h-5Z" fill="#ECB22E" />
        </svg>
      </div>
    );
  }

  if (baseSlug === "figma") {
    return (
      <div className={cls} title={name} style={tileStyle("linear-gradient(155deg, #232638 0%, #131521 100%)", "rgba(255,255,255,0.18)")}>
        <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none">
          <path d="M8.5 2h3.5v6.5H8.5a3.25 3.25 0 0 1 0-6.5Z" fill="#F24E1E" />
          <path d="M12 2h3.5a3.25 3.25 0 1 1 0 6.5H12V2Z" fill="#FF7262" />
          <path d="M12 11.75a3.25 3.25 0 1 1 6.5 0 3.25 3.25 0 0 1-6.5 0Z" fill="#1ABCFE" />
          <path d="M5.25 18.25A3.25 3.25 0 0 1 8.5 15H12v3.25a3.25 3.25 0 1 1-6.75 0Z" fill="#0ACF83" />
          <path d="M5.25 11.75A3.25 3.25 0 0 1 8.5 8.5H12V15H8.5a3.25 3.25 0 0 1-3.25-3.25Z" fill="#A259FF" />
        </svg>
      </div>
    );
  }

  if (baseSlug === "googledrive") {
    return (
      <div className={cls} title={name} style={tileStyle("linear-gradient(155deg, #20273b 0%, #121724 100%)")}>
        <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none">
          <path d="M8.6 3.5h6.8l6.1 10.6h-6.8L8.6 3.5Z" fill="#FBBC04" />
          <path d="M8.6 3.5 2.5 14.1l3.4 5.9 6.1-10.6L8.6 3.5Z" fill="#0F9D58" />
          <path d="M5.9 20h12.2l3.4-5.9H9.3L5.9 20Z" fill="#4285F4" />
        </svg>
      </div>
    );
  }

  if (baseSlug === "gmail") {
    return (
      <div className={cls} title={name} style={tileStyle("linear-gradient(155deg, #ffffff 0%, #e5ecf6 100%)")}>
        <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none">
          <path d="M2 7.2V18a1.5 1.5 0 0 0 1.5 1.5H6V11l6 4.5L18 11v8.5h2.5A1.5 1.5 0 0 0 22 18V7.2c0-1.4-1.6-2.2-2.7-1.4L12 11.2 4.7 5.8C3.6 5 2 5.8 2 7.2Z" fill="#EA4335" />
          <path d="M2 7.2V18a1.5 1.5 0 0 0 1.5 1.5H6V11L2 8V7.2Z" fill="#4285F4" />
          <path d="M22 7.2V18a1.5 1.5 0 0 1-1.5 1.5H18V11l4-3V7.2Z" fill="#34A853" />
          <path d="M18 11v-5.2l1.3-.98C20.4 4 22 4.8 22 6.2v1.8l-4 3Z" fill="#FBBC04" />
        </svg>
      </div>
    );
  }

  if (baseSlug === "openai-api" || baseSlug === "openai") {
    return (
      <div className={cls} title={name} style={tileStyle("linear-gradient(155deg, #10a37f 0%, #0a6e56 100%)")}>
        <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none">
          <path
            d="M21.2 10.1a5.4 5.4 0 0 0-.47-4.44 5.47 5.47 0 0 0-5.88-2.62 5.47 5.47 0 0 0-8.19 0 5.4 5.4 0 0 0-3.65 2.61 5.47 5.47 0 0 0 .67 6.4 5.4 5.4 0 0 0 .47 4.44 5.47 5.47 0 0 0 5.88 2.62 5.47 5.47 0 0 0 8.19 0 5.4 5.4 0 0 0 3.65-2.61 5.47 5.47 0 0 0-.67-6.4Zm-9.2 8.75a3.7 3.7 0 0 1-2.38-.86l.12-.07 3.96-2.29a.64.64 0 0 0 .32-.56V9.48l1.67.97v4.71a3.72 3.72 0 0 1-3.69 3.69ZM4.06 15.5a3.7 3.7 0 0 1-.44-2.49l.12.07 3.96 2.29a.64.64 0 0 0 .64 0l4.85-2.8v1.93l-4.08 2.36a3.72 3.72 0 0 1-5.05-1.36Zm-1.03-8.6A3.7 3.7 0 0 1 4.97 5.3v4.7a.64.64 0 0 0 .32.56l4.85 2.8-1.67.97-4.08-2.36a3.72 3.72 0 0 1-1.36-5.07Zm13.8 3.21-4.85-2.8 1.67-.97 4.08 2.36a3.72 3.72 0 0 1-.57 6.72v-4.75a.64.64 0 0 0-.33-.56Zm1.66-2.51-.12-.07-3.96-2.29a.64.64 0 0 0-.64 0L8.92 8.04V6.11L13 3.75a3.72 3.72 0 0 1 5.49 3.85Zm-10.47 3.44-1.67-.96V5.37A3.72 3.72 0 0 1 12.44 3l-.12.07-3.96 2.29a.64.64 0 0 0-.34.56v5.12Zm.91-1.96 2.16-1.25 2.16 1.25v2.49l-2.16 1.25-2.16-1.25V9.08Z"
            fill="#ffffff"
          />
        </svg>
      </div>
    );
  }

  if (baseSlug === "salesforce" || baseSlug.startsWith("salesforce-")) {
    return (
      <div className={cls} title={name} style={tileStyle("linear-gradient(155deg, #00a1e0 0%, #0070d2 100%)")}>
        <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none">
          <path
            d="M9.8 6.2a4.3 4.3 0 0 1 3.7 2.1 3.4 3.4 0 0 1 5.2 2.4 3.3 3.3 0 0 1 2.8 3.3 3.4 3.4 0 0 1-3.4 3.4H6.4a3.9 3.9 0 0 1-.6-7.7 4.4 4.4 0 0 1 4-3.5Z"
            fill="#ffffff"
          />
        </svg>
      </div>
    );
  }

  if (baseSlug === "linkedin" || baseSlug.startsWith("linkedin-")) {
    return (
      <div className={cls} title={name} style={tileStyle("linear-gradient(155deg, #0a66c2 0%, #004182 100%)")}>
        <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none">
          <path
            d="M6.94 8.5H3.56V19.5H6.94V8.5ZM5.25 3.5a1.96 1.96 0 1 0 0 3.92 1.96 1.96 0 0 0 0-3.92ZM20.44 13.02c0-3.04-1.62-4.74-4.16-4.74-1.72 0-2.68.94-3.14 1.62V8.5H9.88v11h3.38v-5.78c0-1.52.29-2.99 2.18-2.99 1.86 0 1.88 1.74 1.88 3.09v5.68h3.12v-6.48Z"
            fill="#ffffff"
          />
        </svg>
      </div>
    );
  }

  if (baseSlug === "monday-com") {
    return (
      <div className={cls} title={name} style={tileStyle("linear-gradient(155deg, #1d2336 0%, #101422 100%)")}>
        <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none">
          <path d="M4.2 17.5a1.9 1.9 0 0 1-1.6-2.9l3.2-5.4a1.9 1.9 0 1 1 3.3 1.9l-3.2 5.4c-.4.7-1.1 1-1.7 1Z" fill="#FF3D57" />
          <path d="M10.8 17.5a1.9 1.9 0 0 1-1.6-2.9l3.2-5.4a1.9 1.9 0 1 1 3.3 1.9l-3.2 5.4c-.4.7-1.1 1-1.7 1Z" fill="#FFCB00" />
          <circle cx="18.6" cy="15.6" r="2.1" fill="#00CA72" />
        </svg>
      </div>
    );
  }

  if (baseSlug.startsWith("twilio") || baseSlug === "sendgrid") {
    const color = baseSlug === "sendgrid" ? "#1a82e2" : "#f22f46";
    return (
      <div className={cls} title={name} style={tileStyle(`linear-gradient(155deg, ${color}, color-mix(in oklab, ${color} 55%, #0b0f1d))`)}>
        <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="8.5" stroke="#fff" strokeWidth="2.2" />
          <circle cx="9.2" cy="9.2" r="1.7" fill="#fff" />
          <circle cx="14.8" cy="9.2" r="1.7" fill="#fff" />
          <circle cx="9.2" cy="14.8" r="1.7" fill="#fff" />
          <circle cx="14.8" cy="14.8" r="1.7" fill="#fff" />
        </svg>
      </div>
    );
  }

  if (baseSlug === "higgsfield") {
    return (
      <div className={cls} title={name} style={tileStyle("#D1FE17", "rgba(209,254,23,0.6)")}>
        <svg width={Math.round(size * 0.72)} height={Math.round(size * 0.72)} viewBox="0 0 24 24" fill="none">
          <path
            fill="#0A0A0B"
            d="m20.35 11.844-.016-.173c-.15-1.654-1.238-4.766-4.252-4.766-2.238 0-3.927 2.187-5.419 4.116-1.19 1.544-2.221 2.868-3.356 2.868-.301-.03-.69-.18-.928-.517-.214-.306-.27-.698-.159-1.168.175-.745 1.175-1.434 2.23-2.171.579-.392 1.174-.808 1.586-1.208 1.19-1.136 1.793-1.96 1.793-3.284 0-1.325-.737-1.984-1.356-2.266-1.238-.564-3.054-.235-4.213.753-.174.157-.349.306-.508.447C4.586 5.502 3.801 6.2 2 5.666v2.148c2.388 1.043 4.395-.948 5.157-1.866.587-.603 1.206-.956 1.666-.956h.024c.206.008.38.086.508.227q.307.355.245.816c-.087.643-.761 1.395-1.999 2.218-1.452.965-3.88 2.58-4.07 4.61-.143 1.458.619 2.916 1.81 3.48 2.776 1.302 4.466-.94 6.258-3.308 1.373-1.826 2.674-3.559 4.483-3.559 1.626 0 2.229 1.333 2.229 2.172v.164l-.159.032c-3.943.69-6.093 4.343-6.093 6.028 0 1.686 1.444 3.128 3.221 3.128 2.079 0 4.65-1.756 5.062-6.695l.016-.18H22v-2.281zm-2.15 2.532c-.317 2.955-1.849 4.335-2.777 4.335-.42 0-1.007-.345-1.007-.988 0-.721 1.087-2.908 3.53-3.559l.286-.07z"
          />
        </svg>
      </div>
    );
  }

  if (baseSlug === "lucidchart" || baseSlug === "invision") {
    const isInvision = baseSlug === "invision";
    return (
      <div
        className={cls}
        title={name}
        style={tileStyle(isInvision ? "linear-gradient(155deg, #ff3366, #be123c)" : "linear-gradient(155deg, #f97316, #c2410c)")}
      >
        <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none">
          {isInvision ? (
            <path d="M7.5 6.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Zm-1.2 4.8h2.4V18H6.3v-6.7Zm5.2 0h2.3v1.1c.6-.8 1.5-1.3 2.7-1.3 1.8 0 3 1.2 3 3.2V18h-2.4v-3.2c0-1-.5-1.6-1.4-1.6-.9 0-1.6.7-1.6 1.7V18h-2.6v-6.7Z" fill="#fff" />
          ) : (
            <path d="M6 5h6v6H6V5Zm6 7h6v7h-6v-7Z" fill="#fff" opacity="0.95" />
          )}
        </svg>
      </div>
    );
  }

  return null;
}

function EmblemVector({ motif, tag, size }: { motif: EmblemMotif; tag: string; size: number }) {
  const glyph = (() => {
    switch (motif) {
      case "prism":
        return (
          <>
            <path d="M12 2.5 21 17.5H3L12 2.5Z" fill="rgba(255,255,255,0.22)" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
            <path d="M12 2.5v15" stroke="rgba(255,255,255,0.55)" strokeWidth="1.3" />
          </>
        );
      case "orbit":
        return (
          <>
            <ellipse cx="12" cy="12" rx="9.2" ry="4.5" transform="rotate(-28 12 12)" stroke="rgba(255,255,255,0.85)" strokeWidth="1.6" />
            <ellipse cx="12" cy="12" rx="9.2" ry="4.5" transform="rotate(28 12 12)" stroke="rgba(255,255,255,0.45)" strokeWidth="1.4" />
            <circle cx="12" cy="12" r="2.6" fill="#fff" />
          </>
        );
      case "hex":
        return (
          <path d="M12 2.8 20 7.4v9.2L12 21.2 4 16.6V7.4L12 2.8Z" fill="rgba(255,255,255,0.18)" stroke="#fff" strokeWidth="1.7" strokeLinejoin="round" />
        );
      case "wave":
        return (
          <>
            <path d="M3 10c2.5-3 5.5-3 8 0s5.5 3 8 0" stroke="#fff" strokeWidth="2.1" strokeLinecap="round" />
            <path d="M3 15c2.5-3 5.5-3 8 0s5.5 3 8 0" stroke="rgba(255,255,255,0.68)" strokeWidth="2.1" strokeLinecap="round" />
          </>
        );
      case "spark":
        return (
          <path d="M12 2.5 14.4 9.6 21.5 12l-7.1 2.4L12 21.5l-2.4-7.1L2.5 12l7.1-2.4L12 2.5Z" fill="rgba(255,255,255,0.24)" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
        );
      case "shield":
        return (
          <path d="M12 2.8 19.5 6v5.8c0 4.6-3.2 8.2-7.5 9.4-4.3-1.2-7.5-4.8-7.5-9.4V6L12 2.8Z" fill="rgba(255,255,255,0.2)" stroke="#fff" strokeWidth="1.7" strokeLinejoin="round" />
        );
      case "rings":
        return (
          <>
            <circle cx="9.5" cy="12" r="5.5" stroke="#fff" strokeWidth="1.8" fill="rgba(255,255,255,0.14)" />
            <circle cx="14.5" cy="12" r="5.5" stroke="rgba(255,255,255,0.8)" strokeWidth="1.8" fill="rgba(255,255,255,0.14)" />
          </>
        );
      case "aperture":
        return (
          <>
            <circle cx="12" cy="12" r="8.8" stroke="#fff" strokeWidth="1.7" />
            <path d="M12 3.5v4.5m0 8v4.5M3.5 12H8m8 0h4.5" stroke="rgba(255,255,255,0.75)" strokeWidth="1.6" strokeLinecap="round" />
          </>
        );
      case "ribbon":
        return (
          <>
            <path d="M4 16 11 5l4.5 6.5L20 6" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="20" cy="6" r="1.8" fill="#fff" />
          </>
        );
      case "cube":
        return (
          <>
            <path d="M12 3 20 7.5v9L12 21l-8-4.5v-9L12 3Z" fill="rgba(255,255,255,0.16)" stroke="#fff" strokeWidth="1.6" />
            <path d="M12 3v9m0 0 8-4.5M12 12 4 7.5" stroke="rgba(255,255,255,0.6)" strokeWidth="1.4" />
          </>
        );
      case "pulse":
        return (
          <path d="M3 13h4l2.5-6 3.5 11 2.5-5H21" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        );
      case "compass":
        return (
          <>
            <circle cx="12" cy="12" r="8.6" stroke="rgba(255,255,255,0.85)" strokeWidth="1.6" />
            <path d="m15.8 8.2-2.4 5.2-5.2 2.4 2.4-5.2 5.2-2.4Z" fill="#fff" />
          </>
        );
      case "chevron":
        return (
          <>
            <path d="m5.5 7 5.5 5-5.5 5" stroke="rgba(255,255,255,0.75)" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
            <path d="m12 7 5.5 5-5.5 5" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
          </>
        );
      case "nodes":
        return (
          <>
            <path d="M7 7.5 17 7.5M7 7.5 12 17M17 7.5 12 17" stroke="rgba(255,255,255,0.7)" strokeWidth="1.6" />
            <circle cx="7" cy="7.5" r="2.4" fill="#fff" />
            <circle cx="17" cy="7.5" r="2.4" fill="#fff" />
            <circle cx="12" cy="17" r="2.4" fill="#fff" />
          </>
        );
      case "petal":
        return (
          <>
            <path d="M12 3.5c3.5 2.5 3.5 6.5 0 8.5-3.5-2-3.5-6 0-8.5Zm0 8.5c3.5 2 3.5 6 0 8.5-3.5-2.5-3.5-6.5 0-8.5Z" fill="rgba(255,255,255,0.24)" stroke="#fff" strokeWidth="1.4" />
            <path d="M3.5 12c2.5-3.5 6.5-3.5 8.5 0-2 3.5-6 3.5-8.5 0Zm8.5 0c2-3.5 6-3.5 8.5 0-2.5 3.5-6.5 3.5-8.5 0Z" fill="rgba(255,255,255,0.24)" stroke="#fff" strokeWidth="1.4" />
          </>
        );
      default:
        return (
          <>
            <rect x="4" y="4.5" width="16" height="4.2" rx="1.6" fill="#fff" />
            <rect x="4" y="10.2" width="12" height="4.2" rx="1.6" fill="rgba(255,255,255,0.78)" />
            <rect x="4" y="15.9" width="16" height="4.2" rx="1.6" fill="rgba(255,255,255,0.52)" />
          </>
        );
    }
  })();

  return (
    <div className="relative flex items-center justify-center w-full h-full">
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="opacity-95" aria-hidden="true">
        {glyph}
      </svg>
      <span
        className="absolute bottom-[3px] right-[4px] rounded-[4px] bg-black/55 px-[3px] py-[0.5px] text-[8px] font-bold leading-none tracking-tight text-white/95 border border-white/20"
        style={{ fontSize: Math.max(7, Math.round(size * 0.27)) }}
      >
        {tag}
      </span>
    </div>
  );
}

function CategoryGlyph({ category, size }: { category?: ComposioToolkit["category"]; size: number }) {
  switch (category) {
    case "design":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.4-.7-.4-1.1 0-.9.8-1.6 1.7-1.6h1.9A5.5 5.5 0 0 0 22 10c0-3.9-4.5-7-10-7Z" stroke="#fff" strokeWidth="1.9" />
          <circle cx="8" cy="10" r="1.3" fill="#fff" />
          <circle cx="12" cy="7.5" r="1.3" fill="#fff" />
          <circle cx="16" cy="10" r="1.3" fill="#fff" />
        </svg>
      );
    case "code":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <path d="m8 8-4 4 4 4m8-8 4 4-4 4m-3-10-2 12" stroke="#fff" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "communication":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H9l-4.5 4v-4A2.5 2.5 0 0 1 4 13.5v-8Z" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
        </svg>
      );
    case "commerce":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <path d="M6 7h12l-1 13H7L6 7Zm3 0a3 3 0 0 1 6 0" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "media":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="9" stroke="#fff" strokeWidth="1.9" />
          <path d="m10 8.5 6 3.5-6 3.5V8.5Z" fill="#fff" />
        </svg>
      );
    case "social":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <circle cx="18" cy="5.5" r="2.7" stroke="#fff" strokeWidth="1.8" />
          <circle cx="6" cy="12" r="2.7" stroke="#fff" strokeWidth="1.8" />
          <circle cx="18" cy="18.5" r="2.7" stroke="#fff" strokeWidth="1.8" />
          <path d="m8.4 13.3 7.2 3.9m0-10.4-7.2 3.9" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <rect x="4" y="4" width="7" height="7" rx="2" fill="#fff" />
          <rect x="13" y="4" width="7" height="7" rx="2" fill="#fff" opacity="0.7" />
          <rect x="4" y="13" width="7" height="7" rx="2" fill="#fff" opacity="0.7" />
          <rect x="13" y="13" width="7" height="7" rx="2" fill="#fff" />
        </svg>
      );
  }
}

export function ComposioBrandLogo({
  slug,
  name,
  category,
  size = 40,
  className,
}: {
  slug: string;
  name?: string;
  category?: ComposioToolkit["category"];
  size?: number;
  className?: string;
}) {
  const baseSlug = baseSlugOf(slug);
  const meta = COMPOSIO_BRAND_META[baseSlug];
  const needsSvgPack = meta?.t === "svg";
  const pack = useSyncExternalStore(
    needsSvgPack ? subscribeSvgPack : noopSubscribe,
    getSvgPackSnapshot,
  );

  const flagship = renderFlagshipBrandTile(baseSlug, size, name, className);
  if (flagship) return <>{flagship}</>;

  const cls = cx("rounded-xl bevel-tile flex items-center justify-center shrink-0 overflow-hidden select-none", className);
  const iconPx = Math.round(size * 0.56);

  if (meta?.t === "svg") {
    const uri = pack ? getSvgDataUri(meta.k, pack) : null;
    const isLightWell = meta.bg === "light";
    const bg = isLightWell
      ? "linear-gradient(155deg, #f8fafc 0%, #e2e8f0 100%)"
      : "linear-gradient(155deg, rgba(30,38,58,0.95) 0%, rgba(13,18,31,0.98) 100%)";
    return (
      <div
        className={cls}
        title={name}
        data-brand-logo={meta.k}
        style={{
          width: size,
          height: size,
          background: bg,
          borderColor: isLightWell ? "rgba(255,255,255,0.72)" : `${meta.c}44`,
          boxShadow: isLightWell
            ? "inset 0 1px 0 rgba(255,255,255,0.85), 0 4px 10px -4px rgba(0,0,0,0.45)"
            : `inset 0 1px 0 rgba(255,255,255,0.16), 0 4px 12px -4px ${meta.c}55`,
        }}
      >
        {uri ? (
          <img
            src={uri}
            alt={name ?? slug}
            draggable={false}
            decoding="async"
            className="w-[70%] h-[70%] object-contain select-none pointer-events-none"
          />
        ) : (
          <span
            className="w-3/5 h-3/5 rounded-md opacity-40"
            style={{ background: meta.c }}
          />
        )}
      </div>
    );
  }

  if (meta?.t === "si") {
    const hex = `#${meta.h}`;
    const lum = hexLuminance(hex);
    const tileBg =
      lum < 0.16
        ? "linear-gradient(155deg, #27314b 0%, #111626 100%)"
        : lum > 0.86
          ? "linear-gradient(155deg, #e2e8f0 0%, #cbd5e1 100%)"
          : `linear-gradient(155deg, ${hex}, color-mix(in oklab, ${hex} 58%, #0f172a))`;
    const glyphFill = lum > 0.86 ? "#0f172a" : "#ffffff";

    return (
      <div
        className={cls}
        title={name}
        data-brand-logo={`si:${baseSlug}`}
        style={{
          width: size,
          height: size,
          background: tileBg,
          boxShadow: `inset 0 1px 0 rgba(255,255,255,0.22), 0 4px 10px -4px ${lum < 0.16 ? "rgba(0,0,0,0.65)" : `${hex}55`}`,
        }}
      >
        <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" aria-hidden="true">
          <path d={meta.d} fill={glyphFill} />
        </svg>
      </div>
    );
  }

  if (meta?.t === "arc") {
    const hex = `#${meta.h}`;
    const lum = hexLuminance(hex);
    const tileBg =
      lum < 0.16
        ? "linear-gradient(155deg, #27314b 0%, #111626 100%)"
        : `linear-gradient(155deg, ${hex}, color-mix(in oklab, ${hex} 55%, #0b1120))`;
    const arcSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${meta.b}</svg>`;
    const arcUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(arcSvg)}`;
    return (
      <div
        className={cls}
        title={name}
        data-brand-logo={`arc:${baseSlug}`}
        style={{
          width: size,
          height: size,
          background: tileBg,
          boxShadow: `inset 0 1px 0 rgba(255,255,255,0.24), 0 4px 10px -4px ${hex}55`,
        }}
      >
        <img
          src={arcUri}
          alt={name ?? slug}
          draggable={false}
          decoding="async"
          className="w-[68%] h-[68%] object-contain select-none pointer-events-none"
        />
      </div>
    );
  }

  if (meta?.t === "em") {
    return (
      <div
        className={cls}
        title={name}
        data-brand-logo={`em:${baseSlug}`}
        style={{
          width: size,
          height: size,
          background: `linear-gradient(145deg, ${meta.c1} 0%, color-mix(in oklab, ${meta.c2} 58%, #0b1120) 100%)`,
          borderColor: "rgba(255,255,255,0.22)",
          boxShadow: `inset 0 1px 0 rgba(255,255,255,0.24), 0 4px 12px -4px ${meta.c1}66`,
        }}
      >
        <EmblemVector motif={meta.g} tag={meta.l} size={Math.round(size * 0.62)} />
      </div>
    );
  }

  const accent = fallbackColor(baseSlug);
  return (
    <div
      className={cls}
      title={name}
      style={{
        width: size,
        height: size,
        background: `linear-gradient(155deg, ${accent}, color-mix(in oklab, ${accent} 55%, #0f172a))`,
      }}
    >
      <CategoryGlyph category={category} size={Math.round(size * 0.52)} />
    </div>
  );
}
