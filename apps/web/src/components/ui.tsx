import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { cx } from "../lib/format";
import { Section3DIcon, SubSectionIcon, type SectionIconId, type SubIconId } from "./Bevel3DIcons";
import { LivingEyesOverlay, useLivingAgent } from "./AgentLivingAvatar";
import { triggerAnimePop } from "./MotionStudio";

export interface AgentAvatarOption {
  id: string;
  label: string;
  path: string;
  accent: string;
}

export const AGENT_AVATARS: readonly AgentAvatarOption[] = [
  { id: "01", label: "AGENT 01 · Headphones", path: "/avatars/atlas.png", accent: "#2563eb" },
  { id: "02", label: "AGENT 02 · Top Hat", path: "/avatars/scout.png", accent: "#84cc16" },
  { id: "03", label: "AGENT 03 · Glasses", path: "/avatars/gem.png", accent: "#eab308" },
  { id: "04", label: "AGENT 04 · Hard Hat", path: "/avatars/forge.png", accent: "#ef4444" },
  { id: "05", label: "AGENT 05 · Sunhat", path: "/avatars/nova.png", accent: "#ec4899" },
  { id: "06", label: "AGENT 06 · Beanie", path: "/avatars/cipher.png", accent: "#8b5cf6" },
] as const;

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
  if (raw.startsWith("/avatars/") || raw.startsWith("data:") || raw.startsWith("http://") || raw.startsWith("https://")) {
    return { src: raw, fallbackText: "" };
  }
  const mapped = LEGACY_EMOJI_AVATAR_MAP[raw];
  if (mapped) return { src: mapped, fallbackText: "" };
  return { fallbackText: raw };
}

export function Button({
  children,
  variant = "secondary",
  size = "md",
  className,
  onClick,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "soft";
  size?: "sm" | "md" | "lg" | "icon";
}) {
  const base =
    "inline-flex items-center justify-center gap-2 font-medium transition-all duration-150 disabled:opacity-40 disabled:pointer-events-none rounded-xl select-none";
  const sizes = { sm: "h-8 px-3 text-xs", md: "h-9 px-3.5 text-sm", lg: "h-11 px-5 text-sm", icon: "h-8 w-8" };
  const variants = {
    primary: "btn-primary-sheen text-white",
    secondary: "bevel-btn text-ink-100",
    soft: "bevel-btn text-ink-100",
    ghost: "text-ink-300 hover:text-ink-100 hover:bg-[var(--chip-bg)] active:translate-y-[1px]",
    danger: "bg-[var(--danger-bg)] text-[var(--danger-fg)] border border-[var(--danger-border)] shadow-[inset_0_1px_0_rgba(255,255,255,0.14),inset_0_-2px_0_rgba(0,0,0,0.3)] hover:brightness-110 active:translate-y-[1px]",
  };
  return (
    <button
      className={cx(base, sizes[size], variants[variant], className)}
      onClick={(e) => {
        if (variant === "primary") triggerAnimePop(e.currentTarget);
        onClick?.(e);
      }}
      {...props}
    >
      {children}
    </button>
  );
}

export const IconButton = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }
>(function IconButton({ label, active, children, className, ...props }, ref) {
  return (
    <button
      ref={ref}
      aria-label={label}
      title={label}
      className={cx(
        "h-8 w-8 inline-flex items-center justify-center rounded-xl transition-all duration-150 active:translate-y-[1px]",
        active
          ? "bevel-pill text-ink-100"
          : "text-ink-300 hover:text-ink-100 hover:bg-[var(--chip-bg)]",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
});

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cx(
        "w-full h-9 px-3 rounded-xl bevel-input text-sm text-ink-100 placeholder:text-ink-500 transition-all focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent)]/25",
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cx(
        "w-full px-3 py-2.5 rounded-xl bevel-input text-sm text-ink-100 placeholder:text-ink-500 resize-none transition-all focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent)]/25",
        className,
      )}
      {...props}
    />
  );
}

export function Select({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cx(
        "h-9 px-2.5 rounded-xl bevel-input text-sm text-ink-100 transition-colors focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent)]/20",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode;
  tone?: "neutral" | "green" | "yellow" | "red" | "purple" | "blue";
  className?: string;
}) {
  const tones = {
    neutral: "bg-[var(--badge-neutral-bg)] text-[var(--badge-neutral-fg)] border-[var(--badge-neutral-border)]",
    green: "bg-[var(--badge-green-bg)] text-[var(--badge-green-fg)] border-[var(--badge-green-border)]",
    yellow: "bg-[var(--badge-yellow-bg)] text-[var(--badge-yellow-fg)] border-[var(--badge-yellow-border)]",
    red: "bg-[var(--badge-red-bg)] text-[var(--badge-red-fg)] border-[var(--badge-red-border)]",
    purple: "bg-[var(--badge-purple-bg)] text-[var(--badge-purple-fg)] border-[var(--badge-purple-border)]",
    blue: "bg-[var(--badge-blue-bg)] text-[var(--badge-blue-fg)] border-[var(--badge-blue-border)]",
  };
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 px-2 h-5 rounded-full text-[11px] font-medium border whitespace-nowrap shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_2px_4px_-2px_rgba(0,0,0,0.3)]",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Card({
  children,
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx("rounded-2xl bevel-card", className)} {...props}>
      {children}
    </div>
  );
}

export function SectionHeader({
  icon,
  title,
  subtitle,
  actions,
}: {
  icon: SectionIconId;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 pb-2">
      <div className="flex items-center gap-3.5 min-w-0">
        <Section3DIcon name={icon} size="lg" active />
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-ink-100 truncate">{title}</h1>
          {subtitle && <p className="text-xs text-ink-400 mt-0.5 leading-relaxed">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SectionTitle({
  icon,
  children,
  action,
}: {
  icon?: SubIconId;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between mb-3">
      <h3 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-ink-300">
        {icon && <SubSectionIcon name={icon} size="xs" />}
        <span>{children}</span>
      </h3>
      {action}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  width = "max-w-lg",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  width?: string;
}) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 440, damping: 32 }}
            className={cx("relative w-full rounded-2xl glass-popover overflow-hidden", width)}
          >
            <div className="flex items-center justify-between px-5 h-14 border-b border-[var(--line-subtle)]">
              <h2 className="text-sm font-semibold tracking-tight">{title}</h2>
              <IconButton label="Close" onClick={onClose}>
                ✕
              </IconButton>
            </div>
            <div className="p-5 max-h-[75vh] overflow-y-auto">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  const toggle = () => {
    if (!disabled) onChange(!checked);
  };
  return (
    <div
      onClick={toggle}
      className={cx(
        "flex items-start justify-between gap-4 py-2.5 select-none",
        disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer",
      )}
    >
      <div className="min-w-0 flex-1">
        <span className="block text-sm text-ink-100">{label}</span>
        {description && <span className="block text-xs text-ink-400 mt-0.5 leading-relaxed">{description}</span>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          toggle();
        }}
        className={cx(
          "relative inline-flex items-center text-left h-5.5 w-10 rounded-full transition-all duration-150 shrink-0 mt-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]",
          checked
            ? "bg-[var(--color-accent)] border border-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_0_14px_color-mix(in_oklab,var(--color-accent)_55%,transparent)]"
            : "bevel-input",
        )}
      >
        <span
          className={cx(
            "pointer-events-none block h-4 w-4 rounded-full bg-white shadow-[0_2px_4px_rgba(0,0,0,0.4)] transition-transform duration-150",
            checked ? "translate-x-[20px]" : "translate-x-[3px]",
          )}
        />
      </button>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="h-full flex flex-col items-center justify-center text-center px-8 py-16">
      <div className="mb-4 flex items-center justify-center">{icon}</div>
      <h2 className="text-lg font-semibold text-ink-100 tracking-tight">{title}</h2>
      <p className="text-sm text-ink-400 max-w-sm mt-1.5 leading-relaxed">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span className={cx("inline-block h-3.5 w-3.5 rounded-full border-2 border-ink-400 border-t-transparent animate-spin", className)} />;
}

export function Avatar({
  value,
  size = 36,
  color,
  status,
  interactive = true,
  className,
}: {
  value: string;
  size?: number;
  color?: string;
  status?: string;
  interactive?: boolean;
  className?: string;
}) {
  const { src, fallbackText } = resolveAvatarSrc(value);
  const accent = color || "#6c5ce7";
  const living = useLivingAgent({ src, status, interactive, maxTiltDeg: 14 });

  if (!src) {
    return (
      <div
        className={cx(
          "rounded-2xl relative flex items-center justify-center shrink-0 border border-[var(--line-strong)] bevel-pill select-none",
          className,
        )}
        style={{ width: size, height: size, fontSize: Math.round(size * 0.5) }}
      >
        <span className="text-ink-100 font-semibold">{fallbackText}</span>
      </div>
    );
  }

  return (
    <div
      ref={living.rootRef}
      data-agent-living="1"
      data-blinking={living.blinking ? "1" : "0"}
      data-working={living.working ? "1" : "0"}
      data-gaze={`${living.gaze.nx.toFixed(2)},${living.gaze.ny.toFixed(2)}`}
      className={cx(
        "agent-3d-scene relative flex items-center justify-center shrink-0 select-none touch-none",
        className,
      )}
      style={{ width: size, height: size }}
    >
      <div
        className="relative w-full h-full aspect-square transition-transform duration-150 ease-out"
        style={{
          transform: `perspective(520px) translate3d(${living.moveX.toFixed(2)}px, ${living.moveY.toFixed(2)}px, ${living.pointerActive ? 12 : 6}px) rotateX(${living.tiltRx.toFixed(2)}deg) rotateY(${living.tiltRy.toFixed(2)}deg) scale(${living.pointerActive ? 1.07 : 1})`,
          filter: `drop-shadow(0 ${Math.max(4, Math.round(size * 0.13))}px ${Math.max(6, Math.round(size * 0.22))}px rgba(0,0,0,0.52)) drop-shadow(0 0 ${Math.max(5, Math.round(size * 0.16))}px ${accent}38)`,
        }}
      >
        <img src={src} alt="" draggable={false} className="w-full h-full object-contain" />
        {living.rig && (
          <LivingEyesOverlay
            rig={living.rig}
            gaze={living.gaze}
            blinking={living.blinking}
            pointerActive={living.pointerActive}
          />
        )}
      </div>
    </div>
  );
}

/**
 * Large interactive 3D perspective stage for transparent agent characters:
 * cursor/touch gaze tracking, 3D tilt & lean toward pointer, natural & working eye blinks,
 * ambient rim glow, Z-pop elevation, and ground shadow disc.
 */
export function AgentStage3D({
  value,
  size = 152,
  color,
  status,
  className,
  interactive = true,
}: {
  value: string;
  size?: number;
  color?: string;
  status?: string;
  className?: string;
  interactive?: boolean;
}) {
  const { src, fallbackText } = resolveAvatarSrc(value);
  const accent = color || "#6c5ce7";
  const living = useLivingAgent({ src, status, interactive, maxTiltDeg: 17 });

  return (
    <div
      ref={living.rootRef}
      data-agent-living="1"
      data-blinking={living.blinking ? "1" : "0"}
      data-working={living.working ? "1" : "0"}
      data-gaze={`${living.gaze.nx.toFixed(2)},${living.gaze.ny.toFixed(2)}`}
      className={cx(
        "agent-3d-scene relative flex items-center justify-center shrink-0 select-none touch-none cursor-grab active:cursor-grabbing",
        className,
      )}
      style={{ width: size, height: Math.round(size * 1.06) }}
    >
      {/* Ambient 3D backdrop aura behind Z-plane (smooth non-blurred radial falloff prevents preserve-3d box clipping) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-6 rounded-full opacity-75 transition-opacity duration-300"
        style={{
          background: `radial-gradient(circle at 50% 46%, ${accent}48 0%, ${accent}18 38%, transparent 66%)`,
          transform: "translateZ(-28px)",
        }}
      />

      {/* Orbital 3D ring */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-3 rounded-full border border-white/10"
        style={{
          transform: "translateZ(-16px) rotateX(68deg)",
          boxShadow: `0 0 24px -4px ${accent}55, inset 0 0 18px ${accent}25`,
        }}
      />

      {/* Ground perspective shadow */}
      <div
        aria-hidden="true"
        className="agent-3d-shadow pointer-events-none absolute bottom-1 left-1/2 rounded-full blur-md"
        style={{
          width: Math.round(size * 0.62),
          height: Math.round(size * 0.16),
          background: `radial-gradient(ellipse at center, rgba(0,0,0,0.68) 0%, ${accent}33 55%, transparent 80%)`,
        }}
      />

      {/* Floating 3D Character (exact 1:1 square inner stage so eye SVG aligns cleanly) */}
      <div
        className={cx("agent-3d-stage relative z-10 w-[90%] aspect-square flex items-center justify-center", !living.pointerActive && "agent-3d-float")}
        style={
          living.pointerActive
            ? {
                transform: `translate3d(${(living.moveX * 1.4).toFixed(2)}px, ${(living.moveY * 1.4).toFixed(2)}px, 34px) scale(1.06) rotateX(${living.tiltRx.toFixed(2)}deg) rotateY(${living.tiltRy.toFixed(2)}deg)`,
              }
            : undefined
        }
      >
        {src ? (
          <div className="relative w-full h-full aspect-square">
            <img
              src={src}
              alt=""
              draggable={false}
              className="w-full h-full object-contain"
            />
            {living.rig && (
              <LivingEyesOverlay
                rig={living.rig}
                gaze={living.gaze}
                blinking={living.blinking}
                pointerActive={living.pointerActive}
              />
            )}
          </div>
        ) : (
          <span className="text-4xl font-semibold text-ink-100">{fallbackText}</span>
        )}
      </div>

      {/* Live status pulse indicator on the 3D floor */}
      {living.working && (
        <span
          aria-hidden="true"
          className="absolute bottom-2 right-3 h-3.5 w-3.5 rounded-full bg-amber-400 border-2 border-ink-950 pulse-dot z-20"
        />
      )}
    </div>
  );
}

export function AvatarPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (path: string) => void;
}) {
  const resolved = resolveAvatarSrc(value).src;
  return (
    <div className="grid grid-cols-6 gap-2.5">
      {AGENT_AVATARS.map((item) => {
        const active = resolved === item.path;
        return (
          <button
            key={item.id}
            type="button"
            onClick={(e) => {
              triggerAnimePop(e.currentTarget);
              onChange(item.path);
            }}
            title={item.label}
            className={cx(
              "group flex flex-col items-center gap-1 p-2 rounded-2xl border transition-all",
              active
                ? "bevel-card border-[var(--color-accent)] ring-2 ring-[var(--color-accent)]/40"
                : "bevel-btn",
            )}
          >
            <Avatar value={item.path} size={54} color={item.accent} className="group-hover:scale-110 transition-transform" />
            <span className="text-[10px] text-ink-200 font-semibold tracking-wider truncate max-w-full">AGENT {item.id}</span>
          </button>
        );
      })}
    </div>
  );
}

export function StatusDot({ status, className }: { status: string; className?: string }) {
  const tone =
    status === "working" || status === "running"
      ? "bg-amber-400 pulse-dot shadow-[0_0_8px_rgba(251,191,36,0.75)]"
      : status === "queued"
        ? "bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.65)]"
        : status === "error" || status === "failed" || status === "limited"
          ? "bg-red-400 shadow-[0_0_8px_rgba(248,113,113,0.65)]"
          : status === "waiting-approval" || status === "waiting-input"
            ? "bg-violet-400 shadow-[0_0_8px_rgba(167,139,250,0.65)]"
            : status === "stopped"
              ? "bg-ink-500"
              : "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.65)]";
  return <span className={cx("inline-block h-2 w-2 rounded-full", tone, className)} />;
}
