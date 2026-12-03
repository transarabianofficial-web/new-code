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

interface ThemeGlow {
  glow: string;
}

const GLOWS: Record<SectionIconId, ThemeGlow> = {
  chat: { glow: "rgba(99,102,241,0.48)" },
  agents: { glow: "rgba(56,189,248,0.48)" },
  workflows: { glow: "rgba(139,92,246,0.48)" },
  threads: { glow: "rgba(99,102,241,0.48)" },
  composio: { glow: "rgba(124,58,237,0.48)" },
  schedule: { glow: "rgba(239,68,68,0.45)" },
  usage: { glow: "rgba(168,85,247,0.48)" },
  library: { glow: "rgba(245,158,11,0.48)" },
  providers: { glow: "rgba(148,163,184,0.45)" },
  browser: { glow: "rgba(56,189,248,0.48)" },
  tasks: { glow: "rgba(45,212,191,0.48)" },
  rea: { glow: "rgba(192,38,211,0.48)" },
  skills: { glow: "rgba(250,204,21,0.48)" },
  help: { glow: "rgba(34,211,238,0.48)" },
  settings: { glow: "rgba(249,115,22,0.45)" },
  more: { glow: "rgba(99,102,241,0.46)" },
  credits: { glow: "rgba(250,204,21,0.50)" },
};

/**
 * Renders authentic CC0 3D icon renders sourced from https://3dicons.co/
 * (dynamic-color series, transparent PNG) inside a 3D perspective stage.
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
  const dims =
    size === "xs"
      ? "h-7 w-7"
      : size === "sm"
        ? "h-9 w-9"
        : size === "md"
          ? "h-11 w-11"
          : "h-13 w-13";
  const glow = GLOWS[name].glow;

  return (
    <span
      className={cx(
        "icon3d-stage relative inline-flex items-center justify-center shrink-0 select-none transition-transform duration-150",
        dims,
        active && "scale-105",
        className,
      )}
    >
      {active && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full blur-md opacity-70"
          style={{ background: `radial-gradient(circle, ${glow} 0%, transparent 72%)` }}
        />
      )}
      <img
        src={`/icons/3d/${name}.png`}
        alt=""
        draggable={false}
        className="icon3d-img relative z-10 w-full h-full object-contain"
        style={{
          filter: active
            ? `drop-shadow(0 5px 10px rgba(0,0,0,0.55)) drop-shadow(0 0 8px ${glow})`
            : "drop-shadow(0 4px 7px rgba(0,0,0,0.42))",
        }}
      />
    </span>
  );
}
