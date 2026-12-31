import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { hear } from '@/links';
import { Count } from '@/ui/count';
import { Strand, type StrandHandle } from '@/ui/strand';
import { series, totals, type Click, type Metric, type Span } from './tally';
import { count, length, plural, stepName } from './words';

const HEADROOM = 16;
const NAMES: Record<Metric, string> = { clicks: 'Clicks', people: 'People', spent: 'Time spent', acted: 'Interacted', back: 'Came back' };
const METRICS = Object.keys(NAMES) as Metric[];
const say = (metric: Metric, n: number) =>
  metric === 'spent' ? length(n) : metric === 'clicks' ? plural(n, 'click') : metric === 'acted' ? `${plural(n, 'click')} led to something` : metric === 'back' ? `${plural(n, 'person', 'people')} came back` : plural(n, 'person', 'people');

const change = (now: number, before: number | null) => (before === null || !(now || before) ? '' : now === before ? 'same as before' : `${now > before ? 'up' : 'down'} from ${count(before)}`);

/** A round number to end the scale on. Half of it is a round number too. */
function roof(most: number, metric: Metric) {
  if (metric === 'spent') return ([1, 2, 4, 10, 20, 30, 60, 120, 240, 480].find((m) => m * 60_000 >= most) ?? Math.ceil(most / 864e5) * 1440) * 60_000;
  const size = 10 ** Math.floor(Math.log10(Math.max(most, 1)));
  return [2, 4, 10].find((n) => n * size >= most)! * size;
}

/** Five numbers about the same clicks. The picked one is drawn below them. */
export function Numbers({ clicks, before, span }: { clicks: Click[]; before: Click[] | null; span: Span }) {
  const [metric, setMetric] = useState<Metric>('clicks');
  const now = useMemo(() => totals(clicks), [clicks]);
  const then = useMemo(() => before && totals(before), [before]);
  const notes: Record<Metric, string> = {
    clicks: change(now.clicks, then && then.clicks),
    people: change(now.people, then && then.people),
    spent: now.usual === null ? 'on your sites' : `usually ${length(now.usual)}`,
    acted: now.measured ? `of ${count(now.measured)} on your sites` : 'on your sites',
    back: now.people ? `of ${plural(now.people, 'person', 'people')}` : '',
  };
  return (
    <div className="@container">
      <div role="group" aria-label="Pick what the chart shows" className="grid grid-cols-2 gap-1 px-3 md:px-7 @lg:grid-cols-3 @2xl:grid-cols-5">
        {METRICS.map((one) => (
          <button key={one} aria-pressed={one === metric} onClick={() => setMetric(one)} className="group relative flex flex-col items-start rounded-[20px] px-3 py-4 text-left md:px-5">
            <span className="absolute inset-0 rounded-[20px] transition-colors duration-150 group-hover:bg-panel/60" />
            {one === metric && <motion.span layoutId="metric" className="absolute inset-0 rounded-[20px] bg-panel" />}
            <span className="relative z-10 block font-medium">{NAMES[one]}</span>
            <span className="relative z-10 mt-1 block font-display text-[clamp(1.9rem,4.2cqi,2.5rem)] leading-12 font-medium tracking-[-0.03em]">
              <Count value={one === 'spent' ? length(now.spent) : now[one]} />
            </span>
            <span className="relative z-10 block min-h-6 text-muted">{notes[one]}</span>
          </button>
        ))}
      </div>
      <Chart clicks={clicks} span={span} metric={metric} />
    </div>
  );
}

/** The picked number over time, drawn as threads from edge to edge. */
function Chart({ clicks, span, metric }: { clicks: Click[]; span: Span; metric: Metric }) {
  const strand = useRef<StrandHandle>(null);
  const [at, setAt] = useState<number | null>(null);
  const values = useMemo(() => series(clicks, span, metric), [clicks, span, metric]);
  const last = values.length - 1;
  const most = Math.max(...values);
  const top = roof(most, metric);
  const spoken = at !== null && at <= last ? `${say(metric, values[at])}, ${stepName(span, at)}` : null;
  useEffect(() => hear({ again() {}, visit: (visit) => visit.stayed === null && !visit.robot && strand.current?.pluck(0.985) }), []);

  // About six dates, counted back from today so that today is always one of them. A narrow chart shows every other one.
  const every = Math.max(1, Math.ceil(values.length / 7));
  const dates = values.map((_, i) => i).filter((i) => (last - i) % every === 0 && i > 0);

  return (
    <figure className="relative mt-4">
      <div
        role="img"
        tabIndex={0}
        aria-label={`${NAMES[metric]} from ${stepName(span, 0)} to ${stepName(span, last)}. Use the arrow keys to read it.`}
        className="relative h-[280px] -outline-offset-2"
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          setAt(Math.round(((e.clientX - box.left) / box.width) * last));
        }}
        onPointerLeave={() => setAt(null)}
        onBlur={() => setAt(null)}
        onKeyDown={(e) => {
          const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
          if (!step) return;
          e.preventDefault();
          setAt(Math.min(last, Math.max(0, (at ?? last + (step < 0 ? 1 : 0)) + step)));
        }}
      >
        {(most ? [1, 0.5] : []).map((part) => (
          <div key={part} className="pointer-events-none absolute inset-x-0 border-t border-line/70" style={{ bottom: `calc(3px + (100% - ${3 + HEADROOM}px) * ${part})` }}>
            <span className="absolute bottom-1 left-6 text-muted tabular-nums md:left-12">{metric === 'spent' ? length(top * part) : count(top * part)}</span>
          </div>
        ))}
        <Strand ref={strand} values={values} top={top} slack={!most} threads={30} headroom={HEADROOM} className="pointer-events-none absolute inset-0 h-full w-full" />
        {spoken && at !== null && (
          <div className="pointer-events-none absolute inset-y-0" style={{ left: `${(at / last) * 100}%` }}>
            <span className="absolute inset-y-0 w-px bg-ink/50" />
            <span className="absolute top-2 rounded-xl bg-ink px-3.5 py-2 whitespace-nowrap text-ground" style={at > last / 2 ? { right: 12 } : { left: 12 }}>
              {spoken}
            </span>
          </div>
        )}
      </div>
      <p className="sr-only" aria-live="polite">
        {spoken}
      </p>
      <figcaption aria-hidden className="relative h-11 text-muted">
        {dates.map((i) => (
          <span
            key={i}
            className={`absolute top-3 whitespace-nowrap ${((last - i) / every) % 2 ? 'hidden @4xl:block' : ''}`}
            style={i === last ? { right: 'max(24px, min(48px, 4vw))' } : { left: `${(i / last) * 100}%`, translate: '-50%', display: i / last < 0.05 || i / last > 0.93 ? 'none' : undefined }}
          >
            {i === last ? (span.size < 864e5 ? 'Now' : 'Today') : stepName(span, i, true)}
          </span>
        ))}
      </figcaption>
      <table className="sr-only">
        <caption>{NAMES[metric]}</caption>
        <tbody>
          {values.map((value, i) => (
            <tr key={i}>
              <th scope="row">{stepName(span, i)}</th>
              <td>{say(metric, value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
