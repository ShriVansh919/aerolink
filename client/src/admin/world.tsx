import { useEffect, useMemo, useRef } from 'react';
import { useCanvas, useFrames, wantsLessMotion } from '@/hooks';
import { hear } from '@/links';
import land from './land.json';
import { showTip } from './parts';
import { useDesk } from './scope';
import { narrowed, spots, type Spot } from './tally';
import { plural } from './words';

/** Coastlines in degrees. The file holds tenths, each point as the step from the one before. */
const COASTS = land.map((ring) => {
  const at = [0, 0];
  return ring.map((step, i) => (at[i % 2] += step) / 10);
});
const [NORTH, SOUTH] = [76, -56];
/** A degree east is drawn this much shorter than a degree north, which keeps the middle of the map true. */
const SQUEEZE = 0.82;
const WHOLE = { lon: 0, lat: (NORTH + SOUTH) / 2, wide: 360 };
/** Space between threads. */
const GAP = 6;
/** How many times along a thread its colour is worked out. */
const STOPS = 64;
const DYE = [[84, 32, 47], [190, 58, 74], [255, 118, 69], [255, 170, 110]];
/** The colour of a thread that has taken on this much dye, from 0 to 1. */
function dyed(amount: number) {
  const at = Math.min(amount * (DYE.length - 1), DYE.length - 1.001);
  const [low, high] = [DYE[Math.floor(at)], DYE[Math.floor(at) + 1]];
  return `rgb(${low.map((c, i) => Math.round(c + (high[i] - c) * (at % 1))).join()})`;
}

/** The world as threads. Where people opened a link, the threads take on colour. */
export function World() {
  const { recent, scope, pick } = useDesk();
  const canvas = useRef<HTMLCanvasElement>(null);
  const world = useRef({ w: 0, h: 0, ...WHOLE, waves: [] as { lat: number; lon: number; age: number }[], hover: null as string | null }).current;
  const towns = useMemo(() => spots(narrowed(recent, scope, ['city', 'country'])).reverse(), [recent, scope]);
  const chosen = (s: Spot) => (!scope.country || scope.country === s.country) && (!scope.city || scope.city === s.city);
  const most = Math.max(...towns.map((s) => s.clicks), 1);
  const size = (s: Spot) => 4 + 7 * Math.sqrt(s.clicks / most);

  /** Shows the whole world, or the part that was picked. */
  function goal() {
    const near = towns.filter(chosen);
    if ((!scope.country && !scope.city) || !near.length) return WHOLE;
    const [lons, lats] = [near.map((s) => s.lon), near.map((s) => s.lat)];
    const [west, east, south, north] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
    const wide = Math.min(360, Math.max(34, (east - west) * 1.7, (north - south) * 1.7 * (360 / (NORTH - SOUTH))));
    const tall = (wide / 360) * (NORTH - SOUTH);
    const within = (n: number, half: number, low: number, high: number) => Math.min(high - half, Math.max(low + half, n));
    return { lon: within((west + east) / 2, wide / 2, -180, 180), lat: within((south + north) / 2, tall / 2, SOUTH, NORTH), wide };
  }

  const place = (lon: number, lat: number) => {
    const perLat = world.w / (world.wide * SQUEEZE);
    return [world.w / 2 + (lon - world.lon) * SQUEEZE * perLat, world.h / 2 - (lat - world.lat) * perLat] as const;
  };

  const wake = useFrames(canvas, (dt) => {
    const to = goal();
    const near = wantsLessMotion() ? 1 : 1 - Math.exp(-dt * 6);
    world.lon += (to.lon - world.lon) * near;
    world.lat += (to.lat - world.lat) * near;
    world.wide += (to.wide - world.wide) * near;
    const moving = Math.abs(to.wide - world.wide) + Math.abs(to.lon - world.lon) + Math.abs(to.lat - world.lat) > 0.05;
    if (!moving) Object.assign(world, to);
    world.waves = world.waves.map((wave) => ({ ...wave, age: wave.age + dt })).filter((wave) => wave.age < 1.6);
    paint();
    return moving || world.waves.length > 0;
  });

  function paint() {
    const ctx = canvas.current?.getContext('2d');
    const { w, h } = world;
    if (!ctx || !w) return;
    ctx.clearRect(0, 0, w, h);

    // Each thread is cut wherever it crosses a coast; every other piece is land.
    const cuts: number[][] = Array.from({ length: Math.ceil(h / GAP) }, () => []);
    for (const coast of COASTS) {
      let [x1, y1] = place(coast.at(-2)!, coast.at(-1)!);
      for (let i = 0; i < coast.length; i += 2) {
        const [x2, y2] = place(coast[i], coast[i + 1]);
        const [high, low] = y1 < y2 ? [y1, y2] : [y2, y1];
        for (let row = Math.max(0, Math.ceil(high / GAP - 0.5)); row < cuts.length && (row + 0.5) * GAP < low; row++) cuts[row].push(x1 + (((row + 0.5) * GAP - y1) / (y2 - y1)) * (x2 - x1));
        [x1, y1] = [x2, y2];
      }
    }
    const warm = towns.filter(chosen).map((s) => {
      const [x, y] = place(s.lon, s.lat);
      return { x, y, pull: 0.5 + 1.5 * (s.clicks / most), reach: (w / 700) * (18 + 20 * Math.sqrt(s.clicks / most)) };
    });
    ctx.lineCap = 'round';
    ctx.lineWidth = 2;
    cuts.forEach((xs, row) => {
      const y = (row + 0.5) * GAP;
      const color = ctx.createLinearGradient(0, 0, w, 0);
      for (let i = 0; i <= STOPS; i++) {
        const heat = warm.reduce((sum, t) => sum + t.pull * Math.exp(-(((i / STOPS) * w - t.x) ** 2 + (y - t.y) ** 2) / t.reach ** 2), 0);
        color.addColorStop(i / STOPS, dyed(1 - Math.exp(-heat)));
      }
      ctx.beginPath();
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        if (xs[i + 1] < 0 || xs[i] > w || xs[i + 1] - xs[i] < 2) continue;
        ctx.moveTo(xs[i] + 1, y);
        ctx.lineTo(xs[i + 1] - 1, y);
      }
      ctx.strokeStyle = color;
      ctx.stroke();
    });

    for (const s of towns) {
      const [x, y] = place(s.lon, s.lat);
      ctx.beginPath();
      ctx.arc(x, y, size(s) + (s.town === world.hover ? 2 : 0), 0, 7);
      ctx.globalAlpha = chosen(s) ? 1 : 0.3;
      ctx.fillStyle = '#ffe9cf';
      ctx.strokeStyle = '#19070c';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const wave of world.waves) {
      const [x, y] = place(wave.lon, wave.lat);
      ctx.beginPath();
      ctx.arc(x, y, 6 + wave.age * 40, 0, 7);
      ctx.strokeStyle = `rgb(255 233 207 / ${1 - wave.age / 1.6})`;
      ctx.stroke();
    }
  }

  useCanvas(canvas, (w, h) => {
    Object.assign(world, { w, h });
    paint();
  });
  useEffect(wake, [towns, scope.country, scope.city]);
  useEffect(
    () =>
      hear({
        again() {},
        visit({ lat, lon, robot, stayed }) {
          if (lat === null || lon === null || robot || stayed !== null || wantsLessMotion()) return;
          world.waves.push({ lat, lon, age: 0 });
          wake();
        },
      }),
    [],
  );

  function point(e: React.PointerEvent) {
    const box = e.currentTarget.getBoundingClientRect();
    const far = (s: Spot) => {
      const [x, y] = place(s.lon, s.lat);
      return Math.hypot(x - e.clientX + box.left, y - e.clientY + box.top);
    };
    const near = towns.reduce<Spot | null>((best, s) => (far(s) < Math.min(20, best ? far(best) : 20) ? s : best), null);
    if ((near?.town ?? null) === world.hover) return;
    world.hover = near?.town ?? null;
    if (near) {
      const [x, y] = place(near.lon, near.lat);
      showTip({ left: box.left + x, top: box.top + y - size(near), width: 0 }, `${near.town}: ${plural(near.clicks, 'click')}, ${plural(near.people, 'person', 'people')}`);
    } else showTip(null);
    paint();
  }

  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={towns.length ? `Map of ${plural(towns.length, 'town')}. The list beside it has the same places.` : 'Map of the world, empty so far'}
      className="block aspect-[295/132] max-h-[640px] w-full cursor-pointer"
      onPointerMove={point}
      onPointerLeave={() => {
        world.hover = null;
        showTip(null);
        paint();
      }}
      onClick={() => {
        const town = towns.find((s) => s.town === world.hover);
        if (town) pick('city', town.city);
      }}
    />
  );
}
