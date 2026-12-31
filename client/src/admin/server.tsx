import { useEffect, useState } from 'react';
import { type Health, HOUR } from '@shared/rules';
import { call } from '@/links';
import { pill } from './parts';
import { useNow, useSeen } from './seen';
import { useDesk } from './scope';
import type { Click } from './tally';
import { bytes, count, length, moment, plural } from './words';

/** How the computer behind AeroLink is doing. */
export default function Server() {
  const { clicks, links } = useDesk();
  const { sample } = useSeen();
  const now = useNow(30_000);
  const [health, setHealth] = useState<Health | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const ask = () => void call<Health>('GET', '/admin/server').then((h) => (setHealth(h), setFailed(false)), () => setFailed(true));
    ask();
    const timer = setInterval(() => document.hidden || ask(), 10_000);
    return () => clearInterval(timer);
  }, []);
  if (!health) return failed ? <p className="m-auto p-6 font-display text-4xl font-medium tracking-[-0.03em]">Can’t reach the server.</p> : null;

  const { memory, storage, busy, cores } = health;
  const late = !health.copied || now - health.copied > 26 * HOUR;
  const full = memory[0] / memory[1] > 0.9 ? 'Memory is nearly full.' : storage[0] / storage[1] > 0.85 ? 'Storage is nearly full.' : busy > 0.9 ? 'The processor is very busy.' : '';
  const facts: [string, string][] = [
    ['Running for', length(now - health.since)],
    ['Last copy of the data', health.copied ? moment(health.copied, now) : 'None yet'],
    ['Data', bytes(health.database)],
    ['Kept in it', `${plural(links.length, 'link')}, ${plural(clicks.length, 'visit')}`],
  ];
  return (
    <div className="px-6 pt-8 pb-16 md:px-12 lg:pt-14">
      <h1 className="font-display text-[clamp(1.9rem,3.2vw,2.75rem)] leading-[1.12] font-medium tracking-[-0.03em]">
        {failed ? 'The server stopped answering.' : full || 'Everything is running.'} <span className="text-muted">{late && !failed ? 'Today’s copy of the data is late.' : ''}</span>
      </h1>
      <dl className="mt-12 grid gap-x-14 gap-y-10 md:grid-cols-3">
        <Meter name="Memory" part={memory[0] / memory[1]} says={bytes(memory[0])} of={`of ${bytes(memory[1])}`} />
        <Meter name="Storage" part={storage[0] / storage[1]} says={bytes(storage[0])} of={`of ${bytes(storage[1])}`} />
        <Meter name="Processor" part={busy} says={`${Math.round(busy * 100)}%`} of={`of ${cores} cores`} />
      </dl>
      <dl className="mt-14 max-w-[640px] border-t border-line">
        {facts.map(([name, value]) => (
          <div key={name} className="flex justify-between gap-6 border-b border-line py-4 text-lg">
            <dt className="text-muted">{name}</dt>
            <dd className="text-right">{value}</dd>
          </div>
        ))}
      </dl>
      {clicks.length > 0 && !sample && (
        <button onClick={() => save(clicks)} className={`${pill} mt-8 px-6 py-3`}>
          Download {count(clicks.length)} visits
        </button>
      )}
    </div>
  );
}

function Meter({ name, part, says, of }: { name: string; part: number; says: string; of: string }) {
  return (
    <div>
      <dt className="font-medium">{name}</dt>
      <dd>
        <span className="mt-1 block font-display text-[40px] leading-12 font-medium tracking-[-0.03em] tabular-nums">
          {says} <span className="font-sans text-base font-normal tracking-normal text-muted">{of}</span>
        </span>
        <span className="mt-3 block h-2 overflow-hidden rounded-full bg-raised">
          <span className="block h-full rounded-full bg-accent transition-[width] duration-500 ease-out" style={{ width: `max(8px, ${part * 100}%)` }} />
        </span>
      </dd>
    </div>
  );
}

const COLUMNS = ['at', 'link', 'url', 'place', 'person', 'name', 'counted', 'robot', 'unsure', 'ip', 'country', 'region', 'city', 'network', 'zone', 'language', 'device', 'browser', 'system', 'screen', 'from', 'stayed', 'acts', 'depth', 'pages'] as const satisfies (keyof Click)[];
/** Saves every visit as a table. A leading sign is escaped, so a spreadsheet never runs a value as a formula. */
function save(clicks: Click[]) {
  const cell = (value: unknown) => {
    const text = String(value ?? '');
    return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
  };
  const rows = clicks.map((c) => COLUMNS.map((column) => cell(column === 'at' ? new Date(c.at).toISOString() : column === 'pages' ? c.pages?.join(' ') : c[column])).join());
  const file = URL.createObjectURL(new Blob([`${COLUMNS.join()}\n${rows.join('\n')}`], { type: 'text/csv' }));
  Object.assign(document.createElement('a'), { href: file, download: 'aerolink-visits.csv' }).click();
  setTimeout(() => URL.revokeObjectURL(file), 1000);
}
