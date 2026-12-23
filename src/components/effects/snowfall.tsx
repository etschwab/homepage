"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

type Flake = {
  x: number;
  y: number;
  /** 0 = weit weg (klein, langsam, blass), 1 = nah. */
  near: number;
  phase: number;
};

/** Seitliche Bewegung pro Pixel Fallhöhe: bestimmt, wie schräg es schneit. */
const SLANT = 0.45;
const MAX_FLAKES = 90;
/** Eine Flocke pro so viele Quadratpixel. */
const AREA_PER_FLAKE = 16000;
const MARGIN = 12;

export function Snowfall() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isAdmin = usePathname().startsWith("/admin");

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0;
    let height = 0;
    let flakes: Flake[] = [];
    let frame = 0;
    let last = 0;

    const resize = () => {
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.fillStyle = "#ffffff";

      const count = Math.min(MAX_FLAKES, Math.round((width * height) / AREA_PER_FLAKE));
      flakes = flakes.slice(0, count);
      while (flakes.length < count) {
        flakes.push({
          x: Math.random() * width,
          y: Math.random() * height,
          near: Math.random() ** 1.6,
          phase: Math.random() * Math.PI * 2,
        });
      }
    };

    const tick = (now: number) => {
      const elapsed = Math.min(0.05, (now - last) / 1000);
      last = now;
      context.clearRect(0, 0, width, height);

      for (const flake of flakes) {
        const fall = (24 + flake.near * 42) * elapsed;
        flake.y += fall;
        flake.x += fall * SLANT;
        flake.phase += elapsed * 0.9;

        // Am Rand wieder auf der gegenüberliegenden Seite hereinkommen.
        if (flake.y > height + MARGIN) {
          flake.y = -MARGIN;
          flake.x = Math.random() * width;
        }
        if (flake.x > width + MARGIN) flake.x = -MARGIN;

        context.globalAlpha = 0.18 + flake.near * 0.42;
        context.beginPath();
        context.arc(
          flake.x + Math.sin(flake.phase) * 4,
          flake.y,
          0.7 + flake.near * 1.5,
          0,
          Math.PI * 2,
        );
        context.fill();
      }

      frame = requestAnimationFrame(tick);
    };

    const start = () => {
      cancelAnimationFrame(frame);
      if (motion.matches) {
        context.clearRect(0, 0, width, height);
        return;
      }
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };

    resize();
    start();

    const resizer = new ResizeObserver(resize);
    resizer.observe(canvas);
    motion.addEventListener("change", start);

    return () => {
      cancelAnimationFrame(frame);
      resizer.disconnect();
      motion.removeEventListener("change", start);
    };
  }, [isAdmin]);

  if (isAdmin) return null;
  return <canvas ref={canvasRef} className="global-snowfall" aria-hidden="true" />;
}
