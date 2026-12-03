import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { cx } from "../lib/format";

export interface EyeGeometry {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  pupilR: number;
  restDx: number;
  restDy: number;
}

export interface AgentEyeRig {
  left: EyeGeometry;
  right: EyeGeometry;
  lidTop: string;
  lidBottom: string;
  lidCrease: string;
  scleraEdge: string;
}

const DEFAULT_RIG: AgentEyeRig = {
  left: { cx: 36.2, cy: 46.88, rx: 8.5, ry: 9.0, pupilR: 4.55, restDx: -0.7, restDy: -0.6 },
  right: { cx: 65.23, cy: 47.01, rx: 8.15, ry: 9.1, pupilR: 4.55, restDx: -0.2, restDy: -0.6 },
  lidTop: "#3668c4",
  lidBottom: "#224389",
  lidCrease: "#142a59",
  scleraEdge: "#d6dfef",
};

export const AGENT_EYE_RIGS: Record<string, AgentEyeRig> = {
  "/avatars/atlas.png": DEFAULT_RIG,
  "/avatars/scout.png": {
    left: { cx: 36.59, cy: 50.65, rx: 7.9, ry: 8.4, pupilR: 4.25, restDx: -0.9, restDy: -0.8 },
    right: { cx: 63.41, cy: 50.91, rx: 7.9, ry: 8.4, pupilR: 4.25, restDx: -0.3, restDy: -0.8 },
    lidTop: "#b5da34",
    lidBottom: "#7ba712",
    lidCrease: "#4e6d06",
    scleraEdge: "#e0ebc9",
  },
  "/avatars/gem.png": {
    left: { cx: 35.55, cy: 43.88, rx: 6.95, ry: 7.35, pupilR: 4.3, restDx: -0.4, restDy: -0.9 },
    right: { cx: 66.67, cy: 44.01, rx: 7.2, ry: 7.75, pupilR: 4.35, restDx: -0.4, restDy: -0.9 },
    lidTop: "#f7c93b",
    lidBottom: "#d69412",
    lidCrease: "#8a5c05",
    scleraEdge: "#efe4c8",
  },
  "/avatars/forge.png": {
    left: { cx: 37.11, cy: 51.43, rx: 8.15, ry: 8.4, pupilR: 4.35, restDx: -0.3, restDy: -0.7 },
    right: { cx: 64.71, cy: 51.56, rx: 7.9, ry: 8.5, pupilR: 4.35, restDx: 0.4, restDy: -0.7 },
    lidTop: "#eb4747",
    lidBottom: "#b62225",
    lidCrease: "#731114",
    scleraEdge: "#efd7d7",
  },
  "/avatars/nova.png": {
    left: { cx: 35.29, cy: 47.01, rx: 8.65, ry: 9.15, pupilR: 4.45, restDx: -1.4, restDy: -1.1 },
    right: { cx: 64.19, cy: 47.27, rx: 8.65, ry: 9.15, pupilR: 4.45, restDx: -1.1, restDy: -1.1 },
    lidTop: "#e64ca4",
    lidBottom: "#aa2172",
    lidCrease: "#6a1046",
    scleraEdge: "#eed6e6",
  },
  "/avatars/cipher.png": {
    left: { cx: 36.46, cy: 51.82, rx: 7.75, ry: 8.25, pupilR: 4.15, restDx: -1.4, restDy: -1.1 },
    right: { cx: 62.63, cy: 52.08, rx: 7.65, ry: 8.25, pupilR: 4.15, restDx: -1.1, restDy: -1.1 },
    lidTop: "#8558c9",
    lidBottom: "#552c92",
    lidCrease: "#32165d",
    scleraEdge: "#dfd6ef",
  },
};

export function isWorkingStatus(status?: string): boolean {
  return status === "working" || status === "queued" || status === "running";
}

function rigForSrc(src?: string): AgentEyeRig | null {
  if (!src) return null;
  const clean = src.split("?")[0] ?? src;
  return AGENT_EYE_RIGS[clean] ?? null;
}

function hashSeed(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 33 + text.charCodeAt(i)) >>> 0;
  return h;
}

/**
 * Interactive cursor/touch gaze + 3D tilt + automatic idle/task blinking hook.
 * - Tracks mouse hover/move and touch start/move across either the avatar itself or
 *   an enclosing `[data-agent-track]` card/stage/row.
 * - Continuously auto-blinks (with subtle attentive thinking saccades) whenever `working`
 *   is true, stopping gracefully once the task completes.
 */
export function useLivingAgent({
  src,
  status,
  interactive = true,
  maxTiltDeg = 15,
}: {
  src?: string;
  status?: string;
  interactive?: boolean;
  maxTiltDeg?: number;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const working = isWorkingStatus(status);
  const rig = useMemo(() => rigForSrc(src), [src]);
  const seedOffset = useMemo(() => hashSeed(src ?? "agent") % 1900, [src]);

  const [pointer, setPointer] = useState<{ nx: number; ny: number; active: boolean }>({
    nx: 0,
    ny: 0,
    active: false,
  });
  const [thinkingGaze, setThinkingGaze] = useState<{ nx: number; ny: number }>({ nx: 0, ny: 0 });
  const [blinking, setBlinking] = useState(false);

  const blinkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unblinkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const doubleBlinkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchReleaseRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasActiveRef = useRef(false);

  const triggerBlink = useCallback((allowDouble = false) => {
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    if (unblinkTimerRef.current) clearTimeout(unblinkTimerRef.current);
    if (doubleBlinkTimerRef.current) clearTimeout(doubleBlinkTimerRef.current);
    setBlinking(true);
    unblinkTimerRef.current = setTimeout(() => {
      setBlinking(false);
      if (allowDouble) {
        doubleBlinkTimerRef.current = setTimeout(() => {
          setBlinking(true);
          unblinkTimerRef.current = setTimeout(() => setBlinking(false), 125);
        }, 120);
      }
    }, 135);
  }, []);

  // Automatic blinking loop: faster & continuous during active tasks until finished; relaxed natural cadence at idle.
  useEffect(() => {
    let cancelled = false;

    const scheduleNext = (initialDelay?: number) => {
      if (cancelled) return;
      const delay =
        initialDelay ??
        (working
          ? 850 + Math.random() * 550
          : 3100 + Math.random() * 2600 + (seedOffset % 700));
      blinkTimerRef.current = setTimeout(() => {
        if (cancelled) return;
        const doDouble = working ? Math.random() < 0.36 : Math.random() < 0.18;
        triggerBlink(doDouble);
        scheduleNext();
      }, delay);
    };

    if (working) {
      triggerBlink(true);
      scheduleNext(950);
    } else {
      scheduleNext(1100 + seedOffset);
    }

    return () => {
      cancelled = true;
      if (blinkTimerRef.current) clearTimeout(blinkTimerRef.current);
      if (unblinkTimerRef.current) clearTimeout(unblinkTimerRef.current);
      if (doubleBlinkTimerRef.current) clearTimeout(doubleBlinkTimerRef.current);
    };
  }, [working, seedOffset, triggerBlink]);

  // Subtle attentive thinking eye glance while executing a task (when pointer isn't steering)
  useEffect(() => {
    if (!working) {
      setThinkingGaze({ nx: 0, ny: 0 });
      return;
    }
    const waypoints = [
      { nx: 0.45, ny: -0.32 },
      { nx: -0.45, ny: -0.22 },
      { nx: 0.25, ny: 0.24 },
      { nx: -0.28, ny: 0.18 },
      { nx: 0, ny: -0.15 },
    ];
    let step = 0;
    const iv = setInterval(() => {
      step = (step + 1) % waypoints.length;
      setThinkingGaze(waypoints[step]!);
    }, 780);
    return () => clearInterval(iv);
  }, [working]);

  // Attach cursor & touch tracking onto nearest `[data-agent-track]` ancestor or self
  useEffect(() => {
    if (!interactive) return;
    const el = rootRef.current;
    if (!el) return;
    const target = (el.closest("[data-agent-track]") as HTMLElement | null) ?? el;

    const computeFromClient = (clientX: number, clientY: number) => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      // Scale distance generously so tracking stays responsive across surrounding row/card widths
      const spanX = Math.max(rect.width * 1.45, 96);
      const spanY = Math.max(rect.height * 1.45, 96);
      const rawX = (clientX - cx) / spanX;
      const rawY = (clientY - cy) / spanY;
      const mag = Math.hypot(rawX, rawY);
      const clampScale = mag > 1 ? 1 / mag : 1;
      setPointer({
        nx: rawX * clampScale,
        ny: rawY * clampScale,
        active: true,
      });
    };

    const onPointerEnter = (e: PointerEvent) => {
      if (!wasActiveRef.current) {
        wasActiveRef.current = true;
        triggerBlink(false);
      }
      computeFromClient(e.clientX, e.clientY);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!wasActiveRef.current) {
        wasActiveRef.current = true;
        triggerBlink(false);
      }
      computeFromClient(e.clientX, e.clientY);
    };

    const onPointerLeave = () => {
      wasActiveRef.current = false;
      setPointer({ nx: 0, ny: 0, active: false });
    };

    const onTouchStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      if (touchReleaseRef.current) clearTimeout(touchReleaseRef.current);
      wasActiveRef.current = true;
      triggerBlink(false);
      computeFromClient(t.clientX, t.clientY);
    };

    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      if (touchReleaseRef.current) clearTimeout(touchReleaseRef.current);
      computeFromClient(t.clientX, t.clientY);
    };

    const onTouchEnd = () => {
      if (touchReleaseRef.current) clearTimeout(touchReleaseRef.current);
      touchReleaseRef.current = setTimeout(() => {
        wasActiveRef.current = false;
        setPointer({ nx: 0, ny: 0, active: false });
      }, 650);
    };

    target.addEventListener("pointerenter", onPointerEnter, { passive: true });
    target.addEventListener("pointermove", onPointerMove, { passive: true });
    target.addEventListener("pointerleave", onPointerLeave, { passive: true });
    target.addEventListener("touchstart", onTouchStart, { passive: true });
    target.addEventListener("touchmove", onTouchMove, { passive: true });
    target.addEventListener("touchend", onTouchEnd, { passive: true });
    target.addEventListener("touchcancel", onTouchEnd, { passive: true });

    return () => {
      if (touchReleaseRef.current) clearTimeout(touchReleaseRef.current);
      target.removeEventListener("pointerenter", onPointerEnter);
      target.removeEventListener("pointermove", onPointerMove);
      target.removeEventListener("pointerleave", onPointerLeave);
      target.removeEventListener("touchstart", onTouchStart);
      target.removeEventListener("touchmove", onTouchMove);
      target.removeEventListener("touchend", onTouchEnd);
      target.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [interactive, triggerBlink]);

  const effectiveGaze = pointer.active
    ? { nx: pointer.nx, ny: pointer.ny }
    : working
      ? thinkingGaze
      : { nx: 0, ny: 0 };

  const tiltRx = pointer.active ? -pointer.ny * maxTiltDeg : 2;
  const tiltRy = pointer.active ? pointer.nx * maxTiltDeg : -5;
  const moveX = pointer.active ? pointer.nx * (maxTiltDeg * 0.35) : 0;
  const moveY = pointer.active ? pointer.ny * (maxTiltDeg * 0.25) : 0;

  return {
    rootRef,
    rig,
    working,
    blinking,
    pointerActive: pointer.active,
    gaze: effectiveGaze,
    tiltRx,
    tiltRy,
    moveX,
    moveY,
    triggerBlink,
  };
}

/**
 * Animated 3D sclera, cursor-tracking pupils, and colored eyelids clipped directly
 * into each character's measured 384x384 eye coordinates.
 */
export function LivingEyesOverlay({
  rig,
  gaze,
  blinking,
  pointerActive,
  className,
}: {
  rig: AgentEyeRig;
  gaze: { nx: number; ny: number };
  blinking: boolean;
  pointerActive: boolean;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const scleraId = `oc-sclera-${uid}`;
  const irisId = `oc-iris-${uid}`;
  const lidId = `oc-lid-${uid}`;

  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      className={cx("pointer-events-none absolute inset-0 w-full h-full select-none", className)}
    >
      <defs>
        <radialGradient id={scleraId} cx="42%" cy="38%" r="65%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="72%" stopColor="#f5f7fc" />
          <stop offset="100%" stopColor={rig.scleraEdge} />
        </radialGradient>
        <radialGradient id={irisId} cx="42%" cy="38%" r="62%">
          <stop offset="0%" stopColor="#5a342a" />
          <stop offset="68%" stopColor="#2c1512" />
          <stop offset="100%" stopColor="#140807" />
        </radialGradient>
        <linearGradient id={lidId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={rig.lidTop} />
          <stop offset="76%" stopColor={rig.lidBottom} />
          <stop offset="100%" stopColor={rig.lidCrease} />
        </linearGradient>
      </defs>

      {[rig.left, rig.right].map((eye, idx) => {
        const clipId = `oc-eye-${uid}-${idx}`;
        const maxDx = Math.max(1.2, eye.rx - eye.pupilR * 0.85);
        const maxDy = Math.max(1.2, eye.ry - eye.pupilR * 0.85);
        const px = eye.cx + (pointerActive ? gaze.nx * maxDx : eye.restDx + gaze.nx * maxDx * 0.72);
        const py = eye.cy + (pointerActive ? gaze.ny * maxDy : eye.restDy + gaze.ny * maxDy * 0.72);

        const topLidHeight = eye.ry * 1.75;
        const bottomLidHeight = eye.ry * 1.45;
        const lashY = eye.cy + eye.ry * 0.14;

        return (
          <g key={idx}>
            <defs>
              <clipPath id={clipId}>
                <ellipse cx={eye.cx} cy={eye.cy} rx={eye.rx} ry={eye.ry} />
              </clipPath>
            </defs>

            <g clipPath={`url(#${clipId})`}>
              {/* Soft 3D white sclera dome covering static baked pupil cleanly */}
              <ellipse
                cx={eye.cx}
                cy={eye.cy}
                rx={eye.rx * 0.99}
                ry={eye.ry * 0.99}
                fill={`url(#${scleraId})`}
                style={{
                  opacity: blinking ? 0 : 1,
                  transition: blinking ? "opacity 25ms ease-in 70ms" : "opacity 20ms ease-out",
                }}
              />

              {/* Moving iris, deep pupil core & specular catchlights */}
              <g
                style={{
                  transform: `translate(${(px - eye.cx).toFixed(2)}px, ${(py - eye.cy).toFixed(2)}px)`,
                  transition: pointerActive ? "transform 75ms cubic-bezier(0.22, 1, 0.36, 1)" : "transform 280ms ease-out",
                }}
              >
                <circle cx={eye.cx} cy={eye.cy} r={eye.pupilR} fill={`url(#${irisId})`} />
                <circle cx={eye.cx} cy={eye.cy} r={eye.pupilR * 0.48} fill="#120706" />
                <circle
                  cx={eye.cx + eye.pupilR * 0.34}
                  cy={eye.cy - eye.pupilR * 0.34}
                  r={eye.pupilR * 0.28}
                  fill="#ffffff"
                  fillOpacity="0.94"
                />
                <circle
                  cx={eye.cx - eye.pupilR * 0.28}
                  cy={eye.cy + eye.pupilR * 0.3}
                  r={eye.pupilR * 0.13}
                  fill="#ffffff"
                  fillOpacity="0.38"
                />
              </g>

              {/* Full-width upper eyelid (zero corner gaps) */}
              <rect
                x={eye.cx - eye.rx * 1.4}
                y={eye.cy - eye.ry - topLidHeight}
                width={eye.rx * 2.8}
                height={topLidHeight}
                fill={`url(#${lidId})`}
                style={{
                  transform: blinking ? `translateY(${(topLidHeight * 0.95).toFixed(2)}px)` : "translateY(0px)",
                  transition: "transform 75ms cubic-bezier(0.4, 0, 0.2, 1)",
                }}
              />

              {/* Full-width lower eyelid */}
              <rect
                x={eye.cx - eye.rx * 1.4}
                y={eye.cy + eye.ry}
                width={eye.rx * 2.8}
                height={bottomLidHeight}
                fill={rig.lidBottom}
                style={{
                  transform: blinking ? `translateY(-${(bottomLidHeight * 0.92).toFixed(2)}px)` : "translateY(0px)",
                  transition: "transform 75ms cubic-bezier(0.4, 0, 0.2, 1)",
                }}
              />
            </g>

            {/* Seamless closed-eyelid fur cap & natural lash seam (eliminates clip-edge white AA halo) */}
            <g
              style={{
                opacity: blinking ? 1 : 0,
                transition: blinking ? "opacity 55ms ease-in 20ms" : "opacity 45ms ease-out",
              }}
            >
              <ellipse cx={eye.cx} cy={eye.cy} rx={eye.rx * 1.03} ry={eye.ry * 1.03} fill={`url(#${lidId})`} />
              <path
                d={`M ${(eye.cx - eye.rx * 0.82).toFixed(2)} ${lashY.toFixed(2)} Q ${eye.cx.toFixed(2)} ${(lashY + eye.ry * 0.28).toFixed(2)} ${(eye.cx + eye.rx * 0.82).toFixed(2)} ${lashY.toFixed(2)}`}
                fill="none"
                stroke={rig.lidCrease}
                strokeWidth="0.9"
                strokeLinecap="round"
              />
            </g>
          </g>
        );
      })}
    </svg>
  );
}
