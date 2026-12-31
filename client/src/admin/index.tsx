import { X } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo } from 'react';
import { Link as To, Navigate, NavLink, Route, Routes, ScrollRestoration, useLocation } from 'react-router';
import { HOUR } from '@shared/rules';
import { signOut, useStore } from '@/links';
import Accounts from './accounts';
import Links from './links';
import { whatFor } from './lists';
import Overview from './overview';
import { Here, pill, Pills, Tip } from './parts';
import People from './people';
import { sampleVisits } from './sample';
import { DeskContext, RANGES, useDesk, useScope } from './scope';
import { loadVisits, showSample, useLiveVisits, useNow, useSeen } from './seen';
import Server from './server';
import { during, everybody, isHere, join, KEYS, narrowed, spanOf, type Click } from './tally';
import { count, length, plural, weekHour } from './words';

/** The admin's own dashboard. One list of clicks feeds all of it, and one set of filters narrows all of it. */
export default function Admin() {
  const { links } = useStore();
  const { visits, people, sample, failed } = useSeen();
  const now = useNow(30_000);
  const { scope, change } = useScope();
  useLiveVisits();

  const clicks = useMemo(() => (links && (sample || visits) ? join(sample ? sampleVisits(links, sample) : visits!, links, people) : null), [links, visits, people, sample]);
  const oldest = clicks?.at(-1)?.at;
  // Steps of time start on the hour, so they only need working out again when the hour is over.
  const hour = Math.floor(now / HOUR);
  const span = useMemo(() => spanOf(scope.range, now, oldest), [scope.range, hour, oldest]);
  const recent = useMemo(() => during(clicks ?? [], span.from, span.to), [clicks, span]);
  const ready = links && clicks;

  return (
    <DeskContext value={{ links: links ?? [], clicks: clicks ?? [], recent, span, now, scope, change }}>
      <div className="bg-side lg:grid lg:h-dvh lg:grid-cols-[264px_minmax(0,1fr)]">
        <title>Dashboard | AeroLink</title>
        <Side />
        <main className="flex min-h-dvh flex-col rounded-t-[32px] bg-ground lg:min-h-0 lg:overflow-hidden lg:rounded-l-[40px] lg:rounded-tr-none">
          {ready && (
            <Routes>
              <Route index element={<Scoped key="overview" page={<Overview />} />} />
              <Route path="people/:person?" element={<Scoped key="people" page={<People />} />} />
              <Route path="links/:id?" element={<Scoped key="links" page={<Links />} />} />
              <Route path="accounts/:id?" element={<Plain page={<Accounts />} />} />
              <Route path="server" element={<Plain page={<Server />} />} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          )}
          {!ready && failed && (
            <div className="m-auto grid justify-items-center gap-6 p-6 text-center">
              <p className="font-display text-4xl font-medium tracking-[-0.03em]">Can’t load your visits</p>
              <button onClick={() => void loadVisits()} className={`${pill} px-7 py-4 text-lg`}>
                Try again
              </button>
            </div>
          )}
        </main>
      </div>
      <Tip />
      <ScrollRestoration />
    </DeskContext>
  );
}

const Plain = ({ page }: { page: React.ReactNode }) => <div className="min-h-0 flex-1 lg:overflow-y-auto">{page}</div>;
const Scoped = ({ page }: { page: React.ReactNode }) => (
  <>
    <ScopeBar />
    <Plain page={page} />
  </>
);

function Side() {
  const { me } = useStore();
  const { clicks, recent, links, scope } = useDesk();
  const { pathname, search } = useLocation();
  const people = useMemo(() => new Set(narrowed(recent, scope).map((c) => c.person)).size, [recent, scope]);
  const pages: [string, string, number?][] = [['', 'Overview'], ['/people', 'People', people], ['/links', 'Links', links.length], ['/accounts', 'Accounts'], ['/server', 'Server']];
  const at = pages.findLast(([path]) => pathname.startsWith(`/dashboard${path}`))?.[0];
  return (
    <aside className="flex min-h-0 flex-col gap-6 p-4 pt-6 max-lg:gap-4">
      <To to="/" viewTransition className="w-fit rounded px-3 font-display text-xl font-semibold">
        AeroLink
      </To>
      <nav aria-label="Dashboard" className="max-lg:-mx-4 max-lg:overflow-x-auto max-lg:px-4">
        <ul className="flex lg:flex-col">
          {pages.map(([path, name, amount]) => (
            <li key={path} className="shrink-0">
              <NavLink to={{ pathname: `/dashboard${path}`, search }} end={!path} className="group relative flex items-center justify-between gap-3 rounded-[14px] px-3 py-2.5 text-lg font-medium -outline-offset-2">
                <span className="absolute inset-0 rounded-[14px] transition-colors duration-150 group-hover:bg-side-raised/50" />
                {path === at && <motion.span layoutId="page" className="absolute inset-0 rounded-[14px] bg-side-raised" />}
                <span className="relative z-10">{name}</span>
                {!!amount && <span className="relative z-10 text-base font-normal text-muted tabular-nums max-lg:hidden">{count(amount)}</span>}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <HereNow clicks={clicks} />
      {me && (
        <div className="mt-auto flex items-center justify-between gap-4 px-3 max-lg:absolute max-lg:top-4 max-lg:right-4">
          <span className="truncate font-medium max-lg:hidden">{me.name}</span>
          <button onClick={() => void signOut()} className={`${pill} shrink-0 px-4 py-1.5`}>
            Sign out
          </button>
        </div>
      )}
    </aside>
  );
}

/** Whoever is on one of the admin's sites at this moment. */
function HereNow({ clicks }: { clicks: Click[] }) {
  const now = useNow(1000);
  const { search } = useLocation();
  const here = everybody(clicks.filter((c) => c.counted && isHere(c, now)));
  return (
    <section className="px-3 max-lg:hidden">
      <h2 className="font-medium text-muted">Here now</h2>
      {here.length === 0 && <p className="mt-1">Nobody</p>}
      <ul className="mt-2 grid grid-cols-1 gap-3">
        {here.slice(0, 5).map((who) => (
          <li key={who.person}>
            <To to={{ pathname: `/dashboard/people/${who.person}`, search }} className="block rounded">
              <span className="flex items-center gap-2 font-medium">
                <Here />
                <span className="min-w-0 flex-1 truncate">{who.name ?? who.town}</span>
                <span className="font-normal text-muted tabular-nums">{length(Math.max(0, now - who.last.at))}</span>
              </span>
              <span className="block truncate pl-4 text-muted">{whatFor(who.last)}</span>
            </To>
          </li>
        ))}
      </ul>
      {here.length > 5 && <p className="mt-2 text-muted">and {here.length - 5} more</p>}
    </section>
  );
}

/** What the page is narrowed to on the left, the time on the right. */
function ScopeBar() {
  const { recent, scope, change } = useDesk();
  const { sample } = useSeen();
  const robots = useMemo(() => recent.filter((c) => c.robot && c.counted).length, [recent]);
  const chips: [string, () => void][] = [
    ...(sample ? [['Sample visits', () => showSample(false)] as [string, () => void]] : []),
    ...(scope.robots ? [['Robots', () => change({ robots: false })] as [string, () => void]] : []),
    ...KEYS.filter((key) => scope[key] !== undefined).map((key): [string, () => void] => [key === 'hour' ? weekHour(scope[key]!) : scope[key]!, () => change({ [key]: undefined })]),
  ];
  return (
    <div className="z-20 flex min-h-[76px] shrink-0 items-center justify-between gap-x-6 gap-y-3 px-6 py-3 max-md:flex-col-reverse max-md:items-stretch md:px-12">
      <ul className="flex flex-wrap items-center gap-2">
        {chips.map(([name, drop]) => (
          <li key={name}>
            <button onClick={drop} aria-label={`Remove ${name}`} className="press flex items-center gap-1.5 rounded-full bg-ink py-1.5 pr-2.5 pl-4 font-medium text-ground hover:bg-white">
              {name} <X size={16} strokeWidth={2} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {robots > 0 && !scope.robots && (
          <button onClick={() => change({ robots: true })} className="rounded whitespace-nowrap text-muted transition-colors duration-150 hover:text-ink max-md:order-last">
            {plural(robots, 'robot')} left out
          </button>
        )}
        <Pills label="Time" of={RANGES} picked={scope.range} name={(r) => (r === 'all' ? 'All' : r)} onPick={(range) => change({ range })} />
      </div>
    </div>
  );
}
