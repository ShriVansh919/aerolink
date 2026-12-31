import { createContext, use, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import type { Link } from '@/links';
import { KEYS, type Click, type Key, type Range, type Scope, type Span } from './tally';

export const RANGES: Range[] = ['24h', '7d', '30d', '90d', 'all'];

/** What the pages are narrowed to lives in the address, so it survives a reload and moving between pages. */
export function useScope() {
  const [params, setParams] = useSearchParams();
  const scope = useMemo<Scope>(() => {
    const range = params.get('range') as Range;
    const picked = KEYS.filter((key) => params.has(key)).map((key) => [key, params.get(key)]);
    return { range: RANGES.includes(range) ? range : '30d', robots: params.has('robots'), ...Object.fromEntries(picked) };
  }, [params]);

  function change(next: Partial<Scope>) {
    const { range, robots, ...picked } = { ...scope, ...next };
    const to = new URLSearchParams();
    if (range !== '30d') to.set('range', range);
    if (robots) to.set('robots', '1');
    for (const key of KEYS) if (picked[key] !== undefined) to.set(key, picked[key]);
    setParams(to, { replace: true, preventScrollReset: true });
  }
  return { scope, change };
}

/** What every page of the admin's works from. */
type Desk = {
  links: Link[];
  /** Every click there is, newest first. */
  clicks: Click[];
  /** Those in the time on show. */
  recent: Click[];
  span: Span;
  now: number;
  scope: Scope;
  change: (next: Partial<Scope>) => void;
};
export const DeskContext = createContext<Desk | null>(null);
export function useDesk() {
  const desk = use(DeskContext)!;
  /** Narrows the pages to one thing, or lets go of it when it was picked already. */
  const pick = (key: Key, value: string) => desk.change({ [key]: desk.scope[key] === value ? undefined : value });
  return { ...desk, pick };
}
