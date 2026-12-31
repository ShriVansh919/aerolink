import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useCanvas } from '@/hooks';
import { pill, SHADES, shade, showTip, tells, useGrid } from './parts';
import { useDesk } from './scope';
import { matrix, narrowed, townOf, week, type Click } from './tally';
import { count, hourName, length, plural, WEEK, weekHour } from './words';

const SHOWN = 8;

/** Every link there is: what it opens down the side, where it was put along the top. */
export function Opened() {
  const { recent, scope, links, change, pick } = useDesk();
  const [all, setAll] = useState(false);
  const { places, rows } = useMemo(() => matrix(narrowed(recent, scope, ['place', 'goes', 'link']), links), [recent, scope, links]);
  const grid = useGrid(places.length);
  const most = Math.max(...rows.flatMap((r) => r.cells.map((n) => n ?? 0)));
  const shown = all ? rows : rows.slice(0, SHOWN);
  const chosen = (place?: string, goes?: string) => (!scope.place || scope.place === place) && (!scope.goes || scope.goes === goes);
  const head = 'truncate rounded py-1 transition-colors duration-150 hover:text-ink aria-pressed:text-ink';
  return (
    <div>
      <div onKeyDown={grid.onKeyDown} className="overflow-x-auto pb-1">
        <div className="grid min-w-[600px] items-center gap-[3px]" style={{ gridTemplateColumns: `minmax(112px,1.3fr) repeat(${places.length},minmax(0,1fr)) 48px` }}>
          <span />
          {places.map((place) => (
            <button key={place} aria-pressed={scope.place === place} onClick={() => pick('place', place)} className={`${head} mb-1 text-center text-[15px] text-muted`}>
              {place}
            </button>
          ))}
          <span className="mb-1 pr-1 text-right text-muted">All</span>
          {shown.map((row, r) => (
            <Fragment key={row.name}>
              <button aria-pressed={scope.goes === row.name} onClick={() => pick('goes', row.name)} className={`${head} pr-3 text-left`}>
                {row.name}
              </button>
              {row.cells.map((n, i) => {
                const place = places[i];
                if (n === null) return <span key={place} />;
                const picked = scope.place === place && scope.goes === row.name;
                return (
                  <button
                    key={place}
                    {...grid.cell(r * places.length + i)}
                    {...tells(`${row.name} from ${place}: ${plural(n, 'click')}`)}
                    aria-label={`${row.name} from ${place}: ${plural(n, 'click')}`}
                    aria-pressed={picked}
                    onClick={() => change(picked ? { place: undefined, goes: undefined } : { place, goes: row.name })}
                    style={{ ...shade(n, most), opacity: chosen(place, row.name) ? 1 : 0.35 }}
                    className="h-10 rounded-[8px] font-medium tabular-nums transition-[background-color,opacity,filter] duration-200 -outline-offset-2 hover:brightness-115"
                  >
                    {n}
                  </button>
                );
              })}
              <span className="pr-1 text-right font-medium tabular-nums">{count(row.total)}</span>
            </Fragment>
          ))}
        </div>
      </div>
      {rows.length > SHOWN && (
        <button onClick={() => setAll(!all)} className={`${pill} mt-4 px-4 py-1.5`}>
          {all ? 'Show fewer' : `Show all ${rows.length}`}
        </button>
      )}
    </div>
  );
}

/** When people open the links, by weekday and hour in the reader's own time. */
export function Week() {
  const { recent, scope, pick } = useDesk();
  const days = useMemo(() => week(narrowed(recent, scope, ['hour'])), [recent, scope]);
  const most = Math.max(...days.flat());
  const grid = useGrid(24);
  return (
    <div>
      <div onKeyDown={grid.onKeyDown} className="overflow-x-auto pb-1">
        <div className="grid min-w-[600px] grid-cols-[48px_repeat(24,minmax(0,1fr))] items-center gap-[3px]">
          <span />
          {[0, 6, 12, 18].map((hour) => (
            <span key={hour} aria-hidden className="col-span-6 mb-1 text-muted">
              {hourName(hour)}
            </span>
          ))}
          {days.map((hours, day) => (
            <Fragment key={WEEK[day]}>
              <span aria-hidden className="text-muted">
                {WEEK[day]}
              </span>
              {hours.map((n, hour) => {
                const value = `${day}-${hour}`;
                return (
                  <button
                    key={hour}
                    {...grid.cell(day * 24 + hour)}
                    {...tells(`${weekHour(value)}: ${plural(n, 'click')}`)}
                    aria-label={`${weekHour(value)}: ${plural(n, 'click')}`}
                    aria-pressed={scope.hour === value}
                    onClick={() => pick('hour', value)}
                    style={{ ...shade(n, most), opacity: !scope.hour || scope.hour === value ? 1 : 0.35 }}
                    className="h-9 rounded-[6px] transition-[background-color,opacity,filter] duration-200 -outline-offset-2 hover:brightness-125"
                  />
                );
              })}
            </Fragment>
          ))}
        </div>
      </div>
      {most > 0 && (
        <p aria-hidden className="mt-3 flex items-center justify-end gap-[3px] text-muted">
          <span className="mr-2">1 click</span>
          {SHADES.map((color) => (
            <span key={color} className="h-3 w-6 rounded-[3px]" style={{ background: color }} />
          ))}
          <span className="ml-2">{Math.max(most, 4)}</span>
        </p>
      )}
    </div>
  );
}

const TALL = 252;

/** One thread for each click, as long as the stay. The longest hang on the right. */
export function Stays() {
  const { recent, scope } = useDesk();
  const clicks = useMemo(() => narrowed(recent, scope).filter((c) => c.stayed !== null).sort((a, b) => a.stayed! - b.stayed!), [recent, scope]);
  return clicks.length ? <Hanging clicks={clicks} /> : <p className="text-muted">Known once someone opens one of your own sites</p>;
}

function Hanging({ clicks }: { clicks: Click[] }) {
  const go = useNavigate();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [at, setAt] = useState<number | null>(null);
  const top = clicks.at(-1)!.stayed!;
  const size = useRef(0);

  function paint(w: number) {
    size.current = w;
    const ctx = canvas.current?.getContext('2d');
    if (!ctx || !w) return;
    ctx.clearRect(0, 0, w, TALL);
    const step = w / clicks.length;
    const color = ctx.createLinearGradient(0, 0, 0, TALL);
    ['#ffe2ad', '#ff8a4f', '#e8365a', '#7d1240'].forEach((c, i) => color.addColorStop(i / 3, c));
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1, Math.min(6, step * 0.55));
    clicks.forEach((c, i) => {
      const x = (i + 0.5) * step;
      ctx.beginPath();
      ctx.moveTo(x, TALL - 3);
      ctx.lineTo(x, TALL - 3 - Math.max(1, (c.stayed! / top) * (TALL - 10)));
      ctx.strokeStyle = i === at ? '#fff0dc' : color;
      ctx.globalAlpha = at === null || i === at ? 1 : 0.55;
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
  }
  useCanvas(canvas, paint);
  useEffect(() => paint(size.current), [clicks, at]);

  const show = (i: number | null, box: DOMRect) => {
    setAt(i);
    if (i === null) return showTip(null);
    const c = clicks[i];
    const left = box.left + ((i + 0.5) / clicks.length) * box.width;
    showTip({ left, width: 0, top: box.bottom - 3 - Math.max(1, (c.stayed! / top) * (TALL - 10)) }, `${length(c.stayed!)} on ${c.goes}, ${c.name ?? townOf(c)}`);
  };
  return (
    <div
      role="img"
      tabIndex={0}
      aria-label={`${plural(clicks.length, 'stay')}, from ${length(clicks[0].stayed!)} to ${length(top)}. Use the arrow keys to read them and Enter to open one.`}
      className="cursor-pointer rounded-lg"
      onPointerMove={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        show(Math.min(clicks.length - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * clicks.length))), box);
      }}
      onPointerLeave={(e) => show(null, e.currentTarget.getBoundingClientRect())}
      onBlur={(e) => show(null, e.currentTarget.getBoundingClientRect())}
      onClick={() => at !== null && void go({ pathname: `/dashboard/people/${clicks[at].person}`, search: location.search })}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && at !== null) void go({ pathname: `/dashboard/people/${clicks[at].person}`, search: location.search });
        const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (!step) return;
        e.preventDefault();
        show(Math.min(clicks.length - 1, Math.max(0, (at ?? clicks.length) + step)), e.currentTarget.getBoundingClientRect());
      }}
    >
      <canvas ref={canvas} aria-hidden className="block w-full" style={{ height: TALL }} />
      <p aria-hidden className="mt-3 grid grid-cols-3 border-t border-line pt-2 text-muted *:nth-2:text-center *:nth-3:text-right">
        <span>Shortest, {length(clicks[0].stayed!)}</span>
        <span>Middle, {length(clicks[Math.floor(clicks.length / 2)].stayed!)}</span>
        <span>Longest, {length(top)}</span>
      </p>
    </div>
  );
}
