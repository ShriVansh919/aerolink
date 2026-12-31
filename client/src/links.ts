import { useEffect, useEffectEvent, useState, useSyncExternalStore } from 'react';
import { HOUR, HOURS_KEPT, type Link, type LinkList, type LiveClick, type Me, type News, type Opening, type Visit } from '@shared/rules';

export type { Link };
export type Click = { key: number; link: string; from: string };
/** A visit, and when it was heard about if that was just now. */
export type Opened = Opening & { heard?: number };
type Notice = { text: string; undo?: () => void };

type State = {
  /** Null until the server has answered. */
  links: Link[] | null;
  /** Visits to these links, newest first. */
  openings: Opened[];
  /** Who is signed in, if anyone. */
  me: Me | null;
  canSignIn: boolean;
  failed: boolean;
  hour: number;
  /** The newest clicks, latest first. */
  feed: Click[];
  demo: boolean;
  notice: Notice | null;
};

let state: State = { links: null, openings: [], me: null, canSignIn: false, failed: false, hour: 0, feed: [], demo: localStorage.getItem('demo') !== 'off', notice: null };
const listeners = new Set<() => void>();

function set(change: Partial<State>) {
  state = { ...state, ...change };
  for (const tell of listeners) tell();
}

function subscribe(tell: () => void) {
  listeners.add(tell);
  return () => void listeners.delete(tell);
}

export const useStore = () => useSyncExternalStore(subscribe, () => state);

/** Talks to the server. Anything it turns down is thrown as a sentence to show. */
export async function call<T>(method: string, path: string, body?: object): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body && { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error('Can’t reach AeroLink. Try again');
  }
  const answer = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new Error(answer?.problem ?? 'Something went wrong. Try again');
  return answer as T;
}

export async function load() {
  try {
    const { hour, links, openings, me, canSignIn } = await call<LinkList>('GET', '/links');
    set({ hour, links, openings, me, canSignIn, failed: false });
    localStorage.setItem('admin', String(!!me?.admin));
    listen();
  } catch {
    set({ failed: true });
  }
}

/** The admin's pages listen here: for visits as they happen, and for when to ask for all of them again. */
type Ear = { visit: (visit: Visit) => void; again: () => void };
const ears = new Set<Ear>();
export function hear(ear: Ear) {
  ears.add(ear);
  return () => void ears.delete(ear);
}

let live: WebSocket | null = null;

/** Hears about clicks as they happen. A lost connection is opened again, and the list reloaded to catch up on what was missed. */
function listen(again = false) {
  if (live) return;
  const socket = (live = new WebSocket('/api/live'));
  // Quiet connections get closed on the way, so say something now and then.
  const ping = setInterval(() => socket.readyState === WebSocket.OPEN && socket.send('ping'), 30_000);
  socket.onopen = () => {
    if (!again) return;
    void load();
    for (const ear of ears) ear.again();
  };
  socket.onmessage = ({ data }) => {
    if (data === 'pong') return;
    const news = JSON.parse(data) as News;
    if ('visit' in news) for (const ear of ears) ear.visit(news.visit);
    else if ('opening' in news) opened(news.opening);
    else arrive(news);
  };
  socket.onclose = () => {
    clearInterval(ping);
    live = null;
    setTimeout(() => listen(true), 2000);
  };
}

/** Moves the hourly counts along when the clock has passed into a new hour. */
function shift(hours: number[], passed: number) {
  return passed > 0 ? [...hours, ...Array<number>(Math.min(passed, HOURS_KEPT)).fill(0)].slice(-HOURS_KEPT) : hours;
}

function arrive({ link: id, hour, from }: LiveClick) {
  const passed = hour - state.hour;
  const links = state.links?.map((link) => {
    const hours = shift(link.hours, passed);
    return link.id === id ? { ...link, clicks: link.clicks + 1, hours: hours.with(-1, hours[HOURS_KEPT - 1] + 1) } : passed > 0 ? { ...link, hours } : link;
  });
  const click = { key: (state.feed[0]?.key ?? 0) + 1, link: id, from };
  set({ links, hour: Math.max(hour, state.hour), feed: [click, ...state.feed].slice(0, 20) });
}

/** Adds a visit to the list, or brings the one that is there up to date. */
function opened(opening: Opening) {
  const known = state.openings.some((o) => o.id === opening.id);
  set({ openings: known ? state.openings.map((o) => (o.id === opening.id ? { ...o, ...opening } : o)) : [{ ...opening, heard: Date.now() }, ...state.openings].slice(0, 1000) });
}

/** Runs for each click as it arrives. */
export function useClicks(onClick: (click: Click) => void) {
  const handle = useEffectEvent(onClick);
  useEffect(() => {
    let seen = state.feed[0]?.key ?? 0;
    return subscribe(() => {
      const fresh = state.feed.filter((c) => c.key > seen).reverse();
      seen = state.feed[0]?.key ?? 0;
      for (const click of fresh) handle(click);
    });
  }, []);
}

const swap = (id: string, change: Partial<Link>) => set({ links: state.links?.map((l) => (l.id === id ? { ...l, ...change } : l)) });

/** Making a link needs an account. The address waits here while Google asks who it is. */
const WAITING = 'waiting-url';
export function signIn(url?: string) {
  if (url) sessionStorage.setItem(WAITING, url);
  location.href = '/api/auth/google';
}
export function takeWaiting() {
  const url = sessionStorage.getItem(WAITING);
  sessionStorage.removeItem(WAITING);
  return url;
}
export async function signOut() {
  await call('POST', '/auth/out').catch(() => {});
  location.href = '/';
}

const TROUBLE: Record<string, string> = {
  off: 'Google sign-in isn’t set up yet',
  failed: 'Google sign-in didn’t work. Try again',
  blocked: 'This account can’t use AeroLink',
};
/** Says what went wrong when Google sends someone back without an account. */
export function sayTrouble() {
  const trouble = TROUBLE[new URLSearchParams(location.search).get('signin') ?? ''];
  if (!trouble) return;
  history.replaceState(null, '', location.pathname);
  say({ text: trouble });
}

export async function shorten(url: string) {
  const link = await call<Link>('POST', '/links', { url });
  set({ links: [link, ...(state.links ?? [])] });
  return link;
}

/** Returns why the name can't be used, or null once it has been changed. */
export async function rename(link: Link, slug: string): Promise<string | null> {
  if (slug === link.slug) return null;
  if (!slug) return 'Type a name';
  try {
    await call('PATCH', `/links/${link.id}`, { slug });
    swap(link.id, { slug });
    return null;
  } catch (error) {
    return (error as Error).message;
  }
}

/** Shows the change at once, and takes it back if the server says no. */
async function change(link: Link, body: object, show: () => void, hide: () => void) {
  show();
  try {
    await call('PATCH', `/links/${link.id}`, body);
  } catch (error) {
    hide();
    say({ text: (error as Error).message });
  }
}

export function toggle(link: Link) {
  const on = !link.on;
  void change(link, { on }, () => swap(link.id, { on }), () => swap(link.id, { on: !on }));
}

export function time(link: Link) {
  const timed = !link.timed;
  void change(link, { timed }, () => swap(link.id, { timed }), () => swap(link.id, { timed: !timed }));
}

export function putPlace(link: Link, place: string) {
  const before = link.place;
  if (place !== (before ?? '')) void change(link, { place }, () => swap(link.id, { place }), () => swap(link.id, { place: before }));
}

export function remove(link: Link) {
  const at = state.links?.indexOf(link) ?? 0;
  const take = () => set({ links: state.links?.filter((l) => l.id !== link.id) });
  const putBack = () => set({ links: state.links?.toSpliced(at, 0, link) });
  void change(link, { deleted: true }, take, putBack);
  say({ text: `Deleted /${link.slug}`, undo: () => void change(link, { deleted: false }, putBack, take) });
}

let timer = 0;
export function say(notice: Notice | null) {
  set({ notice });
  clearTimeout(timer);
  if (notice) timer = window.setTimeout(() => set({ notice: null }), 6000);
}

export function setDemo(demo: boolean) {
  localStorage.setItem('demo', demo ? 'on' : 'off');
  set({ demo });
}

/** Sends made-up visitors to the sample links while the demo switch is on and the tab is in view. */
export function useDemoTraffic() {
  const { demo } = useStore();
  useEffect(() => {
    if (!demo) return;
    let next = 0;
    const visit = () => {
      const samples = state.links?.filter((l) => l.sample && l.on) ?? [];
      if (samples.length && !document.hidden) {
        const pick = samples[Math.floor(samples.length * Math.random() ** 1.6)];
        void call('POST', `/links/${pick.id}/demo`).catch(() => {});
      }
      next = window.setTimeout(visit, 1200 + Math.random() * 2400);
    };
    next = window.setTimeout(visit, 1200);
    return () => clearTimeout(next);
  }, [demo]);
}

/** The link a page is showing: the chosen one, or the newest. */
export function useShownLink() {
  const { links } = useStore();
  const [id, show] = useState<string | null>(null);
  return { link: links?.find((l) => l.id === id) ?? links?.[0], show };
}

export const shortUrl = (link: Link) => `${location.origin}/${link.slug}`;
export const plainUrl = (link: Link) => link.url.replace(/^https?:\/\/(www\.)?/, '');

export type Range = '24h' | '7d' | '30d';
export const RANGES: Range[] = ['24h', '7d', '30d'];
const SHAPE: Record<Range, [points: number, hoursEach: number]> = { '24h': [24, 1], '7d': [28, 6], '30d': [30, 24] };

/** Clicks per point of the chart, oldest first. */
export function series(link: Link, range: Range): number[] {
  const [points, size] = SHAPE[range];
  const recent = link.hours.slice(-points * size);
  return Array.from({ length: points }, (_, i) => recent.slice(i * size, (i + 1) * size).reduce((a, b) => a + b, 0));
}

/** When a point of the chart started. */
export function startOf(index: number, range: Range) {
  const [points, size] = SHAPE[range];
  return (state.hour - (points - index) * size + 1) * HOUR;
}

export function pointLabel(index: number, range: Range): string {
  const at = new Date(startOf(index, range));
  if (range === '30d') return at.toLocaleDateString('en', { month: 'short', day: 'numeric' });
  const time = at.toLocaleTimeString('en', { hour: 'numeric' });
  return range === '24h' ? time : `${at.toLocaleDateString('en', { weekday: 'short' })} ${time}`;
}
