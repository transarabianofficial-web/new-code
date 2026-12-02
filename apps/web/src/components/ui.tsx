import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { cx } from "../lib/format";

export interface AgentAvatarOption {
  id: string;
  label: string;
  path: string;
  accent: string;
}

export const AGENT_AVATARS: readonly AgentAvatarOption[] = [
  { id: "atlas", label: "Atlas · Architect", path: "/avatars/atlas.png", accent: "#6366f1" },
  { id: "scout", label: "Scout · Recon", path: "/avatars/scout.png", accent: "#10b981" },
  { id: "gem", label: "Gem · Crystal", path: "/avatars/gem.png", accent: "#8b5cf6" },
  { id: "forge", label: "Forge · Systems", path: "/avatars/forge.png", accent: "#f97316" },
  { id: "nova", label: "Nova · Studio", path: "/avatars/nova.png", accent: "#ec4899" },
  { id: "cipher", label: "Cipher · Sentinel", path: "/avatars/cipher.png", accent: "#06b6d4" },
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
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "soft";
  size?: "sm" | "md" | "lg" | "icon";
}) {
  const base =
    "inline-flex items-center justify-center gap-2 font-medium transition-all duration-150 disabled:opacity-40 disabled:pointer-events-none rounded-xl select-none active:scale-[0.98]";
  const sizes = { sm: "h-7.5 px-3 text-xs", md: "h-9 px-3.5 text-sm", lg: "h-11 px-5 text-sm", icon: "h-8 w-8" };
  const variants = {
    primary: "btn-primary-sheen text-white",
    secondary: "bg-[var(--chip-bg)] border border-[var(--line-strong)] text-ink-100 hover:bg-[var(--chip-hover)]",
    soft: "bg-ink-800 border border-[var(--line-subtle)] text-ink-100 hover:bg-ink-700",
    ghost: "text-ink-300 hover:text-ink-100 hover:bg-[var(--chip-bg)]",
    danger: "bg-[var(--danger-bg)] text-[var(--danger-fg)] border border-[var(--danger-border)] hover:brightness-110",
  };
  return (
    <button className={cx(base, sizes[size], variants[variant], className)} {...props}>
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
        "h-8 w-8 inline-flex items-center justify-center rounded-xl transition-all duration-150 active:scale-95",
        active
          ? "bg-[var(--chip-hover)] text-ink-100 border border-[var(--line-strong)]"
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
        "w-full h-9 px-3 rounded-xl bg-[var(--input-bg)] border border-[var(--line-strong)] text-sm text-ink-100 placeholder:text-ink-500 transition-all focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent)]/25",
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
        "w-full px-3 py-2.5 rounded-xl bg-[var(--input-bg)] border border-[var(--line-strong)] text-sm text-ink-100 placeholder:text-ink-500 resize-none transition-all focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent)]/25",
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
        "h-9 px-2.5 rounded-xl bg-[var(--input-bg)] border border-[var(--line-strong)] text-sm text-ink-100 transition-colors focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent)]/20",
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
    <span className={cx("inline-flex items-center gap-1 px-2 h-5 rounded-full text-[11px] font-medium border whitespace-nowrap shrink-0", tones[tone], className)}>
      {children}
    </span>
  );
}

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cx("rounded-2xl surface-card", className)}>{children}</div>;
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between mb-3">
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">{children}</h3>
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
            className="absolute inset-0 bg-black/70 backdrop-blur-md"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 440, damping: 32 }}
            className={cx("relative w-full rounded-2xl border border-[var(--line-strong)] glass-popover overflow-hidden", width)}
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
          "relative inline-flex items-center text-left h-5 w-9 rounded-full transition-all duration-150 shrink-0 mt-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]",
          checked
            ? "bg-[var(--color-accent)] shadow-[0_0_14px_color-mix(in_oklab,var(--color-accent)_55%,transparent)]"
            : "bg-ink-700 border border-[var(--line-strong)]",
        )}
      >
        <span
          className={cx(
            "pointer-events-none block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform duration-150",
            checked ? "translate-x-[18px]" : "translate-x-[3px]",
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
  size = 32,
  color,
  className,
}: {
  value: string;
  size?: number;
  color?: string;
  className?: string;
}) {
  const { src, fallbackText } = resolveAvatarSrc(value);
  const accent = color || "#7c6cff";
  const radius = size >= 48 ? "rounded-2xl" : size >= 28 ? "rounded-xl" : "rounded-lg";
  return (
    <div
      className={cx(
        radius,
        "relative flex items-center justify-center shrink-0 overflow-hidden border border-[var(--line-strong)] select-none",
        className,
      )}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.5),
        background: `radial-gradient(circle at 30% 25%, ${accent}38, rgba(10,12,20,0.92))`,
        boxShadow: size >= 32 ? `inset 0 1px 0 rgba(255,255,255,0.22), 0 6px 18px -6px ${accent}55` : `inset 0 1px 0 rgba(255,255,255,0.16)`,
      }}
    >
      {src ? (
        <img src={src} alt="" className="w-full h-full object-cover" draggable={false} />
      ) : (
        <span className="text-white font-semibold">{fallbackText}</span>
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/[0.12] via-transparent to-black/25" />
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
    <div className="grid grid-cols-6 gap-2">
      {AGENT_AVATARS.map((item) => {
        const active = resolved === item.path;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.path)}
            title={item.label}
            className={cx(
              "group flex flex-col items-center gap-1 p-1.5 rounded-xl border transition-all",
              active
                ? "border-[var(--color-accent)] bg-[var(--color-accent)]/15 shadow-[0_0_16px_rgba(124,108,255,0.28)]"
                : "border-[var(--line-subtle)] bg-[var(--chip-bg)] hover:bg-[var(--chip-hover)] hover:border-[var(--line-strong)]",
            )}
          >
            <Avatar value={item.path} size={40} color={item.accent} className="group-hover:scale-105 transition-transform" />
            <span className="text-[10px] text-ink-300 font-medium truncate max-w-full capitalize">{item.id}</span>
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
