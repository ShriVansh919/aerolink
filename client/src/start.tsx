import { ArrowUpRight, Download, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useRef, useState } from 'react';
import { Link as To } from 'react-router';
import { load, series, shortUrl, toggle, useClicks, useDemoTraffic, useShownLink, useStore, type Link } from './links';
import { ComposerFields } from './ui/composer';
import { CopyButton } from './ui/copy-button';
import { Count } from './ui/count';
import { NameField } from './ui/name-field';
import { QrCode, saveSvg } from './ui/qr';
import { Silk, type SilkHandle } from './ui/silk';
import { Strand, type StrandHandle } from './ui/strand';
import { Switch } from './ui/switch';
import { useComposer } from './use-composer';

export default function Start() {
  const { link, show } = useShownLink();
  const { failed } = useStore();
  useDemoTraffic();
  return (
    <div className="overflow-x-clip">
      <title>AeroLink</title>
      <Hero link={link} onMade={show} />
      <main>
        {link && (
          <>
            <NameIt key={link.id} link={link} />
            <WatchIt link={link} />
            <PrintIt link={link} />
            <SwitchIt link={link} />
          </>
        )}
        {failed && !link && (
          <p className="flex flex-wrap items-center justify-center gap-5 px-6 py-32 text-xl">
            Can’t reach AeroLink
            <button onClick={() => void load()} className="press rounded-full bg-raised px-6 py-3 font-semibold hover:bg-line">
              Try again
            </button>
          </p>
        )}
      </main>
      <footer className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-6 px-6 py-10 md:px-12">
        <span className="font-display text-xl font-semibold">AeroLink</span>
        <span className="flex flex-wrap gap-x-6 gap-y-2 text-muted">
          Sample links get demo clicks
          <To to="/privacy" className="rounded underline underline-offset-4 hover:text-ink">
            Privacy
          </To>
        </span>
      </footer>
    </div>
  );
}

const FLAT = [1, 1];

/** Goes through the short link just as a visitor would, without leaving the page. */
const visit = (link: Link) => fetch(`/${link.slug}`, { redirect: 'manual', cache: 'no-store' });

function Hero({ link, onMade }: { link?: Link; onMade: (id: string) => void }) {
  const { me, canSignIn } = useStore();
  const field = useRef<HTMLDivElement>(null);
  const silk = useRef<SilkHandle>(null);
  const [made, setMade] = useState(false);

  const composer = useComposer((fresh) => {
    silk.current?.pull();
    setMade(true);
    onMade(fresh.id);
  });
  useClicks((c) => (!made || c.link === link?.id) && silk.current?.pulse());

  return (
    <header className="relative flex min-h-[100dvh] flex-col">
      <Silk ref={silk} from={field} className="absolute inset-0 h-full w-full touch-pan-y" />
      <nav className="pointer-events-none relative mx-auto flex w-full max-w-[1400px] items-center justify-between px-6 py-6 md:px-12 *:pointer-events-auto">
        <span className="font-display text-xl font-semibold">AeroLink</span>
        <To to="/dashboard" viewTransition className="press rounded-full bg-ink px-5 py-2.5 font-medium text-ground hover:bg-white">
          Dashboard
        </To>
      </nav>
      <div className="pointer-events-none relative mx-auto flex w-full max-w-[1400px] flex-1 flex-col justify-start px-6 pt-[9vh] md:justify-center md:px-12 md:pt-0 md:pb-[9vh]">
        <h1 className="font-display text-[clamp(3.25rem,8vw,8rem)] leading-[0.92] font-medium tracking-[-0.035em]">
          Long links,
          <br />
          pulled short.
        </h1>
        <div ref={field} className="pointer-events-auto relative mt-10 w-full max-w-[560px] md:mt-14">
          <div className="relative h-[72px] overflow-hidden rounded-[22px] border border-edge bg-panel shadow-[0_24px_60px_-20px_#0a0204] transition-[border-color] duration-150 focus-within:border-accent">
            <AnimatePresence initial={false}>
              {made && link ? (
                <Made key="made" link={link} onReset={() => setMade(false)} />
              ) : (
                <motion.form
                  key="form"
                  noValidate
                  onSubmit={(e) => void composer.submit(e)}
                  className="absolute inset-0 flex items-center gap-2 p-2.5 pl-6"
                  initial={{ opacity: 0, x: -24 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 140, filter: 'blur(6px)', transition: { duration: 0.28, ease: [0.5, 0, 0.9, 0.4] } }}
                >
                  <ComposerFields composer={composer} problemId="hero-problem" big />
                </motion.form>
              )}
            </AnimatePresence>
          </div>
          <p id="hero-problem" role="alert" className="absolute top-full mt-3 pl-6 text-warn">
            {composer.problem}
          </p>
          {!me && canSignIn && !composer.problem && <p className="absolute top-full mt-3 pl-6 text-muted">Sign in with Google to make links. Until then, this is a trial.</p>}
        </div>
      </div>
    </header>
  );
}

function Made({ link, onReset }: { link: Link; onReset: () => void }) {
  const { clicks } = link;
  return (
    <motion.div
      className="absolute inset-0 flex items-center gap-1 p-2.5 pl-6"
      initial={{ opacity: 0, x: 90, filter: 'blur(6px)' }}
      animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
      exit={{ opacity: 0, transition: { duration: 0.15 } }}
      transition={{ type: 'spring', duration: 0.7, bounce: 0, delay: 0.3 }}
    >
      <a href={shortUrl(link)} target="_blank" rel="noreferrer" className="group flex min-w-0 flex-1 items-center gap-1.5 rounded text-2xl font-medium">
        <span className="truncate">/{link.slug}</span>
        <ArrowUpRight size={22} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted transition-colors duration-150 group-hover:text-ink max-sm:hidden" />
      </a>
      <span className="mr-3 text-muted max-sm:hidden">
        <Count value={clicks} /> {clicks === 1 ? 'click' : 'clicks'}
      </span>
      <CopyButton text={shortUrl(link)} className="h-full rounded-[13px] px-5 text-lg" />
      <button onClick={onReset} aria-label="Shorten another link" className="press grid h-full w-11 place-items-center rounded-[13px] text-muted hover:bg-raised hover:text-ink">
        <X size={20} strokeWidth={1.75} aria-hidden />
      </button>
    </motion.div>
  );
}

function NameIt({ link }: { link: Link }) {
  const strand = useRef<StrandHandle>(null);
  return (
    <section className="pt-28 md:pt-40">
      <div className="mx-auto max-w-[1400px] px-6 md:px-12">
        <h2 className="mb-6 font-display text-3xl font-medium tracking-[-0.02em] md:mb-10 md:text-5xl">Name it anything</h2>
        <NameField link={link} onType={(length) => strand.current?.pluck(Math.min(0.06 + length * 0.075, 0.96))} className="text-[clamp(4rem,19vw,17rem)]" />
      </div>
      <Strand ref={strand} values={FLAT} threads={9} className="mt-2 block h-14 w-full md:h-20" />
    </section>
  );
}

function WatchIt({ link }: { link: Link }) {
  const strand = useRef<StrandHandle>(null);
  const values = useMemo(() => series(link, '24h'), [link]);
  useClicks((c) => c.link === link.id && strand.current?.pluck(0.985));
  return (
    <section className="relative pt-28 md:pt-44">
      <div className="relative z-10 mx-auto flex max-w-[1400px] flex-wrap items-end justify-between gap-x-10 gap-y-8 px-6 md:px-12">
        <h2 className="max-w-[10ch] font-display text-5xl leading-[0.98] font-medium tracking-[-0.03em] md:text-7xl">Feel every click</h2>
        <div className="flex items-center gap-6">
          <span className="font-display text-3xl font-medium md:text-4xl">
            <Count value={link.clicks} />
          </span>
          <button
            onClick={() => void visit(link)}
            disabled={!link.on}
            className="press rounded-full bg-accent px-8 py-4 text-lg font-semibold text-on-accent hover:bg-accent-hover disabled:opacity-40"
          >
            Click /{link.slug}
          </button>
        </div>
      </div>
      <Strand ref={strand} values={values} slack={!link.on} threads={34} className="mt-10 block h-[300px] w-full md:mt-2 md:h-[420px]" />
    </section>
  );
}

const PAPERS = [
  { name: 'Apricot', paper: '#ffb477', ink: '#3a0a18' },
  { name: 'Champagne', paper: '#f6e3c5', ink: '#5a0f28' },
  { name: 'Rose', paper: '#ffa3a0', ink: '#43081c' },
  { name: 'Olive', paper: '#d3d48a', ink: '#24290a' },
];

function PrintIt({ link }: { link: Link }) {
  const [paper, setPaper] = useState(PAPERS[0]);
  const code = useRef<SVGSVGElement>(null);
  return (
    <section
      className="transition-[background-color,color] duration-500 ease-out"
      style={{ backgroundColor: paper.paper, color: paper.ink }}
    >
      <div className="mx-auto grid max-w-[1400px] items-center gap-12 px-6 py-20 md:grid-cols-[1fr_minmax(0,560px)] md:px-12 md:py-32">
        <div className="flex flex-col items-start gap-10 max-md:order-2">
          <h2 className="font-display text-5xl leading-[0.98] font-medium tracking-[-0.03em] md:text-8xl">Print it</h2>
          <div role="radiogroup" aria-label="Colour" className="flex gap-3">
            {PAPERS.map((p) => (
              <button
                key={p.name}
                role="radio"
                aria-checked={p === paper}
                aria-label={p.name}
                onClick={() => setPaper(p)}
                className="press relative size-12 rounded-full border-2 outline-current"
                style={{ backgroundColor: p.paper, borderColor: 'color-mix(in srgb, currentColor 35%, transparent)' }}
              >
                {p === paper && <motion.span layoutId="paper" className="absolute inset-2 rounded-full" style={{ backgroundColor: p.ink }} />}
              </button>
            ))}
          </div>
          <button
            onClick={() => code.current && saveSvg(code.current, link.slug)}
            className="press flex items-center gap-2.5 rounded-full px-7 py-4 text-lg font-semibold outline-current"
            style={{ backgroundColor: paper.ink, color: paper.paper }}
          >
            <Download size={20} strokeWidth={2} aria-hidden />
            Download
          </button>
        </div>
        <QrCode ref={code} link={link} paper={paper.paper} ink={paper.ink} className="w-full" />
      </div>
    </section>
  );
}

function SwitchIt({ link }: { link: Link }) {
  const strand = useRef<StrandHandle>(null);
  useClicks((c) => c.link === link.id && strand.current?.pluck(0.5, 1.2));
  return (
    <section className="pt-28 md:pt-40">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-8 px-6 md:px-12">
        <h2 className="font-display text-5xl leading-[0.98] font-medium tracking-[-0.03em] md:text-7xl">{link.on ? 'Turn it off' : 'Turn it back on'}</h2>
        <Switch big on={link.on} onToggle={() => toggle(link)} label={`/${link.slug} is live`} />
      </div>
      <Strand ref={strand} values={FLAT} lens slack={!link.on} threads={40} className="mt-10 block h-[320px] w-full md:-mt-4 md:h-[420px]" />
    </section>
  );
}
