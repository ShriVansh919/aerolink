import { HOUR, type Link, type Person, type Visit } from '@shared/rules';

/**
 * Every number on the admin's pages is worked out here, from one list of clicks. Nothing is counted twice in two places,
 * so the pages can't disagree.
 */
export const DAY = 24 * HOUR;
/** Clicks less than this far apart belong to one sitting. */
const PAUSE = HOUR / 2;
export const UNKNOWN = 'Unknown';
export const DIRECT = 'Opened directly';

/** What the page can be narrowed to. Each is also the name of a part of a click. */
export const KEYS = ['place', 'goes', 'link', 'country', 'city', 'network', 'from', 'device', 'browser', 'system', 'language', 'hour'] as const;
export type Key = (typeof KEYS)[number];
export type Range = '24h' | '7d' | '30d' | '90d' | 'all';
export type Scope = Partial<Record<Key, string>> & { range: Range; robots: boolean };

/** A visit joined with its link. The parts that can be listed are never empty. */
export type Click = Omit<Visit, 'robot' | 'language'> &
  Record<Key, string> & {
    url: string;
    robot: boolean;
    /** Only probably a robot: nothing has shown that a person was there. */
    unsure: boolean;
    /** The admin can leave people out, such as themselves on another device. */
    counted: boolean;
    /** What the admin calls them. */
    name: string | null;
    /** Which of their sittings this belongs to, from 1. */
    sitting: number;
    /** The first click of a sitting, so the link that brought them. */
    door: boolean;
  };
export const NO_PLACE = 'No place';

const languages = new Intl.DisplayNames('en', { type: 'language', languageDisplay: 'standard' });
function languageName(code: string | null) {
  try {
    return (code && languages.of(code)) || UNKNOWN;
  } catch {
    return UNKNOWN;
  }
}

/** "Twitter, Inc." and "Twitter Inc." are one company, and shorter without it. */
const company = (name: string | null) => name?.replace(/(,? (private|pvt|limited|ltd|inc|llc|corporation|corp|co|gmbh|plc)\.?)+$/i, '') || UNKNOWN;

/** What each link opens, in a word: cv-site and gh-site both open "site". Links to the same address share the word. */
export function namesOf(links: Link[]) {
  const words = new Map(links.filter((l) => l.place && l.slug.includes('-')).map((l) => [l.url, l.slug.slice(l.slug.indexOf('-') + 1)]));
  return new Map(links.map((l) => [l.id, words.get(l.url) ?? l.slug]));
}

/** Joins visits with their links and numbers each person's sittings. Newest first. */
export function join(visits: Visit[], links: Link[], people: Map<string, Person>): Click[] {
  const byId = new Map(links.map((l) => [l.id, l]));
  const names = namesOf(links);
  const before = new Map<string, Click>();
  const clicks: Click[] = [];
  for (const visit of visits.toSorted((a, b) => a.at - b.at)) {
    const link = byId.get(visit.link);
    const person = people.get(visit.person);
    if (!link) continue;
    const last = before.get(visit.person);
    const at = new Date(visit.at);
    const door = !last || visit.at - last.at > PAUSE + (last.stayed ?? 0);
    const click: Click = {
      ...visit,
      robot: visit.robot > 0,
      unsure: visit.robot === 2,
      counted: person?.counted ?? true,
      link: link.slug,
      url: link.url,
      place: link.place || NO_PLACE,
      goes: names.get(link.id)!,
      country: visit.country ?? UNKNOWN,
      city: visit.city ?? UNKNOWN,
      network: company(visit.network),
      from: visit.came_from ?? DIRECT,
      language: languageName(visit.language),
      hour: `${(at.getDay() + 6) % 7}-${at.getHours()}`,
      name: person?.name ?? null,
      sitting: (last?.sitting ?? 0) + Number(door),
      door,
    };
    before.set(visit.person, click);
    clicks.push(click);
  }
  return clicks.reverse();
}

/** The clicks the page is narrowed to. A list leaves out its own part, so the rest of it stays there to pick from. */
export function narrowed(clicks: Click[], scope: Scope, except: Key[] = []) {
  const asked = KEYS.filter((key) => scope[key] !== undefined && !except.includes(key));
  return clicks.filter((c) => c.counted && c.robot === scope.robots && asked.every((key) => c[key] === scope[key]));
}

export type Span = { from: number; to: number; size: number; points: number };

/** The stretch of time on show, cut into even steps that start on the hour or at midnight. */
export function spanOf(range: Range, now: number, oldest = now): Span {
  const end = new Date(now);
  if (range === '24h') end.setHours(end.getHours() + 1, 0, 0, 0);
  else end.setHours(24, 0, 0, 0);
  const to = end.getTime();
  const days = range === 'all' ? Math.max(7, Math.ceil((to - oldest) / DAY)) : parseInt(range);
  const size = range === '24h' ? HOUR : Math.ceil(days / 90) * DAY;
  const points = range === '24h' ? 24 : Math.ceil((days * DAY) / size);
  return { from: to - points * size, to, size, points };
}
export const during = (clicks: Click[], from: number, to: number) => clicks.filter((c) => c.at >= from && c.at < to);
/** The same length of time just before. */
export const earlier = ({ from, to }: Span): [number, number] => [from - (to - from), from];

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const middle = (values: number[]) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? null;
const people = (clicks: Click[]) => new Set(clicks.map((c) => c.person)).size;

export type Metric = 'clicks' | 'people' | 'spent' | 'acted' | 'back';
export function totals(clicks: Click[]) {
  const stays = clicks.flatMap((c) => c.stayed ?? []);
  return {
    clicks: clicks.length,
    people: people(clicks),
    /** Time in view on the admin's own sites, the usual length, and how many clicks that is known for. */
    spent: sum(stays),
    usual: middle(stays),
    measured: stays.length,
    /** Clicks where they went on to do something. */
    acted: clicks.filter((c) => c.acts).length,
    /** People who had been here before. */
    back: people(clicks.filter((c) => c.sitting > 1)),
  } satisfies Record<Metric, number> & { usual: number | null; measured: number };
}
export type Totals = ReturnType<typeof totals>;

export function series(clicks: Click[], span: Span, metric: Metric) {
  const steps = Array.from({ length: span.points }, (): Click[] => []);
  for (const click of clicks) steps[Math.floor((click.at - span.from) / span.size)]?.push(click);
  return steps.map((step) => totals(step)[metric]);
}

const group = <K>(clicks: Click[], by: (click: Click) => K) => [...Map.groupBy(clicks, by)];

/** The same clicks counted by one part of them, most first. */
export const rank = (clicks: Click[], key: Key) =>
  group(clicks, (c) => c[key])
    .map(([name, theirs]) => ({ name, ...totals(theirs) }))
    .sort((a, b) => b.clicks - a.clicks || a.name.localeCompare(b.name));

/** What was opened, by where the link was. An empty cell means there is no such link; 0 means nobody used it. The busiest come first. */
export function matrix(clicks: Click[], links: Link[]) {
  const names = namesOf(links);
  const used = rank(clicks, 'place').map((r) => r.name);
  // Links without a place only take up room once somebody opens them.
  const places = [...new Set([...used, ...links.toReversed().flatMap((l) => l.place || [])])];
  const rows = new Map<string, { name: string; url: string; total: number; cells: (number | null)[] }>();
  for (const link of links.toReversed()) {
    const at = places.indexOf(link.place || NO_PLACE);
    if (at < 0) continue;
    const name = names.get(link.id)!;
    if (!rows.has(name)) rows.set(name, { name, url: link.url, total: 0, cells: places.map(() => null) });
    rows.get(name)!.cells[at] ??= 0;
  }
  for (const click of clicks) {
    const row = rows.get(click.goes)!;
    row.total++;
    row.cells[places.indexOf(click.place)]!++;
  }
  const spread = (cells: (number | null)[]) => cells.filter((n) => n !== null).length;
  return { places, rows: [...rows.values()].sort((a, b) => b.total - a.total || spread(b.cells) - spread(a.cells)) };
}

/** Clicks for each hour of each weekday, from Monday, in the reader's own time. */
export function week(clicks: Click[]) {
  const days = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const click of clicks) {
    const [day, hour] = click.hour.split('-').map(Number);
    days[day][hour]++;
  }
  return days;
}

export const townOf = ({ city, country }: Pick<Click, 'city' | 'country'>) => [...new Set([city, country])].filter((part) => part !== UNKNOWN).join(', ') || 'Somewhere';

export type Spot = { town: string; city: string; country: string; lat: number; lon: number; clicks: number; people: number };
/** The towns that can go on the map, busiest last so they are drawn on top. */
export const spots = (clicks: Click[]): Spot[] =>
  group(clicks.filter((c) => c.lat !== null && c.lon !== null), townOf)
    .map(([town, theirs]) => ({ town, city: theirs[0].city, country: theirs[0].country, lat: theirs[0].lat!, lon: theirs[0].lon!, clicks: theirs.length, people: people(theirs) }))
    .sort((a, b) => a.clicks - b.clicks);

/** One person and what they did, newest click first. */
export type Somebody = { person: string; name: string | null; town: string; clicks: Click[]; last: Click; first: Click; spent: number; acts: number; sittings: number };
export const everybody = (clicks: Click[]): Somebody[] =>
  group(clicks, (c) => c.person).map(([person, theirs]) => ({
    person,
    name: theirs[0].name,
    town: townOf(theirs[0]),
    clicks: theirs,
    last: theirs[0],
    first: theirs.at(-1)!,
    spent: sum(theirs.map((c) => c.stayed ?? 0)),
    acts: sum(theirs.map((c) => c.acts ?? 0)),
    sittings: new Set(theirs.map((c) => c.sitting)).size,
  }));

export const isHere = (click: Click, now: number) => !click.robot && (click.until ?? 0) > now;
