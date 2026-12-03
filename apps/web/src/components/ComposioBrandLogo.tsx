import React from "react";
import type { ComposioToolkit } from "@opencrew/contracts";
import { BRAND_VECTORS, COMPOSIO_ICON_MAP } from "./composioBrandData";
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

/**
 * Handcrafted official-style SVG brand marks for flagship Composio apps that are
 * either multicolor (Slack, Figma, Google Workspace, Microsoft) or excluded from
 * simple-icons v16 (Canva, Adobe Creative Cloud suite, LinkedIn, Salesforce, OpenAI, AWS).
 */
function renderCustomBrandTile(
  baseSlug: string,
  size: number,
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

  // Adobe Suite (authentic dark-badge + 2-letter signature color framing)
  const adobeMap: Record<string, { code: string; fg: string; bg: string }> = {
    "adobe-photoshop": { code: "Ps", fg: "#31a8ff", bg: "#001e36" },
    "adobe-illustrator": { code: "Ai", fg: "#ff9a00", bg: "#330000" },
    "adobe-indesign": { code: "Id", fg: "#ff3366", bg: "#49021f" },
    "adobe-premiere-pro": { code: "Pr", fg: "#9999ff", bg: "#00005b" },
    "adobe-after-effects": { code: "Ae", fg: "#9999ff", bg: "#00005b" },
    "adobe-lightroom": { code: "Lr", fg: "#31a8ff", bg: "#001e36" },
    "adobe-lightroom-cloud": { code: "Lr", fg: "#31a8ff", bg: "#001e36" },
    "adobe-xd": { code: "Xd", fg: "#ff61f6", bg: "#470137" },
    "adobe-express": { code: "Ae", fg: "#ffffff", bg: "linear-gradient(135deg,#ff3b6b,#7c3aed,#2563eb)" },
  };
  if (adobeMap[baseSlug]) {
    const ad = adobeMap[baseSlug]!;
    return (
      <div
        className={cls}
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

  if (baseSlug === "adobe-acrobat" || baseSlug.startsWith("adobe-")) {
    return (
      <div className={cls} style={tileStyle("linear-gradient(155deg, #fa0f00 0%, #a50600 100%)")}>
        <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none">
          <path d="M13.97 2H10.03L2 22h4.2l1.82-4.65h7.96L17.8 22H22L13.97 2Zm-4.53 11.75L12 7.12l2.56 6.63H9.44Z" fill="#fff" />
        </svg>
      </div>
    );
  }

  if (baseSlug === "canva") {
    return (
      <div className={cls} style={tileStyle("linear-gradient(135deg, #00c4cc 0%, #3b82f6 55%, #7d2ae8 100%)")}>
        <svg width={Math.round(size * 0.68)} height={Math.round(size * 0.68)} viewBox="0 0 32 32" fill="none">
          <path
            d="M21.8 19.9c-.8 1.9-2.7 3.6-5.3 3.6-3.7 0-6-3-6-7 0-4.7 3.2-8.4 7-8.4 2.2 0 3.7 1.1 3.7 2.6 0 1-.6 1.7-1.5 1.7-.9 0-1.3-.6-1.3-1.2 0-.4.2-.8.4-1-.4-.3-.9-.5-1.5-.5-2.1 0-3.7 2.7-3.7 6.1 0 3 1.4 4.8 3.6 4.8 1.7 0 3-1 3.7-2.2.3-.5.9-.6 1.2-.2.3.4.1 1-.3 1.7Z"
            fill="#ffffff"
          />
        </svg>
      </div>
    );
  }

  if (baseSlug === "slack") {
    return (
      <div className={cls} style={tileStyle("linear-gradient(155deg, #271a30 0%, #150e1c 100%)", "rgba(255,255,255,0.16)")}>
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
      <div className={cls} style={tileStyle("linear-gradient(155deg, #232638 0%, #131521 100%)", "rgba(255,255,255,0.18)")}>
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
      <div className={cls} style={tileStyle("linear-gradient(155deg, #20273b 0%, #121724 100%)")}>
        <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none">
          <path d="M8.7 3.5h6.6l6.2 10.7-3.3 5.7H5.8L2.5 14.2 8.7 3.5Z" fill="#0F9D58" opacity="0.1" />
          <path d="M8.6 3.5h6.8l6.1 10.6h-6.8L8.6 3.5Z" fill="#FBBC04" />
          <path d="M8.6 3.5 2.5 14.1l3.4 5.9 6.1-10.6L8.6 3.5Z" fill="#0F9D58" />
          <path d="M5.9 20h12.2l3.4-5.9H9.3L5.9 20Z" fill="#4285F4" />
        </svg>
      </div>
    );
  }

  if (baseSlug === "gmail") {
    return (
      <div className={cls} style={tileStyle("linear-gradient(155deg, #ffffff 0%, #e5ecf6 100%)")}>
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
      <div className={cls} style={tileStyle("linear-gradient(155deg, #10a37f 0%, #0a6e56 100%)")}>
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
      <div className={cls} style={tileStyle("linear-gradient(155deg, #00a1e0 0%, #0070d2 100%)")}>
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
      <div className={cls} style={tileStyle("linear-gradient(155deg, #0a66c2 0%, #004182 100%)")}>
        <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none">
          <path
            d="M6.94 8.5H3.56V19.5H6.94V8.5ZM5.25 3.5a1.96 1.96 0 1 0 0 3.92 1.96 1.96 0 0 0 0-3.92ZM20.44 13.02c0-3.04-1.62-4.74-4.16-4.74-1.72 0-2.68.94-3.14 1.62V8.5H9.88v11h3.38v-5.78c0-1.52.29-2.99 2.18-2.99 1.86 0 1.88 1.74 1.88 3.09v5.68h3.12v-6.48Z"
            fill="#ffffff"
          />
        </svg>
      </div>
    );
  }

  if (baseSlug.startsWith("microsoft-") || baseSlug === "power-bi" || baseSlug === "power-automate" || baseSlug === "azure-devops") {
    const msAccent =
      baseSlug.includes("excel")
        ? "#107c41"
        : baseSlug.includes("word")
          ? "#185abd"
          : baseSlug.includes("powerpoint")
            ? "#c43e1c"
            : baseSlug.includes("teams")
              ? "#5b5fc7"
              : baseSlug.includes("outlook")
                ? "#0078d4"
                : baseSlug.includes("azure")
                  ? "#0078d4"
                  : "#1b243b";
    return (
      <div className={cls} style={tileStyle(`linear-gradient(155deg, ${msAccent}, color-mix(in oklab, ${msAccent} 55%, #0b0f1d))`)}>
        <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none">
          <rect x="3" y="3" width="8.2" height="8.2" rx="1" fill="#f25022" />
          <rect x="12.8" y="3" width="8.2" height="8.2" rx="1" fill="#7fba00" />
          <rect x="3" y="12.8" width="8.2" height="8.2" rx="1" fill="#00a4ef" />
          <rect x="12.8" y="12.8" width="8.2" height="8.2" rx="1" fill="#ffb900" />
        </svg>
      </div>
    );
  }

  if (baseSlug.startsWith("aws-") || baseSlug === "amazon-ses") {
    return (
      <div className={cls} style={tileStyle("linear-gradient(155deg, #232f3e 0%, #131a22 100%)")}>
        <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none">
          <path d="M4.5 14.5c4.6 3.2 10.6 3.2 15.2.1" stroke="#FF9900" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M17.4 13.4l2.7.9-.9 2.7" stroke="#FF9900" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <text x="12" y="11" textAnchor="middle" fill="#ffffff" fontSize="8" fontWeight="800" fontFamily="Inter, sans-serif">
            AWS
          </text>
        </svg>
      </div>
    );
  }

  if (baseSlug === "monday-com") {
    return (
      <div className={cls} style={tileStyle("linear-gradient(155deg, #1d2336 0%, #101422 100%)")}>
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
      <div className={cls} style={tileStyle(`linear-gradient(155deg, ${color}, color-mix(in oklab, ${color} 55%, #0b0f1d))`)}>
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

  if (baseSlug === "runway" || baseSlug === "midjourney-bridge" || baseSlug === "capcut-cloud" || baseSlug === "pipedrive" || baseSlug === "lucidchart" || baseSlug === "invision") {
    const customMap: Record<string, { bg: string; glyph: React.ReactNode }> = {
      runway: {
        bg: "linear-gradient(155deg, #1b2032, #0d101b)",
        glyph: <path d="M5 18V6h7.5a4 4 0 0 1 0 8H9l5.5 4h-3.8L6.5 14H8v4H5Z" fill="#fff" />,
      },
      "midjourney-bridge": {
        bg: "linear-gradient(155deg, #1f2940, #0d1220)",
        glyph: <path d="M4 17c4 2 12 2 16 0M6 15l5-10 2 10M13 15l4-7 1.5 7" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />,
      },
      "capcut-cloud": {
        bg: "linear-gradient(155deg, #1c2230, #0e1118)",
        glyph: <path d="M5 7h10l4 4v2l-4 4H5V7Zm3 3.5v3l6-1.5-6-1.5Z" fill="#fff" />,
      },
      pipedrive: {
        bg: "linear-gradient(155deg, #17a34a, #0e6930)",
        glyph: <path d="M9 19V7.5a4.5 4.5 0 1 1 3 8.1" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />,
      },
      lucidchart: {
        bg: "linear-gradient(155deg, #f97316, #c2410c)",
        glyph: <path d="M6 5h6v6H6V5Zm6 7h6v7h-6v-7Z" fill="#fff" opacity="0.95" />,
      },
      invision: {
        bg: "linear-gradient(155deg, #ff3366, #be123c)",
        glyph: <path d="M7.5 6.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Zm-1.2 4.8h2.4V18H6.3v-6.7Zm5.2 0h2.3v1.1c.6-.8 1.5-1.3 2.7-1.3 1.8 0 3 1.2 3 3.2V18h-2.4v-3.2c0-1-.5-1.6-1.4-1.6-.9 0-1.6.7-1.6 1.7V18h-2.6v-6.7Z" fill="#fff" />,
      },
    };
    const c = customMap[baseSlug]!;
    return (
      <div className={cls} style={tileStyle(c.bg)}>
        <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none">
          {c.glyph}
        </svg>
      </div>
    );
  }

  return null;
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
  const custom = renderCustomBrandTile(baseSlug, size, className);
  if (custom) return <>{custom}</>;

  const siKey = COMPOSIO_ICON_MAP[baseSlug];
  const vec = siKey ? BRAND_VECTORS[siKey] : undefined;
  const iconPx = Math.round(size * 0.56);

  if (vec) {
    const hex = `#${vec.h}`;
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
        className={cx("rounded-xl bevel-tile flex items-center justify-center shrink-0 overflow-hidden select-none", className)}
        style={{
          width: size,
          height: size,
          background: tileBg,
          boxShadow: `inset 0 1px 0 rgba(255,255,255,0.22), 0 4px 10px -4px ${lum < 0.16 ? "rgba(0,0,0,0.65)" : `${hex}55`}`,
        }}
        title={name}
      >
        <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" aria-hidden="true">
          <path d={vec.p} fill={glyphFill} />
        </svg>
      </div>
    );
  }

  const accent = fallbackColor(baseSlug);
  return (
    <div
      className={cx("rounded-xl bevel-tile flex items-center justify-center shrink-0 overflow-hidden select-none", className)}
      style={{
        width: size,
        height: size,
        background: `linear-gradient(155deg, ${accent}, color-mix(in oklab, ${accent} 55%, #0f172a))`,
      }}
      title={name}
    >
      <CategoryGlyph category={category} size={Math.round(size * 0.52)} />
    </div>
  );
}
