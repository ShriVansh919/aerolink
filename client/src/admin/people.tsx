import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { say } from '@/links';
import { Switch } from '@/ui/switch';
import { PersonRow, whatFor } from './lists';
import { Here, Pills } from './parts';
import { useDesk } from './scope';
import { describe } from './seen';
import { Split } from './split';
import { everybody, isHere, narrowed, UNKNOWN, type Click, type Somebody } from './tally';
import { ago, clock, dayName, length, moment, plural } from './words';

const ORDERS = {
  Latest: (a: Somebody, b: Somebody) => b.last.at - a.last.at,
  Longest: (a: Somebody, b: Somebody) => b.spent - a.spent,
  'Most clicks': (a: Somebody, b: Somebody) => b.clicks.length - a.clicks.length,
};
type Order = keyof typeof ORDERS;
const SHOWN = 100;

export default function People() {
  const { clicks, recent, scope, now } = useDesk();
  const { person } = useParams();
  const [order, setOrder] = useState<Order>('Latest');
  const [all, setAll] = useState(false);
  const people = useMemo(() => everybody(narrowed(recent, scope)).sort(ORDERS[order]), [recent, scope, order]);
  const leftOut = useMemo(() => everybody(clicks.filter((c) => !c.counted)), [clicks]);
  const shown = person ?? (people[0] ?? leftOut[0])?.person;
  // The record is about all they ever did, whatever the list is narrowed to.
  const who = useMemo(() => everybody(clicks.filter((c) => c.person === shown))[0], [clicks, shown]);
  return (
    <Split
      title="People"
      open={!!person}
      of={shown}
      back="/dashboard/people"
      tools={<Pills label="Order" of={Object.keys(ORDERS) as Order[]} picked={order} name={(o) => o} onPick={setOrder} />}
      index={
        <>
          {people.slice(0, all ? undefined : SHOWN).map((one) => (
            <li key={one.person}>
              <PersonRow who={one} now={now} shown={one.person === shown} />
            </li>
          ))}
          {people.length === 0 && <li className="px-3 text-muted">Nobody yet</li>}
          {people.length > SHOWN && !all && (
            <li className="px-3 pt-3">
              <button onClick={() => setAll(true)} className="press rounded-full bg-raised px-4 py-1.5 font-semibold hover:bg-line">
                Show all {people.length}
              </button>
            </li>
          )}
          {leftOut.length > 0 && <li className="px-3 pt-8 pb-2 font-medium text-muted">Not counted</li>}
          {leftOut.map((one) => (
            <li key={one.person}>
              <PersonRow who={one} now={now} shown={one.person === shown} />
            </li>
          ))}
        </>
      }
    >
      {who && <Record key={who.person} who={who} />}
    </Split>
  );
}

function Record({ who }: { who: Somebody }) {
  const { now } = useDesk();
  const { last } = who;
  const here = isHere(last, now);
  const numbers: [string, string][] = [
    [String(who.clicks.length), who.clicks.length === 1 ? 'link opened' : 'links opened'],
    [String(who.sittings), who.sittings === 1 ? 'visit' : 'visits'],
    [who.spent ? length(who.spent) : '–', 'on your sites'],
    [String(who.acts), who.acts === 1 ? 'click or scroll' : 'clicks and scrolls'],
  ];
  return (
    <div className="@container px-6 pt-2 pb-16 md:px-12 lg:pt-4">
      <input
        defaultValue={who.name ?? ''}
        placeholder={who.town}
        maxLength={40}
        aria-label={`Name for the person from ${who.town}`}
        onBlur={(e) => e.target.value.trim() !== (who.name ?? '') && describe(who.person, { name: e.target.value.trim() })}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className="-mx-3 w-[calc(100%+24px)] truncate rounded-[14px] bg-transparent px-3 py-1 font-display text-[clamp(2.25rem,4.4vw,3.75rem)] leading-tight font-medium tracking-[-0.035em] transition-colors duration-150 placeholder:text-ink hover:bg-panel focus:bg-panel focus:outline-none focus:placeholder:text-muted"
      />
      <p className="mt-1 flex items-center gap-2.5 text-lg text-muted">
        {here && <Here />}
        {here ? 'Here now' : `Last here ${ago(last.at, now)}`}
        {last.zone && `, ${clock(here ? now : last.at, last.zone)} their time`}
      </p>

      <dl className="mt-8 flex flex-wrap gap-x-12 gap-y-5">
        {numbers.map(([value, name]) => (
          <div key={name} className="flex flex-col">
            <dt className="order-2 text-muted">{name}</dt>
            <dd className="font-display text-[34px] leading-10 font-medium tracking-[-0.03em] tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-12 grid gap-x-12 gap-y-12 @xl:grid-cols-[minmax(0,1fr)_minmax(200px,32%)]">
        <Journey clicks={who.clicks} />
        <Facts who={who} />
      </div>
    </div>
  );
}

/** Everything they opened, strung on one thread, newest first. */
function Journey({ clicks }: { clicks: Click[] }) {
  const { now } = useDesk();
  const days = [...Map.groupBy(clicks, (c) => dayName(c.at, now))];
  return (
    <div>
      {days.map(([day, theirs]) => (
        <section key={day} className="mb-8 last:mb-0">
          <h2 className="font-medium text-muted">{day}</h2>
          <ol className="relative mt-3 grid gap-5 not-has-[li+li]:before:hidden before:absolute before:top-3 before:bottom-3 before:left-[5px] before:w-0.5 before:rounded-full before:bg-line">
            {theirs.map((c) => (
              <li key={c.id} className="relative pl-8">
                <span className={`absolute top-[7px] left-0 size-3 rounded-full ring-4 ring-ground ${c.acts ? 'bg-accent' : 'bg-edge'}`} />
                <p className="flex items-baseline justify-between gap-4">
                  <span className="font-medium">{whatFor(c)}</span>
                  <span className="shrink-0 text-muted tabular-nums">{clock(c.at)}</span>
                </p>
                <p className="text-muted">{story(c)}</p>
                {c.pages && c.pages.length > 1 && <p className="text-muted">Opened {c.pages.map((page) => (page === '/' ? 'the start' : page.replace(/^\/#?/, ''))).join(', ')}</p>}
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

function story(c: Click) {
  if (c.unsure) return `Probably a robot${c.stayed ? `, stayed ${length(c.stayed)} and did nothing` : ''}`;
  if (c.robot) return 'A robot, not a person';
  if (c.stayed === null) return c.url.includes(location.host.split('.').slice(-3).join('.')) ? 'Left before the page loaded' : 'The stay is only known on your own sites';
  const parts = [`Stayed ${length(c.stayed)}`, c.acts ? plural(c.acts, 'click or scroll', 'clicks and scrolls') : 'did nothing', c.depth !== null && `read ${c.depth}% of the page`];
  return parts.filter(Boolean).join(', ');
}

function Facts({ who }: { who: Somebody }) {
  const { last, first } = who;
  const { now } = useDesk();
  const go = useNavigate();
  const { search } = useLocation();
  function count() {
    describe(who.person, { counted: !last.counted });
    // They move to another part of the list, and stay the one on show.
    void go({ pathname: `/dashboard/people/${who.person}`, search }, { replace: true });
  }
  const facts: [string, string | null][] = [
    ['IP address', last.ip ?? 'Erased after 90 days'],
    ['Network', last.network],
    ['Place', [...new Set([last.city, last.region, last.country])].filter((part) => part && part !== UNKNOWN).join(', ')],
    ['Device', [last.device, last.screen?.replace('x', ' × ')].filter(Boolean).join(', ')],
    ['Browser', [last.browser, last.system].filter((part) => part !== UNKNOWN).join(' on ')],
    ['Language', last.language],
    ['Came from', first.from],
    ['First here', moment(first.at, now)],
  ];
  return (
    <div>
      <dl className="grid gap-4">
        {facts.map(
          ([name, value]) =>
            value &&
            value !== UNKNOWN && (
              <div key={name}>
                <dt className="text-muted">{name}</dt>
                <dd className="break-words">
                  {name === 'IP address' && last.ip ? (
                    <button onClick={() => void navigator.clipboard.writeText(value).then(() => say({ text: 'IP address copied' }))} title="Copy" className="rounded tabular-nums underline decoration-edge underline-offset-4 hover:decoration-ink">
                      {value}
                    </button>
                  ) : (
                    value
                  )}
                </dd>
              </div>
            ),
        )}
      </dl>
      <div className="mt-7 flex items-center justify-between gap-4 border-t border-line pt-6">
        <span>
          Count them
          <span className="block text-muted">Off for yourself or a friend</span>
        </span>
        <Switch on={last.counted} onToggle={count} label="Count this person" />
      </div>
    </div>
  );
}
