import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Link as To, useParams } from 'react-router';
import { GUEST_LINKS, type Account, type AccountLink } from '@shared/rules';
import { call, say } from '@/links';
import { Switch } from '@/ui/switch';
import { pill } from './parts';
import { useNow } from './seen';
import { Split } from './split';
import { ago, count, date, plural } from './words';

/** Everyone else who signed in with Google, and the links they made. */
export default function Accounts() {
  const { id } = useParams();
  const now = useNow(30_000);
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const load = () => void call<Account[]>('GET', '/admin/accounts').then(setAccounts, (error: Error) => say({ text: error.message }));
  useEffect(load, []);
  const shown = accounts?.find((a) => a.id === id) ?? accounts?.[0];
  if (accounts?.length === 0) return <h1 className="px-6 pt-8 font-display text-[clamp(1.9rem,3.2vw,2.75rem)] leading-[1.12] font-medium tracking-[-0.03em] md:px-12 lg:pt-14">Nobody else has signed in yet.</h1>;
  return (
    <Split
      alone
      title="Accounts"
      open={!!id}
      of={shown?.id}
      back="/dashboard/accounts"
      index={accounts?.map((a) => (
        <li key={a.id}>
          <To to={`/dashboard/accounts/${a.id}`} aria-current={a === shown} className="group relative flex items-center gap-4 rounded-[14px] px-3 py-2.5 -outline-offset-2">
            <span className="absolute inset-0 rounded-[14px] transition-colors duration-150 group-hover:bg-panel" />
            {a === shown && <motion.span layoutId="account" className="absolute inset-0 rounded-[14px] bg-raised" />}
            <span className={`relative z-10 min-w-0 flex-1 ${a.blocked ? 'opacity-50' : ''}`}>
              <span className="block truncate font-medium">{a.name}</span>
              <span className="block truncate text-muted">{a.blocked ? 'Blocked' : plural(a.links.length, 'link')}</span>
            </span>
            <span className="relative z-10 shrink-0 text-muted">{ago(a.seen, now)}</span>
          </To>
        </li>
      ))}
    >
      {shown && <Record account={shown} now={now} onChange={load} />}
    </Split>
  );
}

function Record({ account, now, onChange }: { account: Account; now: number; onChange: () => void }) {
  const save = (path: string, body: object) => void call('PATCH', `/admin/${path}`, body).then(onChange, (error: Error) => say({ text: error.message }));
  const clicks = account.links.reduce((sum, l) => sum + l.clicks, 0);
  return (
    <div className="px-6 pt-2 pb-16 md:px-12 lg:pt-4">
      <div className="flex flex-wrap items-start justify-between gap-6">
        <h2 className="font-display text-[clamp(2.25rem,4.4vw,3.75rem)] leading-tight font-medium tracking-[-0.035em]">{account.name}</h2>
        <button onClick={() => save(`accounts/${account.id}`, { blocked: !account.blocked })} className={`${pill} mt-2 px-6 py-2.5`}>
          {account.blocked ? 'Unblock' : 'Block'}
        </button>
      </div>
      <p className="mt-1 text-lg text-muted">{account.email}</p>
      <p className="mt-1 text-lg text-muted">
        Joined {date(account.joined)}, last here {ago(account.seen, now)}
      </p>
      <p className="mt-10 flex justify-between text-muted">
        <span>
          {account.links.length} of {GUEST_LINKS} links
        </span>
        <span>{plural(clicks, 'click')}</span>
      </p>
      <ul className="mt-3 border-t border-line">
        {account.links.map((link) => (
          <Theirs key={link.id} link={link} now={now} onToggle={() => save(`links/${link.id}`, { on: !link.on })} />
        ))}
      </ul>
    </div>
  );
}

function Theirs({ link, now, onToggle }: { link: AccountLink; now: number; onToggle: () => void }) {
  const ended = link.ends !== null && link.ends < now;
  return (
    <li className="flex items-center gap-5 border-b border-line py-4">
      <span className="min-w-0 flex-1">
        <a href={`/${link.slug}`} target="_blank" rel="noreferrer" className="block truncate rounded font-medium hover:underline">
          /{link.slug}
        </a>
        <span className="block truncate text-muted">{link.url.replace(/^https?:\/\/(www\.)?/, '')}</span>
        {link.ends && <span className="block text-muted">{ended ? 'Ended' : 'Works until'} {date(link.ends)}</span>}
      </span>
      <span className="shrink-0 font-medium tabular-nums">{count(link.clicks)}</span>
      <Switch on={link.on} onToggle={onToggle} label={`/${link.slug} is live`} />
    </li>
  );
}
