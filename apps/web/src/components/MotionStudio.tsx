import React, { useEffect, useRef } from "react";
import { animate, stagger } from "animejs";
import { motion, AnimatePresence } from "motion/react";

/**
 * Interactive 3D Beveled Voice Orb + Anime.js equalizer bars for Voice Conversations.
 * Built purely with CSS 3D bevels, Motion.js, and Anime.js (no Three.js/WebGL background).
 */
export function VoiceOrbCanvas({ phase }: { phase: "idle" | "listening" | "thinking" | "speaking" }) {
  const orbRef = useRef<HTMLDivElement>(null);
  const barsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const orb = orbRef.current;
    if (!orb) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    const anim = animate(orb, {
      scale: phase === "speaking" ? [1, 1.09] : phase === "listening" ? [1, 1.06] : [1, 1.025],
      duration: phase === "speaking" ? 420 : phase === "listening" ? 640 : 1200,
      direction: "alternate",
      loop: true,
      ease: "inOutSine",
    });

    return () => {
      anim.pause();
    };
  }, [phase]);

  useEffect(() => {
    const barsEl = barsRef.current;
    if (!barsEl) return;
    const bars = Array.from(barsEl.querySelectorAll<HTMLElement>("[data-bar]"));
    if (bars.length === 0) return;

    const anim = animate(bars, {
      scaleY: phase === "idle" ? [0.35, 0.55] : phase === "thinking" ? [0.45, 1.1] : [0.32, 1.6],
      opacity: phase === "idle" ? [0.45, 0.72] : [0.58, 1],
      duration: phase === "speaking" ? 300 : phase === "listening" ? 420 : 650,
      delay: stagger(55, { from: "center" }),
      direction: "alternate",
      loop: true,
      ease: "inOutSine",
    });

    return () => {
      anim.pause();
    };
  }, [phase]);

  const palette =
    phase === "listening"
      ? "from-teal-300 via-cyan-500 to-blue-700"
      : phase === "speaking"
        ? "from-rose-400 via-fuchsia-500 to-indigo-700"
        : phase === "thinking"
          ? "from-amber-300 via-orange-500 to-violet-700"
          : "from-violet-400 via-indigo-500 to-slate-800";

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative h-[160px] w-[160px] flex items-center justify-center">
        <div
          className="absolute inset-4 rounded-full blur-2xl opacity-55 transition-colors duration-300"
          style={{
            background:
              phase === "listening"
                ? "radial-gradient(circle, #2dd4bf, #38bdf8)"
                : phase === "speaking"
                  ? "radial-gradient(circle, #fb7185, #7c6cff)"
                  : phase === "thinking"
                    ? "radial-gradient(circle, #fbbf24, #7c6cff)"
                    : "radial-gradient(circle, #7c6cff, #2dd4bf)",
          }}
        />
        <div
          ref={orbRef}
          className={`relative z-10 h-28 w-28 rounded-full bg-gradient-to-br ${palette} border border-white/35`}
          style={{
            boxShadow:
              "inset 0 6px 14px rgba(255,255,255,0.45), inset 0 -10px 18px rgba(8,10,24,0.65), 0 18px 34px -8px rgba(0,0,0,0.6)",
          }}
        >
          <div className="absolute top-2.5 left-4 h-7 w-12 rounded-full bg-white/35 blur-[2px] -rotate-18" />
        </div>
      </div>
      <div ref={barsRef} className="flex items-center gap-1 h-7">
        {Array.from({ length: 13 }).map((_, idx) => (
          <span
            key={idx}
            data-bar="1"
            className="w-1.5 h-4 rounded-full bg-gradient-to-t from-[var(--color-accent)] to-[var(--color-mint)] origin-center"
          />
        ))}
      </div>
    </div>
  );
}

/**
 * MIT Web-Animations staggered card entrance hook for dashboards, toolkits, and grids.
 */
export function useGsapStagger(containerRef: React.RefObject<HTMLElement | null>, deps: unknown[] = []) {
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const allTargets = Array.from(el.querySelectorAll<HTMLElement>("[data-gsap-card]"));
    const pending = allTargets.filter((node) => node.dataset.gsapRevealed !== "1");
    if (pending.length === 0) return;

    for (const node of pending) node.dataset.gsapRevealed = "1";
    const animateBatch = pending.slice(0, 24);
    for (const node of pending.slice(24)) {
      node.style.opacity = "1";
      node.style.transform = "";
    }

    const activeAnims: Animation[] = [];
    const perStepDelay = animateBatch.length > 1 ? Math.round(220 / (animateBatch.length - 1)) : 0;
    animateBatch.forEach((node, idx) => {
      try {
        const anim = node.animate(
          [
            { opacity: 0, transform: "translateY(10px) scale(0.985)" },
            { opacity: 1, transform: "translateY(0px) scale(1)" },
          ],
          {
            duration: 260,
            delay: Math.min(220, idx * perStepDelay),
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            fill: "both",
          },
        );
        anim.onfinish = () => {
          node.style.opacity = "1";
          node.style.transform = "";
        };
        activeAnims.push(anim);
      } catch {
        node.style.opacity = "1";
        node.style.transform = "";
      }
    });

    return () => {
      for (const a of activeAnims) a.cancel();
      for (const node of animateBatch) {
        node.style.opacity = "1";
        node.style.transform = "";
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/**
 * MIT Web-Animations section banner choreography hook.
 */
export function useGsapReveal(containerRef: React.RefObject<HTMLElement | null>, deps: unknown[] = []) {
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let anim: Animation | null = null;
    try {
      anim = el.animate(
        [
          { opacity: 0, transform: "translateY(-8px)" },
          { opacity: 1, transform: "translateY(0px)" },
        ],
        { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "both" },
      );
      anim.onfinish = () => {
        el.style.opacity = "1";
        el.style.transform = "";
      };
    } catch {
      el.style.opacity = "1";
      el.style.transform = "";
    }
    return () => {
      anim?.cancel();
      el.style.opacity = "1";
      el.style.transform = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/**
 * Anime.js micro-pop feedback when starring, saving, connecting, or activating beveled icons.
 */
export function triggerAnimePop(el: HTMLElement | null) {
  if (!el) return;
  animate(el, {
    scale: [1, 1.18, 1],
    duration: 280,
    ease: "outBack",
  });
}

/**
 * Motion spring popover wrapper.
 */
export function MotionPopover({
  open,
  className,
  children,
  "data-testid": testId,
}: {
  open: boolean;
  className?: string;
  children: React.ReactNode;
  "data-testid"?: string;
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          data-testid={testId}
          initial={{ opacity: 0, y: 6, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 4, scale: 0.97 }}
          transition={{ type: "spring", stiffness: 460, damping: 32 }}
          className={className}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function MotionFade({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function MotionViewShell({
  viewKey,
  children,
}: {
  viewKey: string;
  children: React.ReactNode;
}) {
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={viewKey}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -4 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
        className="h-full"
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
