import { useMemo } from 'react';
import { Numbers } from './chart';
import { Opened, Stays, Week } from './grids';
import { Breakdown, Latest, SiteStays } from './lists';
import { pill, Title } from './parts';
import { useDesk } from './scope';
import { showSample, useSeen } from './seen';
import { during, earlier, narrowed } from './tally';
import { headline } from './words';
import { World } from './world';

/** The whole story in one page: how many, from which link, where, for how long and when. */
export default function Overview() {
  const { clicks, recent, scope, span } = useDesk();
  const { sample } = useSeen();
  const here = useMemo(() => narrowed(recent, scope), [recent, scope]);
  const before = useMemo(() => (scope.range === 'all' ? null : narrowed(during(clicks, ...earlier(span)), scope)), [clicks, span, scope]);
  const robots = useMemo(() => narrowed(recent, { ...scope, robots: true }).length, [recent, scope]);
  const [answer, more] = headline(here, scope, robots);
  const nobodyEver = !sample && !clicks.some((c) => !c.robot);
  return (
    <div className="pt-4 pb-20 lg:pt-6">
      <div className="flex flex-wrap items-end justify-between gap-6 px-6 md:px-12">
        <h1 className="max-w-[22em] font-display text-[clamp(1.9rem,3.2vw,2.75rem)] leading-[1.12] font-medium tracking-[-0.03em] text-balance">
          {answer} <span className="text-muted">{more}</span>
        </h1>
        {nobodyEver && (
          <button onClick={() => showSample(true)} className={`${pill} px-6 py-3`}>
            See it with sample visits
          </button>
        )}
      </div>
      <div className="mt-7">
        <Numbers clicks={here} before={before} span={span} />
      </div>
      <section className="mt-14 px-6 md:px-12">
        <Title>Who came last</Title>
        <Latest />
      </section>
      <Band title="What they open" picture={<Opened />} list={<Breakdown keys={['place', 'from']} />} />
      <Band title="Where they are" picture={<World />} list={<Breakdown keys={['country', 'city', 'network']} />} />
      <Band title="How long they stay" picture={<Stays />} list={<SiteStays />} />
      <Band title="When they come" picture={<Week />} list={<Breakdown keys={['device', 'browser', 'system', 'language']} />} />
    </div>
  );
}

function Band({ title, picture, list }: { title: string; picture: React.ReactNode; list: React.ReactNode }) {
  return (
    <section className="mt-16 grid items-start gap-x-12 gap-y-10 px-6 md:px-12 min-[1340px]:grid-cols-[minmax(0,1fr)_minmax(300px,26%)]">
      <div className="min-w-0">
        <Title>{title}</Title>
        <div className="mt-5">{picture}</div>
      </div>
      {list}
    </section>
  );
}
