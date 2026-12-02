import React from "react";
import { cx } from "../lib/format";

export function Button({ children, variant = "secondary", size = "md", className, ...props }:
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary"|"secondary"|"ghost"|"danger"|"soft"; size?: "sm"|"md"|"lg"|"icon" }) {
  const base = "inline-flex items-center justify-center gap-2 font-medium transition-colors disabled:opacity-40 disabled:pointer-events-none rounded-lg select-none";
  const sizes = { sm: "h-7 px-2.5 text-xs", md: "h-9 px-3.5 text-sm", lg: "h-11 px-5 text-sm", icon: "h-8 w-8" };
  const variants = {
    primary: "bg-[var(--color-accent)] text-white hover:bg-[var(--color-accent-soft)]",
    secondary: "bg-ink-800 border border-ink-700 text-ink-100 hover:bg-ink-700",
    soft: "bg-ink-800/70 text-ink-100 hover:bg-ink-700",
    ghost: "text-ink-300 hover:text-ink-100 hover:bg-ink-800",
    danger: "bg-red-500/15 text-red-300 border border-red-500/30 hover:bg-red-500/25",
  };
  return <button className={cx(base, sizes[size], variants[variant], className)} {...props}>{children}</button>;
}

export function IconButton({ label, active, children, className, ...props }:
  React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button aria-label={label} title={label}
      className={cx(
        "h-8 w-8 inline-flex items-center justify-center rounded-lg transition-colors",
        active ? "bg-ink-800 text-ink-100" : "text-ink-300 hover:text-ink-100 hover:bg-ink-800",
        className,
      )}
      {...props}>{children}</button>
  );
}

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx("w-full h-9 px-3 rounded-lg bg-ink-900 border border-ink-700 text-sm text-ink-100 placeholder:text-ink-400 focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent)]/20", className)} {...props} />;
}

export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx("w-full px-3 py-2 rounded-lg bg-ink-900 border border-ink-700 text-sm text-ink-100 placeholder:text-ink-400 resize-none focus:outline-none focus:border-[var(--color-accent)] focus:ring-2 focus:ring-[var(--color-accent)]/20", className)} {...props} />;
}

export function Select({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx("h-9 px-2.5 rounded-lg bg-ink-900 border border-ink-700 text-sm text-ink-100 focus:outline-none focus:border-[var(--color-accent)]", className)} {...props}>
      {children}
    </select>
  );
}

export function Badge({ children, tone = "neutral", className }: { children: React.ReactNode; tone?: "neutral"|"green"|"yellow"|"red"|"purple"|"blue"; className?: string }) {
  const tones = {
    neutral: "bg-ink-800 text-ink-300 border-ink-700",
    green: "bg-emerald-500/10 text-emerald-300 border-emerald-500/25",
    yellow: "bg-amber-500/10 text-amber-300 border-amber-500/25",
    red: "bg-red-500/10 text-red-300 border-red-500/25",
    purple: "bg-violet-500/10 text-violet-300 border-violet-500/25",
    blue: "bg-sky-500/10 text-sky-300 border-sky-500/25",
  };
  return <span className={cx("inline-flex items-center gap-1 px-2 h-5 rounded-full text-[11px] font-medium border", tones[tone], className)}>{children}</span>;
}

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cx("rounded-xl border border-ink-800 bg-ink-850", className)}>{children}</div>;
}

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return <div className="flex items-center justify-between mb-3"><h3 className="text-xs font-semibold uppercase tracking-wider text-ink-400">{children}</h3>{action}</div>;
}

export function Modal({ open, onClose, title, children, width = "max-w-lg" }: {
  open: boolean; onClose: () => void; title: string; children: React.ReactNode; width?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className={cx("relative w-full rounded-2xl border border-ink-700 bg-ink-850 shadow-2xl fade-in", width)}>
        <div className="flex items-center justify-between px-5 h-14 border-b border-ink-800">
          <h2 className="text-sm font-semibold">{title}</h2>
          <IconButton label="Close" onClick={onClose}>✕</IconButton>
        </div>
        <div className="p-5 max-h-[75vh] overflow-y-auto">{children}</div>
      </div>
    </div>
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
          "relative inline-flex items-center text-left h-5 w-9 rounded-full transition-colors shrink-0 mt-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]",
          checked ? "bg-[var(--color-accent)]" : "bg-ink-700 border border-ink-600",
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

export function EmptyState({ icon, title, body, action }: { icon: React.ReactNode; title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="h-full flex flex-col items-center justify-center text-center px-8 py-16">
      <div className="text-4xl mb-4 opacity-80">{icon}</div>
      <h2 className="text-lg font-semibold text-ink-100">{title}</h2>
      <p className="text-sm text-ink-400 max-w-sm mt-1.5 leading-relaxed">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span className={cx("inline-block h-3.5 w-3.5 rounded-full border-2 border-ink-500 border-t-transparent animate-spin", className)} />;
}

export function Avatar({ value, size = 32, color }: { value: string; size?: number; color?: string }) {
  const isImage = value.startsWith("data:") || value.startsWith("http");
  return (
    <div className="rounded-xl flex items-center justify-center shrink-0 overflow-hidden border border-white/10"
      style={{ width: size, height: size, fontSize: size * 0.52, background: color ? `${color}22` : "var(--color-ink-800)" }}>
      {isImage ? <img src={value} alt="" className="w-full h-full object-cover" /> : value}
    </div>
  );
}

export function StatusDot({ status, className }: { status: string; className?: string }) {
  const tone =
    status === "working" || status === "running" ? "bg-amber-400 pulse-dot"
    : status === "queued" ? "bg-sky-400"
    : status === "error" || status === "failed" || status === "limited" ? "bg-red-400"
    : status === "waiting-approval" || status === "waiting-input" ? "bg-violet-400"
    : status === "stopped" ? "bg-ink-500"
    : "bg-emerald-400";
  return <span className={cx("inline-block h-2 w-2 rounded-full", tone, className)} />;
}
