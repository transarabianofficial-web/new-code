import React from "react";
import { cx } from "../lib/format";

export type SectionIconId =
  | "chat"
  | "agents"
  | "workflows"
  | "threads"
  | "composio"
  | "schedule"
  | "usage"
  | "library"
  | "providers"
  | "browser"
  | "tasks"
  | "rea"
  | "skills"
  | "help"
  | "settings"
  | "more"
  | "credits";

interface ThemeStop {
  top: string;
  bottom: string;
  glow: string;
}

const THEMES: Record<SectionIconId, ThemeStop> = {
  chat: { top: "#818cf8", bottom: "#4338ca", glow: "rgba(99,102,241,0.5)" },
  agents: { top: "#34d399", bottom: "#047857", glow: "rgba(16,185,129,0.5)" },
  workflows: { top: "#e879f9", bottom: "#7e22ce", glow: "rgba(192,38,211,0.5)" },
  threads: { top: "#38bdf8", bottom: "#0369a1", glow: "rgba(14,165,233,0.5)" },
  composio: { top: "#60a5fa", bottom: "#4f46e5", glow: "rgba(79,70,229,0.55)" },
  schedule: { top: "#fbbf24", bottom: "#d97706", glow: "rgba(245,158,11,0.5)" },
  usage: { top: "#2dd4bf", bottom: "#0f766e", glow: "rgba(20,184,166,0.5)" },
  library: { top: "#fb7185", bottom: "#be123c", glow: "rgba(244,63,94,0.5)" },
  providers: { top: "#facc15", bottom: "#ca8a04", glow: "rgba(234,179,8,0.5)" },
  browser: { top: "#38bdf8", bottom: "#1d4ed8", glow: "rgba(37,99,235,0.55)" },
  tasks: { top: "#fb923c", bottom: "#c2410c", glow: "rgba(249,115,22,0.5)" },
  rea: { top: "#c084fc", bottom: "#6d28d9", glow: "rgba(139,92,246,0.55)" },
  skills: { top: "#a78bfa", bottom: "#5b21b6", glow: "rgba(124,58,237,0.55)" },
  help: { top: "#22d3ee", bottom: "#0e7490", glow: "rgba(6,182,212,0.5)" },
  settings: { top: "#94a3b8", bottom: "#334155", glow: "rgba(100,116,139,0.45)" },
  more: { top: "#64748b", bottom: "#1e293b", glow: "rgba(71,85,105,0.45)" },
  credits: { top: "#f472b6", bottom: "#7c3aed", glow: "rgba(168,85,247,0.55)" },
};

/**
 * Tactile 3D beveled squircle section icon with multi-layered specular lighting,
 * cast inner drop shadow, and extruded 3D geometry per OpenCrew section.
 */
export function Section3DIcon({
  name,
  size = "sm",
  active = false,
  className,
}: {
  name: SectionIconId;
  size?: "xs" | "sm" | "md" | "lg";
  active?: boolean;
  className?: string;
}) {
  const t = THEMES[name];
  const dims =
    size === "xs"
      ? "h-6 w-6 rounded-lg"
      : size === "sm"
        ? "h-8 w-8 rounded-xl"
        : size === "md"
          ? "h-10 w-10 rounded-xl"
          : "h-11 w-11 rounded-2xl";
  const glyphSize = size === "xs" ? 14 : size === "sm" ? 17 : size === "md" ? 21 : 23;

  return (
    <span
      className={cx(
        "bevel-tile inline-flex items-center justify-center shrink-0 overflow-hidden select-none transition-transform duration-150",
        dims,
        active && "ring-2 ring-white/40",
        className,
      )}
      style={{
        background: `linear-gradient(155deg, ${t.top} 0%, ${t.bottom} 100%)`,
        boxShadow: active
          ? `inset 0 1.5px 0 rgba(255,255,255,0.45), inset 0 -2.5px 0 rgba(0,0,0,0.4), 0 8px 20px -4px ${t.glow}`
          : undefined,
      }}
    >
      {/* Top glossy bevel crescent */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0.5 top-0.5 h-[42%] rounded-t-[inherit] bg-gradient-to-b from-white/35 to-transparent"
      />
      <svg
        width={glyphSize}
        height={glyphSize}
        viewBox="0 0 24 24"
        fill="none"
        className="relative z-10 drop-shadow-[0_2px_2px_rgba(0,0,0,0.42)]"
      >
        <defs>
          <linearGradient id={`g-${name}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
            <stop offset="100%" stopColor="#dbeafe" stopOpacity="0.86" />
          </linearGradient>
        </defs>
        {render3DGlyph(name, `url(#g-${name})`)}
      </svg>
    </span>
  );
}

function render3DGlyph(name: SectionIconId, fill: string): React.ReactNode {
  switch (name) {
    case "chat":
      return (
        <>
          <path d="M5 6.5C5 5.12 6.12 4 7.5 4h9C17.88 4 19 5.12 19 6.5v6c0 1.38-1.12 2.5-2.5 2.5h-5.3l-3.9 3.1c-.45.36-1.1.04-1.1-.54V15C5.53 14.72 5 13.7 5 12.5v-6Z" fill={fill} />
          <circle cx="9.2" cy="9.5" r="1.15" fill="#4338ca" />
          <circle cx="12.2" cy="9.5" r="1.15" fill="#4338ca" />
          <circle cx="15.2" cy="9.5" r="1.15" fill="#4338ca" />
        </>
      );
    case "agents":
      return (
        <>
          <rect x="6.5" y="3" width="11" height="2" rx="1" fill="white" fillOpacity="0.7" />
          <rect x="4" y="6.5" width="16" height="12" rx="4.5" fill={fill} />
          <circle cx="9.2" cy="12" r="1.7" fill="#065f46" />
          <circle cx="14.8" cy="12" r="1.7" fill="#065f46" />
          <rect x="9.5" y="15" width="5" height="1.4" rx="0.7" fill="#065f46" fillOpacity="0.75" />
        </>
      );
    case "workflows":
      return (
        <>
          <rect x="3.5" y="4" width="6.5" height="6.5" rx="2" fill={fill} />
          <rect x="14" y="13.5" width="6.5" height="6.5" rx="2" fill={fill} />
          <rect x="14" y="4" width="6.5" height="6.5" rx="2" fill="white" fillOpacity="0.72" />
          <path d="M10 7.2h4M6.8 10.5v4.8c0 .8.65 1.45 1.45 1.45H14" stroke="white" strokeWidth="2.1" strokeLinecap="round" />
        </>
      );
    case "threads":
      return (
        <>
          <rect x="4" y="4" width="16" height="16" rx="4" fill={fill} />
          <path d="M8 9.2h8M8 12.8h8M8 16.2h5" stroke="#0369a1" strokeWidth="2" strokeLinecap="round" />
        </>
      );
    case "composio":
      return (
        <>
          <path d="M9 4v3.5M15 4v3.5" stroke="white" strokeWidth="2.3" strokeLinecap="round" />
          <path d="M6.5 7.5h11v4.2a5.5 5.5 0 0 1-11 0V7.5Z" fill={fill} />
          <path d="M12 17.2V21" stroke="white" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="12" cy="11.5" r="1.6" fill="#4338ca" />
        </>
      );
    case "schedule":
      return (
        <>
          <rect x="4" y="5.5" width="16" height="14.5" rx="3.5" fill={fill} />
          <rect x="4" y="5.5" width="16" height="4.2" rx="2" fill="#92400e" fillOpacity="0.45" />
          <circle cx="12" cy="14" r="3.4" fill="#b45309" fillOpacity="0.55" />
          <path d="M12 12.2v2l1.4.9" stroke="white" strokeWidth="1.7" strokeLinecap="round" />
        </>
      );
    case "usage":
      return (
        <>
          <rect x="4.5" y="13" width="4" height="7" rx="1.5" fill="white" fillOpacity="0.82" />
          <rect x="10" y="9" width="4" height="11" rx="1.5" fill={fill} />
          <rect x="15.5" y="4.5" width="4" height="15.5" rx="1.5" fill="white" />
        </>
      );
    case "library":
      return (
        <>
          <path d="M4 7.5C4 6.12 5.12 5 6.5 5H10l1.8 2H17.5C18.88 7 20 8.12 20 9.5v7C20 17.88 18.88 19 17.5 19h-11C5.12 19 4 17.88 4 16.5v-9Z" fill={fill} />
          <rect x="7" y="10.5" width="10" height="5" rx="1.5" fill="#9f1239" fillOpacity="0.4" />
        </>
      );
    case "providers":
      return (
        <>
          <circle cx="8.8" cy="12" r="4.2" fill={fill} />
          <circle cx="8.8" cy="12" r="1.5" fill="#a16207" />
          <path d="M12.5 12h7v3M16.8 12v2.2" stroke="white" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case "browser":
      return (
        <>
          <circle cx="12" cy="12" r="7.5" fill={fill} />
          <ellipse cx="12" cy="12" rx="3.4" ry="7.3" stroke="#1d4ed8" strokeWidth="1.6" />
          <path d="M4.8 12h14.4M6.2 8.2h11.6M6.2 15.8h11.6" stroke="#1d4ed8" strokeWidth="1.4" />
        </>
      );
    case "tasks":
      return (
        <path d="M13.5 3.5L6.2 13h5.1l-.8 7.5L17.8 11h-5.1l.8-7.5Z" fill={fill} stroke="white" strokeWidth="0.6" strokeLinejoin="round" />
      );
    case "rea":
      return (
        <>
          <path d="M12 3.5L19.5 8v8L12 20.5 4.5 16V8L12 3.5Z" fill={fill} />
          <path d="M12 3.5V12l7.5-4M12 12l-7.5-4M12 12v8.5" stroke="#5b21b6" strokeWidth="1.5" strokeLinejoin="round" />
        </>
      );
    case "skills":
    case "credits":
      return (
        <path
          d="M12 3.5l2.2 5.4 5.8.6-4.4 3.9 1.3 5.7-4.9-3-4.9 3 1.3-5.7L4 9.5l5.8-.6L12 3.5Z"
          fill={fill}
          stroke="white"
          strokeWidth="0.6"
          strokeLinejoin="round"
        />
      );
    case "help":
      return (
        <>
          <circle cx="12" cy="12" r="7.5" fill={fill} />
          <path d="M9.7 9.6a2.3 2.3 0 1 1 3.5 2c-.8.5-1.2 1-1.2 1.9" stroke="#0e7490" strokeWidth="2.1" strokeLinecap="round" />
          <circle cx="12" cy="16.5" r="1.1" fill="#0e7490" />
        </>
      );
    case "settings":
      return (
        <>
          <path
            d="M12 4.2l1.6 1.7 2.3-.4.8 2.2 2.2.9-.4 2.3 1.7 1.6-1.7 1.6.4 2.3-2.2.9-.8 2.2-2.3-.4L12 19.8l-1.6-1.7-2.3.4-.8-2.2-2.2-.9.4-2.3L3.8 12l1.7-1.6-.4-2.3 2.2-.9.8-2.2 2.3.4L12 4.2Z"
            fill={fill}
          />
          <circle cx="12" cy="12" r="2.8" fill="#334155" />
        </>
      );
    case "more":
      return (
        <>
          <rect x="4.5" y="4.5" width="6.2" height="6.2" rx="1.8" fill={fill} />
          <rect x="13.3" y="4.5" width="6.2" height="6.2" rx="1.8" fill="white" fillOpacity="0.72" />
          <rect x="4.5" y="13.3" width="6.2" height="6.2" rx="1.8" fill="white" fillOpacity="0.72" />
          <rect x="13.3" y="13.3" width="6.2" height="6.2" rx="1.8" fill={fill} />
        </>
      );
  }
}
