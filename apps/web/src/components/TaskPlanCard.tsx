import React, { useState } from "react";
import { CheckCircle2, ChevronDown, Circle, Loader2 } from "lucide-react";
import type { TaskPlan } from "@opencrew/contracts";

/** A plan is the agent/provider's report, not independent proof of execution. */
export function TaskPlanCard({ plan }: { plan?: TaskPlan }) {
  const [open, setOpen] = useState(true);
  if (!plan?.entries?.length) return null;
  const completed = plan.entries.filter((entry) => entry.status === "completed").length;
  return (
    <section className="my-2 rounded-xl border border-[var(--line-subtle)] bg-[var(--panel-surface)] p-3" aria-label="Agent reported task plan">
      <button type="button" onClick={() => setOpen(value => !value)} aria-expanded={open} className="flex w-full items-center justify-between gap-3 text-left text-xs font-semibold text-ink-100">
        <span>Tasks</span>
        <span className="flex items-center gap-2 text-ink-400 font-normal">{completed}/{plan.entries.length} <ChevronDown size={14} className={open ? "" : "-rotate-90"} /></span>
      </button>
      {open && <>
        <ol className="mt-3 space-y-2">
          {plan.entries.map((entry, index) => <li key={`${index}-${entry.title}`} className="flex items-start gap-2 text-xs leading-relaxed text-ink-200">
            {entry.status === "completed" ? <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-400" /> : entry.status === "in_progress" ? <Loader2 size={14} className={`mt-0.5 shrink-0 text-[var(--color-accent-soft)] ${plan.ended ? "" : "animate-spin"}`} /> : <Circle size={14} className="mt-0.5 shrink-0 text-ink-500" />}
            <span><span className="sr-only">{entry.status.replace("_", " ")}: </span>{entry.title}</span>
          </li>)}
        </ol>
        <p className="mt-3 text-[10px] text-ink-500">{plan.ended ? "Last reported progress" : "Agent-reported progress"} · not independently verified</p>
      </>}
    </section>
  );
}
