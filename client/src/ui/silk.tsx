import { useImperativeHandle, useRef } from 'react';
import { useCanvas, useFrames, wantsLessMotion } from '@/hooks';

export type SilkHandle = {
  /** Sends one click travelling out along the threads. */
  pulse: () => void;
  /** Draws every thread tight, then lets go. */
  pull: () => void;
};

const POINTS = 46;
const RIBBONS = [
  { twist: 3.4, sway: 0.2, phase: 0.4 },
  { twist: -2.9, sway: -0.26, phase: 2.1 },
  { twist: 5.9, sway: 0.1, phase: 4.4 },
  { twist: -0.7, sway: 0.24, phase: 5.6 },
];
/** Each colour runs from its bright end at the field to its deep end at the page edge. */
const DYES = [
  ['#ffcf7d', '#f3ab42'],
  ['#ffa64f', '#f6803d'],
  ['#ff7a3d', '#f0523e'],
  ['#fb4f4a', '#dc2f58'],
  ['#e2305c', '#b51a52'],
  ['#b81e55', '#86134a'],
];
const REST_AFTER = 9;

const gauss = (x: number, width: number) => Math.exp(-((x / width) ** 2));

/** Threads that leave the right end of `from` (its underside on phones) and open out to the page edge. */
export function Silk({
  from,
  ref,
  className,
}: {
  from: React.RefObject<HTMLElement | null>;
  ref: React.Ref<SilkHandle>;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const still = wantsLessMotion();
  const world = useRef({
    w: 0,
    h: 0,
    sideways: true,
    start: [0, 0],
    room: 0,
    perRibbon: 0,
    offset: new Float32Array(0),
    speed: new Float32Array(0),
    /** Where every point sits this frame: `along` is shared by all threads, `across` is one row per thread. */
    along: new Float32Array(POINTS),
    across: new Float32Array(0),
    dyes: [] as CanvasGradient[],
    time: 0,
    idle: 0,
    drift: 1,
    tight: still ? 0 : 1,
    tightSpeed: 0,
    holdUntil: 0.25,
    pulses: [] as number[],
    pointer: null as null | { x: number; y: number; dx: number; dy: number },
  }).current;

  const wake = useFrames(canvas, (dt) => {
    const s = world;
    if (!s.w) return true;
    if (!still) {
      s.idle += dt;
      s.drift += ((s.idle > REST_AFTER ? 0 : 1) - s.drift) * dt * 1.5;
      s.time += dt * s.drift;
      s.holdUntil -= dt;
      const goal = s.holdUntil > 0 ? 1 : 0;
      const stiffness = goal ? 220 : 26;
      s.tightSpeed += ((goal - s.tight) * stiffness - s.tightSpeed * 2 * Math.sqrt(stiffness)) * dt;
      s.tight += s.tightSpeed * dt;
      s.pulses = s.pulses.map((p) => p + dt * (0.55 + p * 0.9)).filter((p) => p < 1.3);
    }
    const moving = still ? 0 : settle(dt);
    lay();
    paint();
    return !still && (s.drift > 0.02 || moving > 4 || s.pulses.length > 0 || Math.abs(s.tight) > 0.002);
  });

  /** Moves the strings one frame: each point is pulled by its neighbours and back to rest. */
  function settle(dt: number) {
    const { offset, speed, perRibbon, pointer } = world;
    const passes = Math.ceil(dt * 150);
    const step = dt / passes;
    let fastest = 0;
    for (let pass = 0; pass < passes; pass++) {
      for (let i = 0; i < perRibbon * RIBBONS.length; i++) {
        const row = i * POINTS;
        for (let j = 1; j < POINTS; j++) {
          const at = row + j;
          const next = j < POINTS - 1 ? offset[at + 1] : offset[at];
          const force = (offset[at - 1] + next - 2 * offset[at]) * 2400 - offset[at] * 46 - speed[at] * 2.6;
          speed[at] += force * step;
        }
        for (let j = 1; j < POINTS; j++) {
          const at = row + j;
          offset[at] += speed[at] * step;
          fastest = Math.max(fastest, Math.abs(speed[at]));
        }
      }
    }
    if (pointer) {
      const [px, py, drag] = world.sideways ? [pointer.x, pointer.y, pointer.dy] : [pointer.y, pointer.x, pointer.dx];
      const push = Math.min(Math.hypot(pointer.dx, pointer.dy), 60) * 5;
      for (let j = 1; j < POINTS; j++) {
        const near = gauss(world.along[j] - px, 70);
        if (near < 0.02) continue;
        for (let at = j; at < offset.length; at += POINTS) {
          const gap = world.across[at] - py;
          speed[at] += near * gauss(gap, 80) * (drag * 9 + Math.sign(gap || 1) * push);
        }
      }
      world.pointer = null;
    }
    return fastest;
  }

  /** Works out where every thread runs. The curves belong to the ribbon, so each is computed once and shared. */
  function lay() {
    const s = world;
    const [begin, side, end, middle, reach] = s.sideways
      ? [s.start[0], s.start[1], s.w + 40, s.h * 0.44, s.h * 0.5]
      : [s.start[1], s.start[0], s.h + 40, s.w * 0.5, s.w * 0.62];
    const open = 1 - s.tight * 0.82;
    for (let j = 0; j < POINTS; j++) {
      const t = j / (POINTS - 1);
      const ease = t * t * (3 - 2 * t);
      const spread = s.room + (reach - s.room) * t ** 1.35 * open;
      let bulge = 0;
      for (const p of s.pulses) bulge += gauss(t - p, 0.07) * (10 + 46 * t);
      s.along[j] = begin + (end - begin) * t;
      RIBBONS.forEach((ribbon, r) => {
        const turn = t * (ribbon.twist * (1 + s.tight * 0.8) + Math.sin(s.time * 0.21 + ribbon.phase) * 0.45);
        const sway = Math.sin(s.time * 0.27 + ribbon.phase + t * 2.6) * 0.16 + ribbon.sway;
        const centre = side + (middle - side) * ease + spread * sway * ease * open;
        const width = spread * Math.cos(turn) + bulge;
        for (let i = 0; i < s.perRibbon; i++) {
          const at = (r * s.perRibbon + i) * POINTS + j;
          s.across[at] = centre + ((i / (s.perRibbon - 1)) * 2 - 1) * width + s.offset[at];
        }
      });
    }
  }

  function trace(ctx: CanvasRenderingContext2D, i: number, first = 0, last = POINTS - 1) {
    const { along, across, sideways } = world;
    const row = i * POINTS;
    if (sideways) ctx.moveTo(along[first], across[row + first]);
    else ctx.moveTo(across[row + first], along[first]);
    for (let j = first; j < last; j++) {
      const [m, c] = [along[j], across[row + j]];
      const [m2, c2] = [(m + along[j + 1]) / 2, (c + across[row + j + 1]) / 2];
      if (sideways) ctx.quadraticCurveTo(m, c, m2, c2);
      else ctx.quadraticCurveTo(c, m, c2, m2);
    }
  }

  function paint() {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const s = world;
    ctx.clearRect(0, 0, s.w, s.h);
    ctx.globalCompositeOperation = 'screen';
    ctx.lineWidth = 1;
    const count = s.perRibbon * RIBBONS.length;
    DYES.forEach((_, dye) => {
      ctx.strokeStyle = s.dyes[dye];
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const ribbon = (i / s.perRibbon) | 0;
        const shade = (((i % s.perRibbon) / s.perRibbon) * DYES.length + ribbon * 1.5) % DYES.length | 0;
        if (shade === dye) trace(ctx, i);
      }
      ctx.stroke();
    });
    ctx.lineWidth = 1.5;
    const [begin, end] = s.sideways ? [s.start[0], s.w + 40] : [s.start[1], s.h + 40];
    for (const p of s.pulses) {
      const at = (t: number) => begin + (end - begin) * t;
      const [tail, head] = [at(p - 0.24), at(p + 0.05)];
      const shine = s.sideways ? ctx.createLinearGradient(tail, 0, head, 0) : ctx.createLinearGradient(0, tail, 0, head);
      shine.addColorStop(0, '#fff3df00');
      shine.addColorStop(0.75, '#fff3dfd0');
      shine.addColorStop(1, '#fff3df00');
      const first = Math.max(Math.floor((p - 0.24) * (POINTS - 1)), 0);
      const last = Math.min(Math.ceil((p + 0.05) * (POINTS - 1)), POINTS - 1);
      if (last - first < 1) continue;
      ctx.strokeStyle = shine;
      ctx.beginPath();
      for (let i = 1; i < count; i += 4) trace(ctx, i, first, last);
      ctx.stroke();
    }
  }

  useCanvas(canvas, (w, h) => {
    const box = canvas.current!.getBoundingClientRect();
    const field = from.current!.getBoundingClientRect();
    const sideways = w >= 900;
    const perRibbon = sideways ? 54 : 32;
    const count = perRibbon * RIBBONS.length;
    Object.assign(world, { w, h, sideways, perRibbon });
    if (world.offset.length !== count * POINTS) {
      world.offset = new Float32Array(count * POINTS);
      world.speed = new Float32Array(count * POINTS);
      world.across = new Float32Array(count * POINTS);
    }
    world.start = sideways
      ? [field.right - box.left - 6, field.top - box.top + field.height / 2]
      : [field.left - box.left + field.width / 2, field.bottom - box.top - 4];
    world.room = sideways ? field.height / 2 - 8 : field.width / 2 - 18;
    const ctx = canvas.current!.getContext('2d')!;
    world.dyes = DYES.map(([bright, deep]) => {
      const line = sideways
        ? ctx.createLinearGradient(world.start[0], 0, w, 0)
        : ctx.createLinearGradient(0, world.start[1], 0, h);
      line.addColorStop(0, `${bright}70`);
      line.addColorStop(0.3, `${bright}d0`);
      line.addColorStop(1, deep);
      return line;
    });
    lay();
    if (still) paint();
    wake();
  });

  useImperativeHandle(ref, () => ({
    pulse() {
      if (still) return;
      world.pulses.push(0);
      world.idle = 0;
      wake();
    },
    pull() {
      if (still) return;
      world.holdUntil = 0.42;
      world.idle = 0;
      wake();
    },
  }));

  function stir(event: React.PointerEvent) {
    if (still) return;
    const box = canvas.current!.getBoundingClientRect();
    const was = world.pointer;
    world.pointer = {
      x: event.clientX - box.left,
      y: event.clientY - box.top,
      dx: (was?.dx ?? 0) + event.movementX,
      dy: (was?.dy ?? 0) + event.movementY,
    };
    world.idle = 0;
    wake();
  }

  return <canvas ref={canvas} aria-hidden className={className} onPointerMove={stir} />;
}
