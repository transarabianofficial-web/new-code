import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import gsap from "gsap";
import { animate, stagger } from "animejs";
import { motion, AnimatePresence } from "motion/react";

function canUseWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * Subtle Three.js ambient spatial aurora field sitting behind the frosted-glass shell.
 * Automatically adapts colors for dark vs light theme and falls back to 2D Canvas when WebGL is disabled.
 */
export function SpatialAuroraCanvas({ theme }: { theme: "dark" | "light" }) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    if (!canUseWebGL()) {
      const canvas2d = document.createElement("canvas");
      canvas2d.style.width = "100%";
      canvas2d.style.height = "100%";
      canvas2d.style.display = "block";
      host.appendChild(canvas2d);
      const ctx = canvas2d.getContext("2d");
      if (!ctx) return () => canvas2d.remove();
      const dots = Array.from({ length: 42 }, () => ({
        x: Math.random(),
        y: Math.random(),
        r: 1 + Math.random() * 1.8,
        vx: (Math.random() - 0.5) * 0.00025,
        vy: (Math.random() - 0.5) * 0.00025,
        c: theme === "light" ? "rgba(91,77,224,0.22)" : "rgba(139,92,246,0.34)",
      }));
      const resize2d = () => {
        canvas2d.width = Math.max(1, host.clientWidth);
        canvas2d.height = Math.max(1, host.clientHeight);
      };
      resize2d();
      window.addEventListener("resize", resize2d);
      let raf2d = 0;
      const loop2d = () => {
        ctx.clearRect(0, 0, canvas2d.width, canvas2d.height);
        for (const d of dots) {
          d.x = (d.x + d.vx + 1) % 1;
          d.y = (d.y + d.vy + 1) % 1;
          ctx.beginPath();
          ctx.arc(d.x * canvas2d.width, d.y * canvas2d.height, d.r, 0, Math.PI * 2);
          ctx.fillStyle = d.c;
          ctx.fill();
        }
        raf2d = requestAnimationFrame(loop2d);
      };
      raf2d = requestAnimationFrame(loop2d);
      return () => {
        cancelAnimationFrame(raf2d);
        window.removeEventListener("resize", resize2d);
        canvas2d.remove();
      };
    }

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
    } catch {
      return;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(48, Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight), 0.1, 100);
    camera.position.z = 11;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    host.appendChild(renderer.domElement);

    const count = 90;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const palette =
      theme === "light"
        ? [new THREE.Color("#6366f1"), new THREE.Color("#0d9488"), new THREE.Color("#e11d48")]
        : [new THREE.Color("#8b5cf6"), new THREE.Color("#2dd4bf"), new THREE.Color("#38bdf8")];

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 18;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 11;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 6;
      const c = palette[i % palette.length]!;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: theme === "light" ? 0.12 : 0.14,
      vertexColors: true,
      transparent: true,
      opacity: theme === "light" ? 0.28 : 0.44,
      depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    scene.add(points);

    const ringGeo = new THREE.TorusKnotGeometry(2.1, 0.04, 96, 12, 2, 3);
    const ringMat = new THREE.MeshBasicMaterial({
      color: theme === "light" ? 0x5b4de0 : 0x7c6cff,
      wireframe: true,
      transparent: true,
      opacity: theme === "light" ? 0.06 : 0.08,
    });
    const knot = new THREE.Mesh(ringGeo, ringMat);
    knot.position.set(3.2, 0.8, -2);
    scene.add(knot);

    let pointerX = 0;
    let pointerY = 0;
    const onPointerMove = (e: PointerEvent) => {
      pointerX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 0.5;
      pointerY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 0.5;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    const onResize = () => {
      if (!renderer || !host) return;
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    let rafId = 0;
    const clock = new THREE.Clock();
    const tick = () => {
      const t = clock.getElapsedTime();
      points.rotation.y = t * 0.03 + pointerX * 0.35;
      points.rotation.x = t * 0.015 - pointerY * 0.25;
      knot.rotation.x = t * 0.08;
      knot.rotation.y = t * 0.12;
      renderer?.render(scene, camera);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("resize", onResize);
      geo.dispose();
      mat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      renderer?.dispose();
      renderer?.domElement.remove();
    };
  }, [theme]);

  return <div ref={hostRef} className="pointer-events-none fixed inset-0 z-0 overflow-hidden opacity-85" aria-hidden="true" />;
}

/**
 * Interactive 3D Three.js Voice Orb + Anime.js equalizer bars for Voice Conversations.
 */
export function VoiceOrbCanvas({ phase }: { phase: "idle" | "listening" | "thinking" | "speaking" }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const barsRef = useRef<HTMLDivElement>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (!canUseWebGL()) {
      const c2 = document.createElement("canvas");
      c2.width = 168;
      c2.height = 168;
      host.appendChild(c2);
      const ctx = c2.getContext("2d");
      if (!ctx) return () => c2.remove();
      let raf2 = 0;
      const start = performance.now();
      const render2d = (nowMs: number) => {
        const t = (nowMs - start) / 1000;
        const p = phaseRef.current;
        const pulse = p === "speaking" ? 9 : p === "listening" ? 6 : 3;
        ctx.clearRect(0, 0, 168, 168);
        const r = 46 + Math.sin(t * 4) * pulse;
        const grad = ctx.createRadialGradient(84, 84, 10, 84, 84, r + 14);
        grad.addColorStop(0, p === "listening" ? "#2dd4bf" : p === "speaking" ? "#fb7185" : "#8b5cf6");
        grad.addColorStop(1, "rgba(124,108,255,0.08)");
        ctx.beginPath();
        ctx.arc(84, 84, r, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.45)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        raf2 = requestAnimationFrame(render2d);
      };
      raf2 = requestAnimationFrame(render2d);
      return () => {
        cancelAnimationFrame(raf2);
        c2.remove();
      };
    }
    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    } catch {
      return;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    camera.position.z = 4.2;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(168, 168);
    host.appendChild(renderer.domElement);

    const sphereGeo = new THREE.IcosahedronGeometry(1.05, 3);
    const sphereMat = new THREE.MeshBasicMaterial({
      color: 0x8b5cf6,
      wireframe: true,
      transparent: true,
      opacity: 0.65,
    });
    const sphere = new THREE.Mesh(sphereGeo, sphereMat);
    scene.add(sphere);

    const innerGeo = new THREE.SphereGeometry(0.66, 24, 24);
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0x2dd4bf,
      transparent: true,
      opacity: 0.42,
    });
    const inner = new THREE.Mesh(innerGeo, innerMat);
    scene.add(inner);

    let rafId = 0;
    const clock = new THREE.Clock();
    const animateOrb = () => {
      const t = clock.getElapsedTime();
      const activePhase = phaseRef.current;
      const speed = activePhase === "speaking" ? 2.4 : activePhase === "listening" ? 1.5 : activePhase === "thinking" ? 3.2 : 0.7;
      const pulse = activePhase === "speaking" ? 0.14 : activePhase === "listening" ? 0.09 : 0.04;
      const scale = 1 + Math.sin(t * speed * 2.5) * pulse;
      sphere.scale.setScalar(scale);
      sphere.rotation.y = t * 0.45 * speed;
      sphere.rotation.x = t * 0.25 * speed;
      inner.scale.setScalar(1 + Math.cos(t * speed * 3) * pulse * 0.8);
      if (activePhase === "listening") {
        sphereMat.color.setHex(0x2dd4bf);
        innerMat.color.setHex(0x38bdf8);
      } else if (activePhase === "speaking") {
        sphereMat.color.setHex(0xfb7185);
        innerMat.color.setHex(0x8b5cf6);
      } else if (activePhase === "thinking") {
        sphereMat.color.setHex(0xfbbf24);
        innerMat.color.setHex(0x7c6cff);
      } else {
        sphereMat.color.setHex(0x7c6cff);
        innerMat.color.setHex(0x2dd4bf);
      }
      renderer?.render(scene, camera);
      rafId = requestAnimationFrame(animateOrb);
    };
    rafId = requestAnimationFrame(animateOrb);

    return () => {
      cancelAnimationFrame(rafId);
      sphereGeo.dispose();
      sphereMat.dispose();
      innerGeo.dispose();
      innerMat.dispose();
      renderer?.dispose();
      renderer?.domElement.remove();
    };
  }, []);

  useEffect(() => {
    const barsEl = barsRef.current;
    if (!barsEl) return;
    const bars = Array.from(barsEl.querySelectorAll<HTMLElement>("[data-bar]"));
    if (bars.length === 0) return;

    const anim = animate(bars, {
      scaleY: phase === "idle" ? [0.35, 0.55] : phase === "thinking" ? [0.4, 1.05] : [0.3, 1.55],
      opacity: phase === "idle" ? [0.45, 0.7] : [0.55, 1],
      duration: phase === "speaking" ? 320 : phase === "listening" ? 420 : 650,
      delay: stagger(55, { from: "center" }),
      direction: "alternate",
      loop: true,
      ease: "inOutSine",
    });

    return () => {
      anim.pause();
    };
  }, [phase]);

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative h-[168px] w-[168px] flex items-center justify-center">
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
        <div ref={hostRef} className="relative z-10 h-[168px] w-[168px]" />
      </div>
      <div ref={barsRef} className="flex items-center gap-1 h-7">
        {Array.from({ length: 13 }).map((_, idx) => (
          <span
            key={idx}
            data-bar="1"
            className="w-1 h-4 rounded-full bg-gradient-to-t from-[var(--color-accent)] to-[var(--color-mint)] origin-center"
          />
        ))}
      </div>
    </div>
  );
}

/**
 * GSAP staggered card entrance hook for dashboards, toolkits, and grids.
 */
export function useGsapStagger(containerRef: React.RefObject<HTMLElement | null>, deps: unknown[] = []) {
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const targets = el.querySelectorAll("[data-gsap-card]");
    if (targets.length === 0) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        targets,
        { opacity: 0, y: 12, scale: 0.98 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.34,
          stagger: 0.035,
          ease: "power3.out",
          clearProps: "transform",
        },
      );
    }, el);

    return () => ctx.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/**
 * Anime.js micro-pop feedback when starring, saving, or activating items.
 */
export function triggerAnimePop(el: HTMLElement | null) {
  if (!el) return;
  animate(el, {
    scale: [1, 1.24, 1],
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
}: {
  open: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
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
