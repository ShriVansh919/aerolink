import { ArrowUpRight, QrCode as QrIcon, Trash2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link as To } from 'react-router';
import { GUEST_DAYS, GUEST_LINKS } from '@shared/rules';
import { DYES } from './dyes';
import {
  load,
  plainUrl,
  pointLabel,
  RANGES,
  remove,
  say,
  series,
  setDemo,
  shorten,
  shortUrl,
  signIn,
  signOut,
  startOf,
  takeWaiting,
  toggle,
  useClicks,
  useDemoTraffic,
  useShownLink,
  useStore,
  type Link,
  type Range,
} from './links';
import { ComposerFields } from './ui/composer';
import { CopyButton } from './ui/copy-button';
import { Count } from './ui/count';
import { NameField } from './ui/name-field';
import { QrSheet } from './ui/qr-sheet';
import { Spool } from './ui/spool';
import { Strand, type StrandHandle } from './ui/strand';
import { Switch } from './ui/switch';
import { TimeSheet } from './ui/time-sheet';
import { useComposer } from './use-composer';
import { length } from './words';

const pill = 'press rounded-full bg-raised font-semibold hover:bg-line';

export default function Dashboard() {
  const { links, failed } = useStore();
  const { link, show } = useShownLink();
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    void panel.current?.scrollTo(0, 0);
  }, [link?.id]);
  useDemoTraffic();
  return (
    <div className="bg-side lg:grid lg:h-dvh lg:grid-cols-[384px_minmax(0,1fr)]">
      <title>Dashboard | AeroLink</title>
      <Side links={links} shown={link} show={show} />
      <motion.main ref={panel} layoutScroll className="relative flex min-h-[720px] flex-col overflow-hidden rounded-t-[32px] bg-ground lg:min-h-0 lg:overflow-y-auto lg:rounded-l-[40px] lg:rounded-tr-none">
        <h1 className="sr-only">Your links</h1>
        {link && <Record link={link} />}
        {links?.length === 0 && <p className="m-auto p-6 text-center font-display text-5xl font-medium tracking-[-0.03em]">Paste a link to start</p>}
        {!links && failed && (
          <div className="m-auto grid justify-items-center gap-6 p-6 text-center">
            <p className="font-display text-4xl font-medium tracking-[-0.03em]">Can’t reach AeroLink</p>
            <button onClick={() => void load()} className={`${pill} px-7 py-4 text-lg`}>
              Try again
            </button>
          </div>
        )}
      </motion.main>
    </div>
  );
}

function Side({ links, shown, show }: { links: Link[] | null; shown?: Link; show: (id: string) => void }) {
  const { demo, failed, me, canSignIn } = useStore();
  const composer = useComposer((link) => show(link.id));
  // Finishes the link that was typed before signing in.
  useEffect(() => {
    const url = me && takeWaiting();
    if (url) void shorten(url).then((link) => show(link.id), (error: Error) => say({ text: error.message }));
  }, [me]);
  return (
    <aside className="flex min-h-0 flex-col gap-5 p-4 pt-5">
      <div className="flex items-center justify-between px-3">
        <To to="/" viewTransition className="rounded font-display text-xl font-semibold">
          AeroLink
        </To>
        {!me && (
          <div className="flex items-center gap-3 text-muted">
            Demo clicks
            <Switch on={demo} onToggle={() => setDemo(!demo)} label="Demo clicks" />
          </div>
        )}
      </div>
      <form noValidate onSubmit={(e) => void composer.submit(e)}>
        <div className="flex h-15 items-center gap-2 rounded-[20px] border border-edge bg-ground p-1.5 pl-5 transition-[border-color] duration-150 focus-within:border-accent">
          <ComposerFields composer={composer} problemId="problem" />
        </div>
        <p id="problem" role="alert" className="px-5 text-warn not-empty:pt-2">
          {composer.problem}
        </p>
      </form>
      <ul className="-mx-4 flex min-h-0 flex-1 gap-1 overflow-x-auto px-4 lg:mx-0 lg:flex-col lg:overflow-x-hidden lg:overflow-y-auto lg:px-0">
        <AnimatePresence initial={false}>
          {links?.map((link) => (
            <Item key={link.id} link={link} shown={link === shown} onShow={() => show(link.id)} />
          ))}
        </AnimatePresence>
        {!links && !failed && [0, 1, 2, 3, 4].map((n) => <li key={n} className="h-[68px] shrink-0 animate-pulse rounded-[20px] bg-side-raised max-lg:w-44" />)}
      </ul>
      {me ? (
        <div className="flex items-center justify-between gap-4 px-3">
          <span className="min-w-0">
            <span className="block truncate font-medium">{me.name}</span>
            <span className="block text-muted">
              {links?.length ?? 0} of {GUEST_LINKS} links, {GUEST_DAYS} days each
            </span>
          </span>
          <button onClick={() => void signOut()} className={`${pill} shrink-0 px-5 py-2`}>
            Sign out
          </button>
        </div>
      ) : (
        canSignIn && <Trial />
      )}
    </aside>
  );
}

/** Tells people who have not signed in what they are looking at. */
const Trial = () => (
  <section className="rounded-[24px] bg-side-raised p-5">
    <h2 className="font-display text-2xl font-medium">This is a trial</h2>
    <p className="mt-1.5 text-pretty">The links and visitors are made up, to show how it works. Sign in to make your own.</p>
    <button onClick={() => signIn()} className="press mt-4 w-full rounded-full bg-ink px-6 py-3.5 font-semibold text-ground hover:bg-white">
      Sign in with Google
    </button>
  </section>
);

function Item({ link, shown, onShow }: { link: Link; shown: boolean; onShow: () => void }) {
  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: -16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: 0.15 } }}
      className="shrink-0"
    >
      <button onClick={onShow} aria-current={shown} className="group relative flex w-full items-center gap-4 rounded-[20px] px-3 py-3 text-left -outline-offset-2">
        <span className="absolute inset-0 rounded-[20px] transition-colors duration-150 group-hover:bg-side-raised/50" />
        {shown && <motion.span layoutId="shown" className="absolute inset-0 rounded-[20px] bg-side-raised" />}
        <Spool link={link} className="relative z-10 size-11 shrink-0" />
        <span className="relative z-10 min-w-0 flex-1">
          <span className="block truncate font-display text-lg font-medium">/{link.slug}</span>
          <span className="block truncate text-muted max-lg:hidden">{plainUrl(link)}</span>
        </span>
        <span className="relative z-10 font-display text-lg font-medium">
          <Count value={link.clicks} />
        </span>
      </button>
    </motion.li>
  );
}

function Record({ link }: { link: Link }) {
  const [range, setRange] = useState<Range>('24h');
  const [showQr, setShowQr] = useState(false);
  const values = useMemo(() => series(link, range), [link, range]);
  const total = values.reduce((a, b) => a + b, 0);
  const round = `${pill} grid size-12 place-items-center`;

  return (
    <>
      <div className="px-6 pt-6 md:px-12 md:pt-9">
        <div className="flex items-center justify-between gap-x-8 gap-y-4 max-md:flex-wrap">
          <a href={shortUrl(link)} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-1.5 rounded text-lg text-muted transition-colors duration-150 hover:text-ink">
            <span className="truncate">{plainUrl(link)}</span>
            <ArrowUpRight size={18} strokeWidth={1.75} aria-hidden className="shrink-0" />
          </a>
          <div className="flex shrink-0 items-center gap-2 max-md:w-full">
            <Switch on={link.on} onToggle={() => toggle(link)} label={`/${link.slug} is live`} />
            <button onClick={() => remove(link)} aria-label={`Delete /${link.slug}`} className={`${round} ml-3`}>
              <Trash2 size={19} strokeWidth={1.75} aria-hidden />
            </button>
            <button onClick={() => setShowQr(true)} aria-label={`QR code for /${link.slug}`} className={round}>
              <QrIcon size={19} strokeWidth={1.75} aria-hidden />
            </button>
            <CopyButton text={shortUrl(link)} className="h-12 justify-center rounded-full max-md:flex-1 md:px-6" />
          </div>
        </div>

        <motion.div key={link.id} initial={{ opacity: 0, x: 36 }} animate={{ opacity: 1, x: 0 }} transition={{ type: 'spring', duration: 0.55, bounce: 0 }}>
          <NameField link={link} className="text-[clamp(4.5rem,13.5vw,12rem)]" />
        </motion.div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
          <p className="flex items-baseline gap-3 font-display text-2xl font-medium">
            <span>
              <Count value={total} /> {total === 1 ? 'click' : 'clicks'}
            </span>
            <LatestClick link={link} />
          </p>
          {link.expires && <p className="text-lg text-muted">Works until {new Date(link.expires).toLocaleDateString('en', { month: 'long', day: 'numeric' })}</p>}
          <RangePicker range={range} onPick={setRange} />
        </div>
      </div>
      <Chart link={link} range={range} values={values} />
      <Visitors key={link.id} link={link} range={range} clicks={total} />
      {showQr && <QrSheet link={link} onClose={() => setShowQr(false)} />}
    </>
  );
}

const FEW = 8;

/** Who opened the link: where from, the address, and how long they stayed. */
function Visitors({ link, range, clicks }: { link: Link; range: Range; clicks: number }) {
  const { openings, hour } = useStore();
  const [all, setAll] = useState(false);
  const [timing, setTiming] = useState(false);
  const here = useMemo(() => openings.filter((o) => o.link === link.id && o.at >= startOf(0, range)), [openings, link.id, range, hour]);
  const columns = 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_7rem]';
  return (
    <section className="px-6 pt-6 pb-12 md:px-12">
      <div className="flex items-center justify-between gap-4">
        <h2 className="font-display text-[28px] leading-10 font-medium tracking-[-0.02em]">Who opened it</h2>
        {link.sample ? (
          <span className="text-muted">Made-up visitors</span>
        ) : (
          <button onClick={() => setTiming(true)} className={`${pill} shrink-0 px-5 py-2`}>
            {link.timed ? 'Timing is on' : 'Time their stay'}
          </button>
        )}
      </div>
      {here.length > 0 && (
        <p aria-hidden className={`${columns} mt-4 pb-2 text-muted max-md:hidden`}>
          <span>From</span>
          <span>IP address</span>
          <span className="text-right">Stayed</span>
        </p>
      )}
      <ul className="max-md:mt-3">
        <AnimatePresence initial={false}>
          {(all ? here : here.slice(0, FEW)).map((one) => (
            <motion.li
              key={one.id}
              layout="position"
              initial={{ opacity: 0, y: -16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
              className={`${columns} min-h-14 border-t border-line py-2.5 text-lg`}
            >
              <span className="truncate font-medium">{one.town ?? 'Somewhere'}</span>
              <span className="text-muted tabular-nums break-all max-md:order-last max-md:text-base">{one.ip ?? 'Hidden'}</span>
              <span className="text-right font-medium max-md:row-span-2">
                <Stay stayed={one.stayed} since={link.sample ? one.heard : undefined} />
              </span>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      {!here.length && <p className="mt-3 text-lg text-muted">Nobody yet</p>}
      {here.length > FEW && (
        <button onClick={() => setAll(!all)} className={`${pill} mt-4 px-5 py-2`}>
          {all ? 'Show fewer' : `Show ${here.length < clicks ? 'the newest' : 'all'} ${here.length}`}
        </button>
      )}
      {timing && <TimeSheet link={link} onClose={() => setTiming(false)} />}
    </section>
  );
}

/** How long someone stayed. A made-up visitor who has just come counts up to it. */
function Stay({ stayed, since }: { stayed: number | null; since?: number }) {
  const [now, setNow] = useState(Date.now);
  const spent = stayed !== null && since ? Math.min(stayed, Math.max(0, now - since)) : stayed;
  const counting = spent !== stayed;
  useEffect(() => {
    if (!counting) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [counting]);
  if (spent !== null) return <Count value={length(spent)} />;
  return (
    <>
      <span className="sr-only">Not known</span>
      <span aria-hidden>–</span>
    </>
  );
}

function LatestClick({ link }: { link: Link }) {
  const latest = useStore().feed.find((c) => c.link === link.id);
  return (
    <span className="relative font-sans text-lg font-normal text-muted">
      <AnimatePresence mode="popLayout" initial={false}>
        {latest && (
          <motion.span
            key={latest.key}
            className="inline-block whitespace-nowrap"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8, transition: { duration: 0.15 } }}
          >
            {latest.from}, just now
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}

function RangePicker({ range, onPick }: { range: Range; onPick: (range: Range) => void }) {
  return (
    <div role="radiogroup" aria-label="Time range" className="flex rounded-full bg-panel p-1">
      {RANGES.map((r) => (
        <button key={r} role="radio" aria-checked={r === range} onClick={() => onPick(r)} className="relative rounded-full px-5 py-2 font-medium">
          {r === range && <motion.span layoutId="range" className="absolute inset-0 rounded-full bg-line" />}
          <span className={`relative z-10 transition-colors duration-150 ${r === range ? 'text-ink' : 'text-muted'}`}>{r}</span>
        </button>
      ))}
    </div>
  );
}

/** Edge to edge, and as tall as the visitors below leave it. It stays put between links, so one link's threads flow into the next. */
function Chart({ link, range, values }: { link: Link; range: Range; values: number[] }) {
  const strand = useRef<StrandHandle>(null);
  const [hover, setHover] = useState<number | null>(null);
  const last = values.length - 1;
  useClicks((c) => c.link === link.id && strand.current?.pluck(0.985));
  const total = values.reduce((a, b) => a + b, 0);

  return (
    <figure className="mt-6 flex min-h-[clamp(300px,38vh,480px)] flex-1 flex-col">
      <div
        role="img"
        aria-label={`${total} ${total === 1 ? 'click' : 'clicks'} on /${link.slug} over the last ${range}`}
        className="relative min-h-0 flex-1"
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          setHover(Math.round(((e.clientX - box.left) / box.width) * last));
        }}
        onPointerLeave={() => setHover(null)}
      >
        <Strand ref={strand} values={values} slack={!link.on} threads={38} colors={DYES[link.dye]} headroom={72} className="pointer-events-none absolute inset-x-0 -top-18 h-[calc(100%+72px)] w-full" />
        {hover !== null && (
          <div className="pointer-events-none absolute inset-y-0" style={{ left: `${(hover / last) * 100}%` }}>
            <span className="absolute inset-y-0 w-px bg-ink/50" />
            <span className="absolute top-2 rounded-xl bg-ink px-3.5 py-2 whitespace-nowrap text-ground" style={hover > last / 2 ? { right: 12 } : { left: 12 }}>
              <b className="font-semibold tabular-nums">{values[hover]}</b> {pointLabel(hover, range)}
            </span>
          </div>
        )}
        {link.clicks === 0 && link.on && (
          <a href={shortUrl(link)} target="_blank" rel="noreferrer" className={`${pill} absolute top-1/2 left-1/2 -translate-1/2 px-7 py-4 text-lg whitespace-nowrap`}>
            Open it once
          </a>
        )}
      </div>
      <figcaption className="flex justify-between px-6 py-4 text-muted md:px-12">
        <span>{pointLabel(0, range)}</span>
        <span>Now</span>
      </figcaption>
    </figure>
  );
}
