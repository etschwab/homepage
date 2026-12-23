"use client";

// Angepasst nach "Snow Cap" von React Bits: https://reactbits.dev/advent/22

import { useEffect, useRef, type ReactNode } from "react";

type SnowCapProps = {
  children: ReactNode;
  /** Maximale Schneehöhe in Pixeln. */
  depth?: number;
  /** Anteil des Schnees, der beim Laden schon liegt (0 bis 1). */
  cover?: number;
  /** Sekunden, bis der Schnee wieder vollständig liegt. */
  buildTime?: number;
  overhang?: number;
  lumpiness?: number;
  /** Startwert für die Form, damit nicht jede Schneedecke gleich aussieht. */
  variation?: number;
  /** Radius um den Mauszeiger, in dem der Schnee herunterfällt. */
  reach?: number;
};

type Piece = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  squash: number;
  turn: number;
  age: number;
  life: number;
  dust: boolean;
};

type Flake = {
  x: number;
  y: number;
  speed: number;
  sway: number;
  phase: number;
  size: number;
};

const STEP = 2;
const SIDE = 48;
const RISE = 64;
const FALL = 130;
const SNOW = "#ffffff";
const SHADE = "#a8badb";
const SHADOW = "rgba(0, 0, 0, 0.4)";

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const smooth = (edge0: number, edge1: number, value: number) => {
  const t = clamp((value - edge0) / Math.max(1e-4, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

const hash = (value: number) => {
  const s = Math.sin(value * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

const noise = (value: number) => {
  const cell = Math.floor(value);
  const t = value - cell;
  const eased = t * t * (3 - 2 * t);
  return hash(cell) * (1 - eased) + hash(cell + 1) * eased;
};

export function SnowCap({
  children,
  depth = 11,
  cover = 1,
  buildTime = 7,
  overhang = 3,
  lumpiness = 0.5,
  variation = 1,
  reach = 26,
}: SnowCapProps) {
  const hostRef = useRef<HTMLSpanElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!host || !canvas || !context) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let ratio = 1;
    let count = 0;
    let heights = new Float32Array(0);
    let full = new Float32Array(0);
    let lip = new Float32Array(0);
    let area = 0;
    let pieces: Piece[] = [];
    let falling: Flake[] = [];
    let frame = 0;
    let last = 0;
    let hovered = false;
    let visible = true;
    let building = false;
    let buildAt = Infinity;
    let spawn = 0;
    let carry = 0;
    let pointerX = 0;
    let pointerTime = 0;
    let pointerSpeed = 0;

    const layout = (keep: number) => {
      const box = host.getBoundingClientRect();
      width = Math.max(1, box.width);
      height = Math.max(1, box.height);
      ratio = Math.min(2, window.devicePixelRatio || 1);
      canvas.style.left = `${-SIDE}px`;
      canvas.style.top = `${-RISE}px`;
      canvas.style.width = `${width + SIDE * 2}px`;
      canvas.style.height = `${height + RISE + FALL}px`;
      canvas.width = Math.round((width + SIDE * 2) * ratio);
      canvas.height = Math.round((height + RISE + FALL) * ratio);
      count = Math.max(2, Math.ceil(width / STEP) + 1);
      heights = new Float32Array(count);
      full = new Float32Array(count);
      lip = new Float32Array(count);
      area = 0;
      for (let i = 0; i < count; i++) {
        const x = Math.min(width, i * STEP);
        const edge = clamp(Math.min(x, width - x) / 10, 0, 1);
        const taper = Math.sqrt(1 - (1 - edge) * (1 - edge));
        const lumps =
          noise(x / 62 + variation * 17.3) * 0.6 + noise(x / 24 + variation * 5.1) * 0.4;
        const crown = 0.9 + 0.1 * Math.sin((Math.PI * x) / width);
        full[i] = depth * taper * crown * (1 - lumpiness * 0.7 * (1 - lumps));
        lip[i] = overhang * taper * Math.pow(noise(x / 17 + variation * 91.7), 1.6);
        heights[i] = full[i] * keep;
        area += full[i] * STEP;
      }
    };

    const coverage = () => {
      let have = 0;
      for (let i = 0; i < count; i++) have += heights[i] * STEP;
      return area > 0 ? have / area : 1;
    };

    const clearShadow = () => {
      context.shadowColor = "transparent";
      context.shadowBlur = 0;
      context.shadowOffsetY = 0;
    };

    const draw = () => {
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width + SIDE * 2, height + RISE + FALL);
      context.translate(SIDE, RISE);

      const gradient = context.createLinearGradient(0, -depth, 0, overhang + 2);
      gradient.addColorStop(0, "rgba(255, 255, 255, 1)");
      gradient.addColorStop(0.68, "rgba(255, 255, 255, 1)");
      gradient.addColorStop(1, "rgba(255, 255, 255, 0)");

      let i = 0;
      while (i < count) {
        while (i < count && heights[i] < 0.12) i++;
        const from = i;
        while (i < count && heights[i] >= 0.12) i++;
        const to = i - 1;
        if (to <= from) continue;

        const outline = new Path2D();
        const crest = new Path2D();
        outline.moveTo(from * STEP, 0);
        crest.moveTo(from * STEP, 0);
        for (let k = from; k <= to; k++) {
          outline.lineTo(k * STEP, -heights[k]);
          crest.lineTo(k * STEP, -heights[k]);
        }
        for (let k = to; k >= from; k--) {
          outline.lineTo(k * STEP, lip[k] * clamp(heights[k] / 2.5, 0, 1));
        }
        outline.closePath();

        context.fillStyle = SHADE;
        context.shadowColor = SHADOW;
        context.shadowBlur = 6;
        context.shadowOffsetY = 2;
        context.fill(outline);
        clearShadow();
        context.fillStyle = gradient;
        context.fill(outline);
        context.shadowColor = "rgba(255, 255, 255, 0.5)";
        context.shadowBlur = 2.5;
        context.strokeStyle = SNOW;
        context.lineWidth = 1.2;
        context.lineJoin = "round";
        context.stroke(crest);
        clearShadow();
      }

      context.fillStyle = SNOW;
      falling.forEach((flake) => {
        context.globalAlpha =
          clamp((flake.y + RISE) / 18, 0, 1) * clamp(1 - (flake.y - 4) / 26, 0, 1) * 0.85;
        context.beginPath();
        context.arc(
          flake.x + Math.sin(flake.phase) * flake.sway,
          flake.y,
          flake.size,
          0,
          Math.PI * 2,
        );
        context.fill();
      });

      pieces.forEach((piece) => {
        const alpha = piece.dust
          ? clamp(1 - piece.age / piece.life, 0, 1) * 0.7
          : clamp(1 - (piece.y - height - FALL * 0.45) / (FALL * 0.5), 0, 1);
        if (alpha <= 0) return;
        context.globalAlpha = alpha;
        if (!piece.dust) {
          context.shadowColor = SHADOW;
          context.shadowBlur = 3;
          context.shadowOffsetY = 1;
        }
        context.beginPath();
        context.ellipse(
          piece.x,
          piece.y,
          piece.size,
          piece.size * piece.squash,
          piece.turn,
          0,
          Math.PI * 2,
        );
        context.fill();
        clearShadow();
      });
      context.globalAlpha = 1;
    };

    const shed = (index: number, origin: number, amount: number, push: number) => {
      const x = index * STEP;
      const top = heights[index];
      const away = x === origin ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(x - origin);
      carry += amount * STEP;
      while (carry > 0) {
        const size =
          Math.random() < 0.12 ? 3 + Math.random() * 1.8 : 1.2 + Math.random() * 1.6;
        carry -= size * size * Math.PI * 1.15;
        pieces.push({
          x: x + (Math.random() - 0.5) * STEP * 2,
          y: -top + Math.random() * amount,
          vx:
            away * (6 + Math.random() * 34) +
            push * (0.5 + Math.random() * 0.5) +
            (Math.random() - 0.5) * 16,
          vy: -(4 + Math.random() * 36),
          size,
          squash: 0.62 + Math.random() * 0.38,
          turn: Math.random() * Math.PI,
          age: 0,
          life: 3,
          dust: false,
        });
        if (Math.random() < 0.55) {
          pieces.push({
            x: x + (Math.random() - 0.5) * 6,
            y: -top + Math.random() * amount,
            vx: away * (8 + Math.random() * 46) + push * 0.4,
            vy: -(6 + Math.random() * 40),
            size: 0.5 + Math.random() * 0.6,
            squash: 1,
            turn: 0,
            age: 0,
            life: 0.7 + Math.random() * 0.9,
            dust: true,
          });
        }
      }
    };

    const build = (elapsed: number, now: number) => {
      const done = coverage();
      if (hovered || !visible) {
        building = false;
        return;
      }
      if (done >= 0.985) {
        building = false;
        heights.set(full);
        return;
      }

      spawn += elapsed * clamp(width / 8, 6, 60) * Math.max(0.12, 1 - done);
      while (spawn >= 1) {
        spawn -= 1;
        let x = Math.random() * width;
        for (let tries = 0; tries < 5; tries++) {
          const index = clamp(Math.round(x / STEP), 0, count - 1);
          if (full[index] - heights[index] > 0.3) break;
          x = Math.random() * width;
        }
        falling.push({
          x,
          y: -RISE + 2,
          speed: 46 + Math.random() * 40,
          sway: 2 + Math.random() * 5,
          phase: Math.random() * Math.PI * 2,
          size: 0.7 + Math.random() * 0.8,
        });
      }

      const add = (depth * elapsed) / Math.max(0.5, buildTime);
      for (let i = 0; i < count; i++) {
        const room = full[i] - heights[i];
        if (room > 0) {
          heights[i] += Math.min(room, add * (0.4 + 1.2 * noise(i * 0.31 + now * 0.0011)));
        }
      }
    };

    const tick = (now: number) => {
      const elapsed = clamp((now - last) / 1000, 0, 0.04);
      last = now;

      if (!building && !hovered && now >= buildAt) {
        building = true;
        buildAt = Infinity;
      }
      if (building) build(elapsed, now);

      falling = falling.filter((flake) => {
        flake.y += flake.speed * elapsed;
        flake.phase += elapsed * 1.6;
        const index = clamp(Math.round(flake.x / STEP), 0, count - 1);
        return flake.y < -heights[index] + (full[index] > 0.5 ? 0 : 30);
      });

      pieces = pieces.filter((piece) => {
        const drag = Math.exp(-(piece.dust ? 2.6 : 0.5) * elapsed);
        piece.age += elapsed;
        piece.vy = (piece.vy + (piece.dust ? 240 : 1250) * elapsed) * drag;
        piece.vx *= drag;
        piece.x += piece.vx * elapsed;
        piece.y += piece.vy * elapsed;
        return piece.dust ? piece.age < piece.life : piece.y < height + FALL;
      });

      draw();
      const active =
        building || falling.length > 0 || pieces.length > 0 || buildAt !== Infinity;
      frame = active ? requestAnimationFrame(tick) : 0;
    };

    const wake = () => {
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };

    const brush = (clientX: number, push: number) => {
      const x = clamp(clientX - host.getBoundingClientRect().left, 0, width);
      const from = Math.max(0, Math.floor((x - reach) / STEP));
      const to = Math.min(count - 1, Math.ceil((x + reach) / STEP));
      let moved = false;
      for (let i = from; i <= to; i++) {
        const stay = full[i] * smooth(0.45, 1, Math.abs(i * STEP - x) / reach);
        const amount = heights[i] - stay;
        if (amount < 0.15) continue;
        shed(i, x, amount, push);
        heights[i] = stay;
        moved = true;
      }
      if (!moved) return;
      building = false;
      wake();
    };

    const scheduleBuild = (delay: number) => {
      // Ausserhalb des Bildschirms ruht die Animation; der Observer startet sie wieder.
      if (reduceMotion || !visible) return;
      buildAt = performance.now() + delay;
      wake();
    };

    const onEnter = (event: PointerEvent) => {
      hovered = true;
      buildAt = Infinity;
      pointerSpeed = 0;
      pointerX = event.clientX;
      pointerTime = event.timeStamp;
      brush(event.clientX, 0);
    };
    const onMove = (event: PointerEvent) => {
      const gap = event.timeStamp - pointerTime;
      const speed = gap > 0 && gap < 120 ? ((event.clientX - pointerX) / gap) * 1000 : 0;
      pointerSpeed = pointerSpeed * 0.4 + speed * 0.6;
      pointerX = event.clientX;
      pointerTime = event.timeStamp;
      brush(event.clientX, clamp(pointerSpeed * 0.22, -150, 150));
    };
    const onLeave = () => {
      hovered = false;
      if (coverage() < 0.985) scheduleBuild(900);
    };

    layout(reduceMotion ? 1 : clamp(cover, 0, 1));
    draw();

    const resizer = new ResizeObserver(() => {
      layout(coverage());
      draw();
    });
    resizer.observe(host);

    const watcher = new IntersectionObserver((entries) => {
      visible = entries[entries.length - 1].isIntersecting;
      if (!visible) buildAt = Infinity;
      else if (coverage() < 0.985 && !hovered) scheduleBuild(300);
    });
    watcher.observe(host);

    if (!reduceMotion) {
      host.addEventListener("pointerenter", onEnter);
      host.addEventListener("pointermove", onMove);
      host.addEventListener("pointerleave", onLeave);
    }

    return () => {
      cancelAnimationFrame(frame);
      resizer.disconnect();
      watcher.disconnect();
      host.removeEventListener("pointerenter", onEnter);
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerleave", onLeave);
    };
  }, [depth, cover, buildTime, overhang, lumpiness, variation, reach]);

  return (
    <span ref={hostRef} className="snow-cap">
      {children}
      <canvas ref={canvasRef} aria-hidden="true" />
    </span>
  );
}
