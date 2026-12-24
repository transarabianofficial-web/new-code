import {
  Activity,
  ArrowUpRight,
  BarChart3,
  Bell,
  BellRing,
  Bookmark,
  Bot,
  Brain,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  Clock,
  Code2,
  Coins,
  Command,
  Cpu,
  CreditCard,
  Database,
  Download,
  Droplets,
  EyeOff,
  FileCode2,
  FileText,
  Film,
  FolderOpen,
  Gift,
  GitBranch,
  Globe,
  GraduationCap,
  HelpCircle,
  Image,
  KeyRound,
  Keyboard,
  Languages,
  Laptop,
  Layers,
  LayoutTemplate,
  Lock,
  Maximize2,
  MessageCircle,
  MessageSquarePlus,
  MessagesSquare,
  Mic,
  Monitor,
  Palette,
  PanelBottom,
  Paperclip,
  PlayCircle,
  Plug,
  PlugZap,
  PlusCircle,
  Power,
  Repeat,
  Server,
  Share2,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Table2,
  Terminal,
  UserRound,
  Users,
  Volume2,
  Wand2,
  Zap,
  type LucideIcon,
} from "lucide-react";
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
import teamsIcon from "../assets/icons3d/teams.png";
import threadsIcon from "../assets/icons3d/threads.png";
import usageIcon from "../assets/icons3d/usage.png";
import workflowsIcon from "../assets/icons3d/workflows.png";

export type SectionIconId =
  | "chat"
  | "agents"
  | "teams"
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
  teams: teamsIcon,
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
  teams: { glow: "rgba(139,92,246,0.52)" },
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
  const glow = active ? "var(--color-accent)" : GLOWS[name].glow;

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

export type SubIconId =
  | "general"
  | "appearance"
  | "notifications"
  | "voice"
  | "keyboard"
  | "profile"
  | "billing"
  | "invite"
  | "mobile"
  | "app-behavior"
  | "dynamic-island"
  | "agent-dock"
  | "computer-use"
  | "updates"
  | "server-general"
  | "providers"
  | "skills-mcp"
  | "server"
  | "conversations"
  | "permissions"
  | "privacy"
  | "automation"
  | "colors"
  | "language"
  | "alerts"
  | "device"
  | "speech"
  | "shortcuts"
  | "insights"
  | "teammates"
  | "activity"
  | "devices"
  | "power"
  | "layout"
  | "mcp"
  | "sparkles"
  | "pool"
  | "opensource"
  | "data"
  | "terminal"
  | "add-skill"
  | "all"
  | "unread"
  | "saved"
  | "recent"
  | "unfoldered"
  | "image"
  | "document"
  | "spreadsheet"
  | "code"
  | "media"
  | "templates"
  | "workflows"
  | "schedule"
  | "runs"
  | "model"
  | "agent"
  | "day"
  | "active"
  | "done"
  | "used"
  | "added"
  | "design"
  | "productivity"
  | "engineering"
  | "communication"
  | "social"
  | "commerce"
  | "connected"
  | "credits"
  | "changelog"
  | "attach"
  | "teach"
  | "side-question"
  | "new-chat"
  | "memory"
  | "browser-tabs"
  | "workspace"
  | "triggers"
  | "brand"
  | "teams"
  | "loop"
  | "harness"
  | "principles"
  | "online";

interface SubIconSpec {
  Icon: LucideIcon;
  from: string;
  to: string;
  glow: string;
}

const SUB_ICON_SPECS: Record<SubIconId, SubIconSpec> = {
  general: { Icon: SlidersHorizontal, from: "#6366f1", to: "#4338ca", glow: "rgba(99,102,241,0.45)" },
  appearance: { Icon: Palette, from: "#ec4899", to: "#a21caf", glow: "rgba(236,72,153,0.45)" },
  notifications: { Icon: Bell, from: "#f59e0b", to: "#dc2626", glow: "rgba(245,158,11,0.45)" },
  voice: { Icon: Mic, from: "#f43f5e", to: "#be123c", glow: "rgba(244,63,94,0.45)" },
  keyboard: { Icon: Keyboard, from: "#38bdf8", to: "#2563eb", glow: "rgba(56,189,248,0.45)" },
  profile: { Icon: UserRound, from: "#14b8a6", to: "#059669", glow: "rgba(20,184,166,0.45)" },
  billing: { Icon: CreditCard, from: "#facc15", to: "#ea580c", glow: "rgba(234,179,8,0.45)" },
  invite: { Icon: Gift, from: "#f472b6", to: "#e11d48", glow: "rgba(244,114,182,0.45)" },
  mobile: { Icon: Smartphone, from: "#38bdf8", to: "#4f46e5", glow: "rgba(56,189,248,0.45)" },
  "app-behavior": { Icon: Laptop, from: "#60a5fa", to: "#4338ca", glow: "rgba(96,165,250,0.45)" },
  "dynamic-island": { Icon: Sparkles, from: "#a855f7", to: "#6d28d9", glow: "rgba(168,85,247,0.48)" },
  "agent-dock": { Icon: PanelBottom, from: "#22d3ee", to: "#0284c7", glow: "rgba(34,211,238,0.45)" },
  "computer-use": { Icon: Globe, from: "#0ea5e9", to: "#0d9488", glow: "rgba(14,165,233,0.45)" },
  updates: { Icon: Download, from: "#22c55e", to: "#047857", glow: "rgba(34,197,94,0.45)" },
  "server-general": { Icon: ShieldCheck, from: "#6366f1", to: "#1d4ed8", glow: "rgba(99,102,241,0.45)" },
  providers: { Icon: KeyRound, from: "#06b6d4", to: "#4f46e5", glow: "rgba(6,182,212,0.45)" },
  "skills-mcp": { Icon: Wand2, from: "#f59e0b", to: "#ca8a04", glow: "rgba(245,158,11,0.48)" },
  server: { Icon: Server, from: "#f97316", to: "#dc2626", glow: "rgba(249,115,22,0.45)" },
  conversations: { Icon: MessagesSquare, from: "#6366f1", to: "#7c3aed", glow: "rgba(99,102,241,0.4)" },
  permissions: { Icon: Lock, from: "#10b981", to: "#0f766e", glow: "rgba(16,185,129,0.4)" },
  privacy: { Icon: EyeOff, from: "#8b5cf6", to: "#4338ca", glow: "rgba(139,92,246,0.4)" },
  automation: { Icon: Repeat, from: "#f97316", to: "#d97706", glow: "rgba(249,115,22,0.4)" },
  colors: { Icon: Droplets, from: "#ec4899", to: "#7c3aed", glow: "rgba(236,72,153,0.4)" },
  language: { Icon: Languages, from: "#0ea5e9", to: "#0891b2", glow: "rgba(14,165,233,0.4)" },
  alerts: { Icon: BellRing, from: "#fb923c", to: "#e11d48", glow: "rgba(251,146,60,0.4)" },
  device: { Icon: Monitor, from: "#60a5fa", to: "#334155", glow: "rgba(96,165,250,0.38)" },
  speech: { Icon: Volume2, from: "#ec4899", to: "#9333ea", glow: "rgba(236,72,153,0.4)" },
  shortcuts: { Icon: Command, from: "#3b82f6", to: "#4f46e5", glow: "rgba(59,130,246,0.4)" },
  insights: { Icon: BarChart3, from: "#8b5cf6", to: "#0284c7", glow: "rgba(139,92,246,0.4)" },
  teammates: { Icon: Users, from: "#38bdf8", to: "#4f46e5", glow: "rgba(56,189,248,0.4)" },
  activity: { Icon: Activity, from: "#10b981", to: "#0284c7", glow: "rgba(16,185,129,0.4)" },
  devices: { Icon: Smartphone, from: "#2563eb", to: "#0d9488", glow: "rgba(37,99,235,0.4)" },
  power: { Icon: Power, from: "#22c55e", to: "#0d9488", glow: "rgba(34,197,94,0.4)" },
  layout: { Icon: Maximize2, from: "#a855f7", to: "#db2777", glow: "rgba(168,85,247,0.4)" },
  mcp: { Icon: PlugZap, from: "#84cc16", to: "#059669", glow: "rgba(132,204,22,0.42)" },
  sparkles: { Icon: Sparkles, from: "#a855f7", to: "#ec4899", glow: "rgba(168,85,247,0.42)" },
  pool: { Icon: Layers, from: "#3b82f6", to: "#0891b2", glow: "rgba(59,130,246,0.4)" },
  opensource: { Icon: Cpu, from: "#10b981", to: "#0369a1", glow: "rgba(16,185,129,0.4)" },
  data: { Icon: Database, from: "#f59e0b", to: "#c2410c", glow: "rgba(245,158,11,0.4)" },
  terminal: { Icon: Terminal, from: "#06b6d4", to: "#059669", glow: "rgba(6,182,212,0.4)" },
  "add-skill": { Icon: PlusCircle, from: "#6366f1", to: "#0284c7", glow: "rgba(99,102,241,0.4)" },
  all: { Icon: Layers, from: "#6366f1", to: "#2563eb", glow: "rgba(99,102,241,0.4)" },
  unread: { Icon: BellRing, from: "#f59e0b", to: "#ea580c", glow: "rgba(245,158,11,0.42)" },
  saved: { Icon: Bookmark, from: "#0ea5e9", to: "#0284c7", glow: "rgba(14,165,233,0.42)" },
  recent: { Icon: Clock, from: "#8b5cf6", to: "#4f46e5", glow: "rgba(139,92,246,0.42)" },
  unfoldered: { Icon: FolderOpen, from: "#f59e0b", to: "#b45309", glow: "rgba(245,158,11,0.4)" },
  image: { Icon: Image, from: "#ec4899", to: "#e11d48", glow: "rgba(236,72,153,0.42)" },
  document: { Icon: FileText, from: "#38bdf8", to: "#1d4ed8", glow: "rgba(56,189,248,0.42)" },
  spreadsheet: { Icon: Table2, from: "#22c55e", to: "#15803d", glow: "rgba(34,197,94,0.42)" },
  code: { Icon: FileCode2, from: "#8b5cf6", to: "#4338ca", glow: "rgba(139,92,246,0.42)" },
  media: { Icon: Film, from: "#f43f5e", to: "#ea580c", glow: "rgba(244,63,94,0.42)" },
  templates: { Icon: LayoutTemplate, from: "#8b5cf6", to: "#c026d3", glow: "rgba(139,92,246,0.42)" },
  workflows: { Icon: GitBranch, from: "#8b5cf6", to: "#6d28d9", glow: "rgba(139,92,246,0.45)" },
  schedule: { Icon: CalendarClock, from: "#ef4444", to: "#d97706", glow: "rgba(239,68,68,0.42)" },
  runs: { Icon: PlayCircle, from: "#10b981", to: "#0f766e", glow: "rgba(16,185,129,0.42)" },
  model: { Icon: Cpu, from: "#06b6d4", to: "#4f46e5", glow: "rgba(6,182,212,0.42)" },
  agent: { Icon: Bot, from: "#38bdf8", to: "#2563eb", glow: "rgba(56,189,248,0.42)" },
  day: { Icon: CalendarDays, from: "#f59e0b", to: "#ea580c", glow: "rgba(245,158,11,0.42)" },
  active: { Icon: Zap, from: "#f59e0b", to: "#dc2626", glow: "rgba(245,158,11,0.42)" },
  done: { Icon: CheckCircle2, from: "#22c55e", to: "#059669", glow: "rgba(34,197,94,0.42)" },
  used: { Icon: ArrowUpRight, from: "#f43f5e", to: "#ea580c", glow: "rgba(244,63,94,0.4)" },
  added: { Icon: PlusCircle, from: "#10b981", to: "#0d9488", glow: "rgba(16,185,129,0.4)" },
  design: { Icon: Palette, from: "#d946ef", to: "#db2777", glow: "rgba(217,70,239,0.42)" },
  productivity: { Icon: CheckSquare, from: "#3b82f6", to: "#4338ca", glow: "rgba(59,130,246,0.42)" },
  engineering: { Icon: Code2, from: "#06b6d4", to: "#1d4ed8", glow: "rgba(6,182,212,0.42)" },
  communication: { Icon: MessageCircle, from: "#10b981", to: "#0284c7", glow: "rgba(16,185,129,0.42)" },
  social: { Icon: Share2, from: "#f43f5e", to: "#a21caf", glow: "rgba(244,63,94,0.45)" },
  commerce: { Icon: ShoppingBag, from: "#84cc16", to: "#15803d", glow: "rgba(132,204,22,0.42)" },
  connected: { Icon: Plug, from: "#22c55e", to: "#047857", glow: "rgba(34,197,94,0.42)" },
  credits: { Icon: Coins, from: "#eab308", to: "#d97706", glow: "rgba(234,179,8,0.45)" },
  changelog: { Icon: Sparkles, from: "#8b5cf6", to: "#7c3aed", glow: "rgba(139,92,246,0.42)" },
  attach: { Icon: Paperclip, from: "#38bdf8", to: "#1d4ed8", glow: "rgba(56,189,248,0.4)" },
  teach: { Icon: GraduationCap, from: "#f59e0b", to: "#c2410c", glow: "rgba(245,158,11,0.4)" },
  "side-question": { Icon: HelpCircle, from: "#06b6d4", to: "#0f766e", glow: "rgba(6,182,212,0.4)" },
  "new-chat": { Icon: MessageSquarePlus, from: "#6366f1", to: "#7c3aed", glow: "rgba(99,102,241,0.4)" },
  memory: { Icon: Brain, from: "#d946ef", to: "#6d28d9", glow: "rgba(217,70,239,0.42)" },
  "browser-tabs": { Icon: Globe, from: "#38bdf8", to: "#0369a1", glow: "rgba(56,189,248,0.4)" },
  workspace: { Icon: FolderOpen, from: "#f59e0b", to: "#b45309", glow: "rgba(245,158,11,0.4)" },
  triggers: { Icon: Zap, from: "#f97316", to: "#ca8a04", glow: "rgba(249,115,22,0.42)" },
  brand: { Icon: Sparkles, from: "#8b5cf6", to: "#db2777", glow: "rgba(139,92,246,0.42)" },
  teams: { Icon: Users, from: "#6366f1", to: "#a855f7", glow: "rgba(99,102,241,0.45)" },
  loop: { Icon: Repeat, from: "#10b981", to: "#0284c7", glow: "rgba(16,185,129,0.45)" },
  harness: { Icon: ShieldCheck, from: "#38bdf8", to: "#2563eb", glow: "rgba(56,189,248,0.45)" },
  principles: { Icon: Brain, from: "#ec4899", to: "#7c3aed", glow: "rgba(236,72,153,0.45)" },
  online: { Icon: Globe, from: "#14b8a6", to: "#0369a1", glow: "rgba(20,184,166,0.45)" },
};

const SUB_ICON_SIZES = {
  xs: { box: "h-4 w-4 rounded-[5px]", iconSize: 10 },
  pill: { box: "h-[18px] w-[18px] rounded-[5px]", iconSize: 11 },
  sm: { box: "h-[22px] w-[22px] rounded-[6.5px]", iconSize: 12.5 },
  md: { box: "h-7 w-7 rounded-[8px]", iconSize: 15 },
} as const;

/**
 * Compact 3D-beveled glossy icon tile for all app sub-menus, sub-tabs, and sub-section headers.
 */
export function SubSectionIcon({
  name,
  size = "sm",
  active = false,
  className,
}: {
  name: SubIconId;
  size?: "xs" | "pill" | "sm" | "md";
  active?: boolean;
  className?: string;
}) {
  const spec = SUB_ICON_SPECS[name];
  const dims = SUB_ICON_SIZES[size];
  const IconComp = spec.Icon;

  return (
    <span
      aria-hidden="true"
      className={cx(
        "relative inline-flex items-center justify-center shrink-0 overflow-hidden select-none transition-transform duration-150",
        dims.box,
        active && "scale-105",
        className,
      )}
      style={{
        background: `linear-gradient(145deg, ${spec.from} 0%, ${spec.to} 100%)`,
        boxShadow: active
          ? `inset 0 1px 0 rgba(255,255,255,0.45), inset 0 -1px 0 rgba(0,0,0,0.35), 0 3px 10px ${spec.glow}`
          : `inset 0 1px 0 rgba(255,255,255,0.35), inset 0 -1px 0 rgba(0,0,0,0.32), 0 1.5px 4px rgba(0,0,0,0.35)`,
      }}
    >
      <span
        className="pointer-events-none absolute inset-x-0 top-0 h-1/2 opacity-35"
        style={{ background: "linear-gradient(180deg, rgba(255,255,255,0.75) 0%, transparent 100%)" }}
      />
      <IconComp
        size={dims.iconSize}
        strokeWidth={2.25}
        className="relative z-10 text-white"
        style={{ filter: "drop-shadow(0 1px 1px rgba(0,0,0,0.4))" }}
      />
    </span>
  );
}
