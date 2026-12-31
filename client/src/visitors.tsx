import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { Link as To } from 'react-router';
import type { Guest, LinkTally, Report, Tally, Visit } from '@shared/rules';
import { call, signIn, useClicks, useStore } from './links';
import Nowhere from './nowhere';
import { Count } from './ui/count';
import { Strand } from './ui/strand';

const RANGES = [
  [1, 'Today'],
  [7, '7 days'],
  [30, '30 days'],
  [90, '90 days'],
] as const;
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
function length(ms: number | null) {
  if (ms === null) return null;
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds}s` : seconds < 3600 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
}
function when(at: number) {
  const date = new Date(at);
  const time = date.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' });
  return date.toDateString() === new Date().toDateString() ? time : `${date.toLocaleDateString('en', { month: 'short', day: 'numeric' })}, ${time}`;
}

/** The admin's own page: who opened their links, from where, and what they did next. */
export default function Visitors() {
  const { me, links, canSignIn } = useStore();
  const [days, setDays] = useState<number>(7);
  const [link, setLink] = useState<string | null>(null);
  const [seen, setSeen] = useState<Report | null>(null);
  const [failed, setFailed] = useState(false);
  const [stale, setStale] = useState(0);

  useEffect(() => {
    if (!me?.admin) return;
    let current = true;
    call<Report>('GET', `/admin/report?${new URLSearchParams({ days: String(days), zone: ZONE, ...(link && { link }) })}`).then(
      (report) => current && (setSeen(report), setFailed(false)),
      () => current && setFailed(true),
    );
    return () => void (current = false);
  }, [me, days, link, stale]);
  // A click shows up at once; how long people stay is asked for now and then.
  useClicks(() => setTimeout(() => setStale((n) => n + 1), 300));
  useEffect(() => {
    const timer = setInterval(() => document.hidden || setStale((n) => n + 1), 20_000);
    return () => clearInterval(timer);
  }, []);

  if (!links) return null;
  if (!me)
    return (
      <main className="grid h-dvh place-content-center justify-items-center gap-8">
        <title>Visitors | AeroLink</title>
        <h1 className="font-display text-6xl font-medium tracking-[-0.03em]">Visitors</h1>
        <button onClick={() => signIn()} disabled={!canSignIn} className="press rounded-full bg-ink px-8 py-4 text-lg font-semibold text-ground hover:bg-white disabled:opacity-40">
          Sign in with Google
        </button>
      </main>
    );
  if (!me.admin) return <Nowhere />;

  return (
    <div className="bg-side lg:grid lg:h-dvh lg:grid-cols-[384px_minmax(0,1fr)]">
      <title>Visitors | AeroLink</title>
      <aside className="flex min-h-0 flex-col gap-5 p-4 pt-5">
        <div className="flex items-center justify-between px-3">
          <To to="/" viewTransition className="rounded font-display text-xl font-semibold">
            AeroLink
          </To>
          <To to="/dashboard" viewTransition className="press rounded-full bg-raised px-5 py-2 font-semibold hover:bg-line">
            Links
          </To>
        </div>
        <ul className="-mx-4 flex min-h-0 flex-1 gap-1 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:overflow-x-hidden lg:overflow-y-auto lg:px-0">
          <Pick shown={!link} onPick={() => setLink(null)} name="All links" note={plural(seen?.links.length ?? 0, 'link')} />
          {seen?.links.map((l) => (
            <Pick key={l.id} shown={l.id === link} onPick={() => setLink(l.id)} name={`/${l.slug}`} note={noteOf(l)} count={l.visits} />
          ))}
        </ul>
      </aside>
      <main className="min-h-[720px] rounded-t-[32px] bg-ground lg:min-h-0 lg:overflow-y-auto lg:rounded-l-[40px] lg:rounded-tr-none">
        <h1 className="sr-only">Visitors</h1>
        {seen ? (
          <Sheet seen={seen} days={days} onDays={setDays} />
        ) : (
          failed && <p className="grid h-full place-content-center font-display text-4xl font-medium">Can’t load visitors</p>
        )}
      </main>
    </div>
  );
}

const noteOf = (l: LinkTally) => [l.place, l.stayed !== null && `${length(l.stayed)} usual stay`].filter(Boolean).join(', ') || l.url.replace(/^https?:\/\//, '');

function Pick({ shown, onPick, name, note, count }: { shown: boolean; onPick: () => void; name: string; note: string; count?: number }) {
  return (
    <li className="shrink-0">
      <button onClick={onPick} aria-current={shown} className="group relative flex w-full items-center gap-4 rounded-[20px] px-4 py-3 text-left -outline-offset-2">
        <span className="absolute inset-0 rounded-[20px] transition-colors duration-150 group-hover:bg-side-raised/50" />
        {shown && <motion.span layoutId="picked" className="absolute inset-0 rounded-[20px] bg-side-raised" />}
        <span className="relative min-w-0 flex-1">
          <span className="block truncate font-display text-lg font-medium">{name}</span>
          <span className="block truncate text-muted max-lg:hidden">{note}</span>
        </span>
        {count !== undefined && <span className="relative font-display text-lg font-medium tabular-nums">{count}</span>}
      </button>
    </li>
  );
}

function Sheet({ seen, days, onDays }: { seen: Report; days: number; onDays: (days: number) => void }) {
  // A line needs two points, so a single day is drawn flat.
  const values = useMemo(() => (seen.days.length > 1 ? seen.days.map((d) => d.visits) : [seen.visits, seen.visits]), [seen]);
  const facts: [string, string, string][] = [
    [seen.people.toLocaleString('en'), 'people', plural(seen.returning, 'came back', 'came back')],
    [length(seen.stayed) ?? '–', 'usual stay', seen.measured ? `from ${plural(seen.measured, 'visit')}` : 'your own sites only'],
    [seen.measured ? `${Math.round((seen.acted / seen.measured) * 100)}%` : '–', 'interacted', plural(seen.acted, 'visit')],
  ];
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-6 px-6 pt-8 md:px-12 md:pt-10">
        <p className="font-display text-[clamp(4rem,9vw,8rem)] leading-none font-medium tracking-[-0.04em]">
          <Count value={seen.visits} /> <span className="text-[0.4em] tracking-[-0.02em] text-muted">{seen.visits === 1 ? 'visit' : 'visits'}</span>
        </p>
        <div role="radiogroup" aria-label="Time range" className="flex rounded-full bg-panel p-1">
          {RANGES.map(([value, name]) => (
            <button key={value} role="radio" aria-checked={value === days} onClick={() => onDays(value)} className="relative rounded-full px-4 py-2 font-medium">
              {value === days && <motion.span layoutId="days" className="absolute inset-0 rounded-full bg-line" />}
              <span className={`relative ${value === days ? 'text-ink' : 'text-muted'}`}>{name}</span>
            </button>
          ))}
        </div>
      </div>
      <Strand values={values} slack={!seen.visits} threads={26} className="mt-4 block h-[190px] w-full" />
      <dl className="grid gap-8 px-6 py-10 sm:grid-cols-3 md:px-12">
        {facts.map(([value, name, note]) => (
          <div key={name} className="flex flex-col">
            <dt className="order-2 text-lg">
              {name} <span className="text-muted">· {note}</span>
            </dt>
            <dd className="font-display text-5xl font-medium tracking-[-0.03em] tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-x-16 gap-y-10 px-6 pb-12 md:grid-cols-2 md:px-12">
        <Bars title="Where the links are" rows={seen.places} />
        <Bars title="Countries" rows={seen.countries} />
      </div>
      <Visits seen={seen} />
      <Guests />
    </>
  );
}

function Bars({ title, rows }: { title: string; rows: Tally[] }) {
  const most = Math.max(...rows.map((r) => r.visits), 1);
  return (
    <section>
      <h2 className="mb-4 font-display text-2xl font-medium">{title}</h2>
      {rows.length === 0 && <p className="text-muted">Nothing yet</p>}
      <ul className="grid gap-3">
        {rows.map((r) => (
          <li key={r.name}>
            <span className="flex justify-between gap-4">
              <span className="truncate">{r.name}</span>
              <span className="shrink-0 text-muted tabular-nums">
                {r.visits} · {plural(r.people, 'person', 'people')}
              </span>
            </span>
            <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-panel">
              <span className="block h-full rounded-full bg-accent" style={{ width: `${(r.visits / most) * 100}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Visits({ seen }: { seen: Report }) {
  const [robots, setRobots] = useState(false);
  const rows = seen.recent.filter((v) => robots || !v.robot);
  return (
    <section className="border-t border-line px-6 py-10 md:px-12">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <h2 className="font-display text-2xl font-medium">Latest visits</h2>
        {seen.robots > 0 && (
          <label className="flex cursor-pointer items-center gap-2.5 text-muted">
            <input type="checkbox" checked={robots} onChange={(e) => setRobots(e.target.checked)} className="size-4 accent-accent" />
            Show {plural(seen.robots, 'robot')}
          </label>
        )}
      </div>
      {rows.length === 0 && <p className="text-muted">Nobody yet</p>}
      <ul className="divide-y divide-line">
        {rows.map((v) => (
          <Row key={v.id} visit={v} />
        ))}
      </ul>
    </section>
  );
}

function Row({ visit: v }: { visit: Visit }) {
  const place = [v.city, v.region !== v.city && v.region, v.country].filter(Boolean).join(', ') || 'Unknown place';
  const cell = 'min-w-0 *:block *:truncate [&>:last-child]:text-muted';
  return (
    <li className={`grid gap-x-6 gap-y-2 py-4 sm:grid-cols-2 xl:grid-cols-[1fr_1.5fr_1.2fr_1fr] ${v.robot ? 'opacity-60' : ''}`}>
      <span className={cell}>
        <span className="font-medium">/{v.slug}</span>
        <span>{when(v.at)}</span>
      </span>
      <span className={cell}>
        <span title={place}>{place}</span>
        <span title={v.network ?? undefined}>{[v.ip ?? 'IP erased', v.network].filter(Boolean).join(' · ')}</span>
      </span>
      <span className={cell}>
        <span>{v.robot ? 'Robot' : `${v.device}, ${v.browser}`}</span>
        <span>{[v.system, v.came_from && `from ${v.came_from}`].filter(Boolean).join(' · ')}</span>
      </span>
      <span className={cell}>
        <span>{v.stayed === null ? 'Stay not known' : `Stayed ${length(v.stayed)}`}</span>
        <span>{[v.acts !== null && plural(v.acts, 'action'), v.times > 1 && `${v.times} visits in all`].filter(Boolean).join(' · ') || (v.robot ? '' : 'First visit')}</span>
      </span>
    </li>
  );
}

function Guests() {
  const [guests, setGuests] = useState<Guest[]>([]);
  const load = () => void call<Guest[]>('GET', '/admin/guests').then(setGuests, () => {});
  useEffect(load, []);
  if (!guests.length) return null;
  return (
    <section className="border-t border-line px-6 py-10 md:px-12">
      <h2 className="mb-4 font-display text-2xl font-medium">People with an account</h2>
      <ul className="divide-y divide-line">
        {guests.map((g) => (
          <li key={g.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
            <span className="min-w-0 *:block *:truncate">
              <span className="font-medium">{g.name}</span>
              <span className="text-muted">
                {g.email} · {plural(g.links, 'link')}, {plural(g.clicks, 'click')} · last here {when(g.seen_at)}
              </span>
            </span>
            <button onClick={() => void call('POST', `/admin/guests/${g.id}`, { blocked: !g.blocked }).then(load)} className="press rounded-full bg-raised px-5 py-2 font-semibold hover:bg-line">
              {g.blocked ? 'Unblock' : 'Block'}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
