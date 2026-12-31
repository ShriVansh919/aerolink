import { useEffect, useImperativeHandle, useRef } from 'react';
import { useCanvas, useFrames, wantsLessMotion } from '@/hooks';

export type StrandHandle = { pluck: (at?: number, strength?: number) => void };

const WARM = ['#ffe2ad', '#ff8a4f', '#e8365a', '#7d1240'];

const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

/** Samples a smooth curve through the values that never overshoots them, from 0 to 1. */
function curve(values: number[], samples: number, top = Math.max(...values, 1)) {
  const step = values.slice(1).map((v, i) => v - values[i]);
  const slope = values.map((_, i) => {
    const [before, after] = [step[i - 1] ?? 0, step[i] ?? 0];
    return before * after > 0 ? (2 * before * after) / (before + after) : 0;
  });
  return Float32Array.from({ length: samples }, (_, j) => {
    const x = (j / (samples - 1)) * (values.length - 1);
    const i = Math.min(Math.floor(x), values.length - 2);
    const f = x - i;
    const bend = (1 - f) * slope[i] - f * slope[i + 1] + (2 * f - 1) * step[i];
    return (values[i] + f * step[i] + f * (1 - f) * bend) / top;
  });
}

/** Threads strung over the values. The top one is the data; the rest fill the space between it and the floor. */
export function Strand({
  values,
  top,
  threads = 24,
  slack = false,
  lens = false,
  headroom = 14,
  colors = WARM,
  lead = '#fff0dc',
  ref,
  className,
}: {
  values: number[];
  /** The value the highest point stands for. Without it, the tallest value reaches the top. */
  top?: number;
  threads?: number;
  /** Lets the threads hang, as they do when a link is off. */
  slack?: boolean;
  /** Opens the threads into an eye shape and ignores the values. */
  lens?: boolean;
  /** Empty space above the tallest point, for threads that swing past it. */
  headroom?: number;
  colors?: readonly string[];
  lead?: string;
  ref?: React.Ref<StrandHandle>;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const still = wantsLessMotion();
  const world = useRef({ w: 0, h: 0, points: 0, y: new Float32Array(0), v: new Float32Array(0), shape: new Float32Array(0), dye: [] as number[][] }).current;

  function goal(k: number, j: number) {
    const floor = world.h - 3;
    const arch = Math.sin((Math.PI * j) / (world.points - 1));
    if (slack) return Math.min(floor, world.h * 0.3 + arch * (world.h * 0.62 - (k / threads) * world.h * 0.16));
    if (lens) return world.h / 2 + (k / (threads - 1) - 0.5) * arch * (world.h - headroom * 2);
    return floor - world.shape[j] * (floor - headroom) * (1 - k / threads);
  }

  const wake = useFrames(canvas, (dt) => {
    const { y, v, points } = world;
    // Small steps keep the threads steady on slow screens too.
    const passes = Math.ceil(dt * 150);
    const step = dt / passes;
    let fastest = 0;
    for (let k = 0; k < threads; k++) {
      const row = k * points;
      const hold = slack ? 30 : 120 - (k / threads) * 60;
      const goals = Array.from({ length: points }, (_, j) => goal(k, j));
      for (let pass = 0; pass < passes; pass++) {
        for (let j = 0; j < points; j++) {
          const at = row + j;
          const left = j ? y[at - 1] - goals[j - 1] : y[at] - goals[j];
          const right = j < points - 1 ? y[at + 1] - goals[j + 1] : y[at] - goals[j];
          const off = y[at] - goals[j];
          const drag = (j ? v[at - 1] : v[at]) + (j < points - 1 ? v[at + 1] : v[at]) - 2 * v[at];
          v[at] += ((left + right - 2 * off) * 3000 + drag * 9 - off * hold - v[at] * (slack ? 8 : 11)) * step;
        }
        for (let j = 0; j < points; j++) {
          y[row + j] += v[row + j] * step;
          fastest = Math.max(fastest, Math.abs(v[row + j]), Math.abs(y[row + j] - goals[j]) * 4);
        }
      }
    }
    const recolouring = blend(1 - Math.exp(-dt * 9));
    paint();
    return fastest > 1.5 || recolouring;
  });

  /** Moves the colours part of the way to the ones asked for, and says whether there is more to go. */
  function blend(amount: number) {
    let left = 0;
    world.dye = colors.map((color, i) =>
      channels(color).map((goal, c) => {
        const now = world.dye[i]?.[c] ?? goal;
        left = Math.max(left, Math.abs(goal - now));
        return now + (goal - now) * amount;
      }),
    );
    return left > 1;
  }

  function paint() {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const { w, h, y, points, dye } = world;
    ctx.clearRect(0, 0, w, h);
    const fill = ctx.createLinearGradient(0, headroom, 0, h);
    dye.forEach((rgb, i) => fill.addColorStop(i / Math.max(dye.length - 1, 1), `rgb(${rgb.map(Math.round).join()})`));
    for (let k = threads - 1; k >= 0; k--) {
      ctx.beginPath();
      ctx.moveTo(0, y[k * points]);
      for (let j = 0; j < points - 1; j++) {
        const x = (j / (points - 1)) * w;
        const next = ((j + 1) / (points - 1)) * w;
        ctx.quadraticCurveTo(x, y[k * points + j], (x + next) / 2, (y[k * points + j] + y[k * points + j + 1]) / 2);
      }
      ctx.lineTo(w, y[k * points + points - 1]);
      ctx.strokeStyle = k ? fill : lead;
      ctx.lineWidth = k ? 1.1 : 2;
      ctx.globalAlpha = slack ? 0.5 : 1;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function jump() {
    for (let k = 0; k < threads; k++) for (let j = 0; j < world.points; j++) world.y[k * world.points + j] = goal(k, j);
    world.v.fill(0);
    paint();
  }

  useCanvas(canvas, (w, h) => {
    const first = !world.w;
    const points = Math.max(24, Math.min(150, Math.round(w / 8)));
    Object.assign(world, { w, h, points, y: new Float32Array(threads * points), v: new Float32Array(threads * points) });
    world.shape = curve(values, points, top);
    blend(1);
    if (first && !still) {
      world.y.fill(h - 3);
      wake();
    } else jump();
  });

  useEffect(() => {
    if (!world.w) return;
    world.shape = curve(values, world.points, top);
    if (still) {
      blend(1);
      jump();
    } else wake();
    // The drawing follows these values; everything else it needs is read fresh each frame.
  }, [values, slack, colors]);

  useImperativeHandle(ref, () => ({
    pluck(at = 1, strength = 1) {
      if (still) return;
      const { points, v } = world;
      for (let k = 0; k < threads; k++)
        for (let j = 0; j < points; j++)
          v[k * points + j] -= Math.exp(-(((j / (points - 1) - at) / 0.03) ** 2)) * 480 * strength * (1 - k / threads);
      wake();
    },
  }));

  return <canvas ref={canvas} aria-hidden className={className} />;
}
