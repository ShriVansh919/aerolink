import { QrCode as QrIcon, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { Link as To, useLocation, useNavigate, useParams } from 'react-router';
import { plainUrl, putPlace, remove, shortUrl, toggle, type Link } from '@/links';
import { ComposerFields } from '@/ui/composer';
import { CopyButton } from '@/ui/copy-button';
import { NameField } from '@/ui/name-field';
import { QrSheet } from '@/ui/qr-sheet';
import { Switch } from '@/ui/switch';
import { useComposer } from '@/use-composer';
import { Numbers } from './chart';
import { PersonRow } from './lists';
import { pill, Title } from './parts';
import { useDesk } from './scope';
import { Split } from './split';
import { during, earlier, everybody, narrowed, NO_PLACE } from './tally';

/** Every link of the admin's by where it was put, beside everything about the picked one. */
export default function Links() {
  const { links, recent, scope } = useDesk();
  const { id } = useParams();
  const go = useNavigate();
  const { search } = useLocation();
  const composer = useComposer((link) => void go({ pathname: `/dashboard/links/${link.id}`, search }));
  const used = useMemo(() => Map.groupBy(narrowed(recent, scope, ['link', 'goes', 'place']), (c) => c.link), [recent, scope]);
  const clicks = (link: Link) => used.get(link.slug)?.length ?? 0;
  /** The busiest places and links come first, and links without a place last. */
  const groups = useMemo(() => {
    const busiest = links.toReversed().sort((a, b) => clicks(b) - clicks(a));
    const all = (theirs: Link[]) => theirs.reduce((sum, l) => sum + clicks(l), 0);
    return [...Map.groupBy(busiest, (l) => l.place || NO_PLACE)].map(([place, theirs]) => ({ place, theirs, total: all(theirs) })).sort((a, b) => Number(a.place === NO_PLACE) - Number(b.place === NO_PLACE) || b.total - a.total);
  }, [links, used]);
  const shown = links.find((l) => l.id === id) ?? groups[0]?.theirs[0];
  return (
    <Split
      title="Links"
      open={!!id}
      of={shown?.id}
      back="/dashboard/links"
      tools={
        <form noValidate onSubmit={(e) => void composer.submit(e)}>
          <div className="flex h-13 items-center gap-2 rounded-[18px] border border-edge p-1.5 pl-5 transition-[border-color] duration-150 focus-within:border-accent">
            <ComposerFields composer={composer} problemId="problem" />
          </div>
          <p id="problem" role="alert" className="px-5 text-warn not-empty:pt-2">
            {composer.problem}
          </p>
        </form>
      }
      index={groups.map(({ place, theirs, total }) => (
        <li key={place} className="mb-6">
          <h2 className="sticky top-0 z-10 flex justify-between bg-ground px-3 pb-2 font-medium text-muted">
            {place}
            <span className="tabular-nums">{total}</span>
          </h2>
          <ul>
            {theirs.map((link) => (
              <li key={link.id}>
                <To
                  to={{ pathname: `/dashboard/links/${link.id}`, search }}
                  aria-current={link === shown}
                  className={`group relative flex items-center justify-between gap-4 rounded-[14px] px-3 py-2 -outline-offset-2 ${link.on ? '' : 'text-muted line-through'}`}
                >
                  <span className="absolute inset-0 rounded-[14px] transition-colors duration-150 group-hover:bg-panel" />
                  {link === shown && <motion.span layoutId="link" className="absolute inset-0 rounded-[14px] bg-raised" />}
                  <span className="relative z-10 truncate">/{link.slug}</span>
                  <span className={`relative z-10 shrink-0 tabular-nums ${clicks(link) ? 'font-medium' : 'text-muted'}`}>{clicks(link)}</span>
                </To>
              </li>
            ))}
          </ul>
        </li>
      ))}
    >
      {shown && <Record key={shown.id} link={shown} />}
    </Split>
  );
}

function Record({ link }: { link: Link }) {
  const { clicks, recent, scope, span, now } = useDesk();
  const [showQr, setShowQr] = useState(false);
  const only = useMemo(() => ({ ...scope, link: link.slug, place: undefined, goes: undefined }), [scope, link.slug]);
  const here = useMemo(() => narrowed(recent, only), [recent, only]);
  const before = useMemo(() => (scope.range === 'all' ? null : narrowed(during(clicks, ...earlier(span)), only)), [clicks, span, only, scope.range]);
  const people = useMemo(() => everybody(here), [here]);
  const round = `${pill} grid size-11 place-items-center`;
  return (
    <div className="pt-2 pb-16 lg:pt-4">
      <div className="px-6 md:px-12">
        <div className="flex flex-wrap items-center gap-2">
          <input
            defaultValue={link.place ?? ''}
            onBlur={(e) => putPlace(link, e.target.value.trim())}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            maxLength={24}
            aria-label="Where this link is"
            placeholder="Where is it?"
            className="mr-auto h-11 w-40 rounded-full border border-line bg-transparent px-5 placeholder:text-muted focus:border-accent focus:outline-none"
          />
          <Switch on={link.on} onToggle={() => toggle(link)} label={`/${link.slug} is live`} />
          <button onClick={() => remove(link)} aria-label={`Delete /${link.slug}`} className={`${round} ml-2`}>
            <Trash2 size={18} strokeWidth={1.75} aria-hidden />
          </button>
          <button onClick={() => setShowQr(true)} aria-label={`QR code for /${link.slug}`} className={round}>
            <QrIcon size={18} strokeWidth={1.75} aria-hidden />
          </button>
          <CopyButton text={shortUrl(link)} className="h-11 rounded-full px-5" />
        </div>
        <NameField link={link} className="mt-3 text-[clamp(3.25rem,6.6vw,6rem)]" />
        <a href={shortUrl(link)} target="_blank" rel="noreferrer" className="block truncate rounded text-lg text-muted transition-colors duration-150 hover:text-ink">
          {plainUrl(link)}
        </a>
      </div>
      <div className="mt-6">
        <Numbers clicks={here} before={before} span={span} />
      </div>
      <div className="mt-12 px-6 md:px-12">
        <Title>Who opened it</Title>
        <ul className="-mx-3 mt-4 max-w-[640px]">
          {people.slice(0, 40).map((who) => (
            <li key={who.person}>
              <PersonRow who={who} now={now} />
            </li>
          ))}
        </ul>
        {!people.length && <p className="text-muted">Nobody yet</p>}
      </div>
      {showQr && <QrSheet link={link} onClose={() => setShowQr(false)} />}
    </div>
  );
}
