import { cx } from "../lib/format";
import agentsIcon from "../assets/icons3d/agents.png";
import browserIcon from "../assets/icons3d/browser.png";
import chatIcon from "../assets/icons3d/chat.png";
import composioIcon from "../assets/icons3d/composio.png";
import creditsIcon from "../assets/icons3d/credits.png";
import helpIcon from "../assets/icons3d/help.png";
import libraryIcon from "../assets/icons3d/library.png";
import moreIcon from "../assets/icons3d/more.png";
import providersIcon from "../assets/icons3d/providers.png";
import reaIcon from "../assets/icons3d/rea.png";
import scheduleIcon from "../assets/icons3d/schedule.png";
import settingsIcon from "../assets/icons3d/settings.png";
import skillsIcon from "../assets/icons3d/skills.png";
import tasksIcon from "../assets/icons3d/tasks.png";
import threadsIcon from "../assets/icons3d/threads.png";
import usageIcon from "../assets/icons3d/usage.png";
import workflowsIcon from "../assets/icons3d/workflows.png";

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

const ICON_URLS: Record<SectionIconId, string> = {
  chat: chatIcon,
  agents: agentsIcon,
  workflows: workflowsIcon,
  threads: threadsIcon,
  composio: composioIcon,
  schedule: scheduleIcon,
  usage: usageIcon,
  library: libraryIcon,
  providers: providersIcon,
  browser: browserIcon,
  tasks: tasksIcon,
  rea: reaIcon,
  skills: skillsIcon,
  help: helpIcon,
  settings: settingsIcon,
  more: moreIcon,
  credits: creditsIcon,
};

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
 * Renders 3dicons.co-matched dynamic-color transparent 3D icon renders
 * using Vite content-hashed asset URLs inside a 3D perspective stage.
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
        src={ICON_URLS[name]}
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
