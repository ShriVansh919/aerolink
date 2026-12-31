import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { Link as To, useLocation } from 'react-router';
import { Here, pill, tells } from './parts';
import { useDesk } from './scope';
import { everybody, isHere, narrowed, NO_PLACE, rank, totals, type Click, type Key, type Somebody } from './tally';
import { ago, count, length, plural } from './words';

const SHOWN = 7;
const NAMES: Partial<Record<Key, string>> = { place: 'Place', from: 'Came from', country: 'Country', city: 'City', network: 'Network', device: 'Device', browser: 'Browser', system: 'System', language: 'Language' };

type Row = { name: string; size: number; says: string; more: string };

/** Amounts with their names, largest first. Picking one narrows every page to it. */
function Bars({ rows, of }: { rows: Row[]; of: Key }) {
  const { scope, pick } = useDesk();
  const [all, setAll] = useState(false);
  const most = Math.max(...rows.map((r) => r.size), 1);
  const shown = all ? rows : rows.slice(0, SHOWN);
  if (!rows.length) return <p className="mt-6 text-muted">Nothing yet</p>;
  return (
    <>
      <ul className="mt-5 grid gap-1">
        {shown.map((r) => (
          <li key={r.name}>
            <button
              aria-pressed={scope[of] === r.name}
              onClick={() => pick(of, r.name)}
              {...tells(r.more, true)}
              className={`group relative flex h-10 w-full items-center justify-between gap-4 overflow-hidden rounded-[10px] px-3 text-left -outline-offset-2 transition-opacity duration-150 ${scope[of] && scope[of] !== r.name ? 'opacity-45 hover:opacity-100' : ''}`}
            >
              <span
                className="absolute inset-y-0 left-0 rounded-r-[4px] bg-accent/22 transition-[width,background-color] duration-300 ease-out group-hover:bg-accent/34"
                style={{ width: `max(3px, ${(r.size / most) * 100}%)` }}
              />
              <span className="relative truncate">{r.name}</span>
              <span className="relative shrink-0 font-medium tabular-nums">{r.says}</span>
            </button>
          </li>
        ))}
      </ul>
      {rows.length > SHOWN && (
        <button onClick={() => setAll(!all)} className={`${pill} mt-4 px-4 py-1.5`}>
          {all ? 'Show fewer' : `Show all ${rows.length}`}
        </button>
      )}
    </>
  );
}

/** The same clicks counted by one thing or another: country, city, network and so on. */
export function Breakdown({ keys }: { keys: Key[] }) {
  const { recent, scope } = useDesk();
  const [key, setKey] = useState(keys.find((k) => scope[k]) ?? keys[0]);
  const rows = useMemo(
    () =>
      rank(narrowed(recent, scope, key === 'place' ? ['place', 'link'] : [key]), key).map((r) => ({
        name: r.name,
        size: r.clicks,
        says: count(r.clicks),
        more: `${plural(r.clicks, 'click')}, ${plural(r.people, 'person', 'people')}${r.usual === null ? '' : `, usually ${length(r.usual)}`}`,
      })),
    [recent, scope, key],
  );
  return (
    <div>
      <div role="group" aria-label="Count by" className="flex h-9 items-center gap-x-4">
        {keys.map((one) => (
          <button key={one} aria-pressed={one === key} onClick={() => setKey(one)} className={`relative rounded py-1 font-medium transition-colors duration-150 ${one === key ? 'text-ink' : 'text-muted hover:text-ink'}`}>
            {NAMES[one]}
            {one === key && <motion.span layoutId={`by-${keys[0]}`} className="absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full bg-accent" />}
          </button>
        ))}
      </div>
      <Bars key={key} rows={rows} of={key} />
    </div>
  );
}

/** How long people usually stay on each of the admin's sites. */
export function SiteStays() {
  const { recent, scope } = useDesk();
  const rows = useMemo(
    () =>
      [...Map.groupBy(narrowed(recent, scope, ['goes', 'link']).filter((c) => c.stayed !== null), (c) => c.goes)]
        .map(([name, clicks]) => ({ name, ...totals(clicks) }))
        .sort((a, b) => b.usual! - a.usual!)
        .map((t) => ({ name: t.name, size: t.usual!, says: length(t.usual!), more: `${t.acted} of ${plural(t.measured, 'click')} led to something, ${length(t.spent)} in all` })),
    [recent, scope],
  );
  return (
    <div>
      <p className="flex h-9 items-center font-medium">Usual stay</p>
      <Bars rows={rows} of="goes" />
    </div>
  );
}

export const whatFor = (click: Click) => `${click.goes}${click.place === NO_PLACE ? '' : ` from ${click.place}`}`;

/** Someone in a list: who they are, what they opened last, and when. */
export function PersonRow({ who, now, shown }: { who: Somebody; now: number; shown?: boolean }) {
  const { search } = useLocation();
  return (
    <To to={{ pathname: `/dashboard/people/${who.person}`, search }} aria-current={shown} className="group relative flex items-center gap-4 rounded-[14px] px-3 py-2.5 -outline-offset-2">
      <span className="absolute inset-0 rounded-[14px] transition-colors duration-150 group-hover:bg-panel" />
      {shown && <motion.span layoutId="person" className="absolute inset-0 rounded-[14px] bg-raised" />}
      <span className="relative z-10 min-w-0 flex-1">
        <span className="flex items-center gap-2 font-medium">
          <span className="truncate">{who.name ?? who.town}</span>
          {isHere(who.last, now) && <Here />}
        </span>
        <span className="block truncate text-muted">{whatFor(who.last)}</span>
      </span>
      <span className="relative z-10 shrink-0 text-muted tabular-nums">{ago(who.last.at, now)}</span>
    </To>
  );
}

/** The people who came last, with what is known about them. */
export function Latest() {
  const { recent, scope, now } = useDesk();
  const { search } = useLocation();
  const people = useMemo(() => everybody(narrowed(recent, scope)), [recent, scope]);
  if (!people.length) return <p className="mt-4 text-muted">Nobody yet</p>;
  // A narrow page leaves out the device, then the network. Both are in the person's own record.
  const columns =
    'grid grid-cols-[1.35fr_1.6fr_1fr_0.55fr_0.65fr] items-center gap-x-5 px-3 *:truncate max-lg:hidden @3xl:grid-cols-[1.35fr_1.6fr_0.95fr_1.05fr_0.55fr_0.65fr] @5xl:grid-cols-[1.35fr_1.6fr_0.95fr_1.05fr_1.15fr_0.55fr_0.65fr]';
  return (
    <div className="@container">
      <p className={`${columns} mt-4 pb-2 text-muted`}>
        <span>Who</span>
        <span>Opened</span>
        <span>IP address</span>
        <span className="hidden @3xl:block">Network</span>
        <span className="hidden @5xl:block">Device</span>
        <span>Stayed</span>
        <span className="text-right">When</span>
      </p>
      <ul className="-mx-3 lg:mx-0">
        {people.slice(0, SHOWN).map((who) => (
          <motion.li key={who.person} layout="position" initial={false} className="lg:border-t lg:border-line">
            <To to={{ pathname: `/dashboard/people/${who.person}`, search }} className={`${columns} h-12 rounded-[10px] -outline-offset-2 transition-colors duration-150 hover:bg-panel`}>
              <span className="flex items-center gap-2 font-medium">
                <span className="truncate">{who.name ?? who.town}</span>
                {isHere(who.last, now) && <Here />}
              </span>
              <span>{whatFor(who.last)}</span>
              <span className="text-muted tabular-nums">{who.last.ip ?? 'Erased'}</span>
              <span className="hidden text-muted @3xl:block">{who.last.network}</span>
              <span className="hidden text-muted @5xl:block">{[who.last.device, who.last.browser].join(', ')}</span>
              <span className="tabular-nums">{who.spent ? length(who.spent) : '–'}</span>
              <span className="text-right text-muted tabular-nums">{ago(who.last.at, now)}</span>
            </To>
            <div className="lg:hidden">
              <PersonRow who={who} now={now} />
            </div>
          </motion.li>
        ))}
      </ul>
      {people.length > SHOWN && (
        <To to={{ pathname: '/dashboard/people', search }} className={`${pill} mt-4 inline-block px-4 py-1.5`}>
          Show all {people.length}
        </To>
      )}
    </div>
  );
}
