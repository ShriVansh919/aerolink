import { expect, test } from 'vitest';
import { HOUR, type Link, type Person, type Visit } from '@shared/rules';
import { DAY, during, earlier, everybody, isHere, join, matrix, narrowed, rank, series, spanOf, spots, totals, week, type Scope } from './tally';
import { ago, bytes, headline, length, weekHour } from './words';

const NOW = new Date(2027, 0, 14, 15, 20).getTime();
const link = (id: string, slug: string, url: string, place: string | null) => ({ id, slug, url, place, on: true, dye: 0, sample: false, timed: false, clicks: 0, hours: [], expires: null }) satisfies Link;
// The server sends the newest first.
const LINKS = [link('d', 'zpxd8', 'https://me.example/resume', null), link('c', 'in-site', 'https://me.example/', 'LinkedIn'), link('b', 'cv-resume', 'https://me.example/resume', 'Resume'), link('a', 'cv-site', 'https://me.example/', 'Resume')];
let made = 0;
const visit = (link: string, person: string, at: number, more: Partial<Visit> = {}): Visit => ({
  id: String(++made), link, person, at, robot: 0, ip: '1.1.1.1', country: 'India', region: null, city: 'Pune', network: 'Jio', lat: 18.5, lon: 73.9, zone: null, language: 'en-IN', device: 'Phone', browser: 'Chrome', system: 'Android', came_from: null, stayed: null, acts: null, depth: null, pages: null, screen: null, until: null, ...more,
});
const scope: Scope = { range: '7d', robots: false };
const nobody = new Map<string, Person>();

const VISITS = [
  visit('a', 'asha', NOW - 3 * DAY, { stayed: 60_000, acts: 4 }),
  visit('b', 'asha', NOW - 3 * DAY + 5 * 60_000),
  visit('c', 'asha', NOW - HOUR, { stayed: 20_000, acts: 0, until: NOW + 9000 }),
  visit('a', 'ben', NOW - 2 * HOUR, { city: 'Oslo', country: 'Norway', lat: 59.9, lon: 10.8, stayed: 40_000, acts: 1 }),
  visit('d', 'cleo', NOW - 9 * DAY, { city: null, country: null, lat: null, lon: null, language: null }),
  visit('a', 'bot', NOW - HOUR, { robot: 1 }),
  visit('a', 'maybe', NOW - HOUR, { robot: 2 }),
  visit('gone', 'asha', NOW),
];
const all = join(VISITS, LINKS, nobody);

test('joins visits with their links, newest first, and numbers sittings', () => {
  expect(all).toHaveLength(7);
  expect(all[0].at).toBe(NOW - HOUR);
  expect(all.filter((c) => c.person === 'asha').map((c) => [c.goes, c.place, c.sitting, c.door])).toEqual([['site', 'LinkedIn', 2, true], ['resume', 'Resume', 1, false], ['site', 'Resume', 1, true]]);
  // An old link with a random name is known by what it opens.
  expect(all.find((c) => c.person === 'cleo')).toMatchObject({ link: 'zpxd8', goes: 'resume', place: 'No place', country: 'Unknown', language: 'Unknown', from: 'Opened directly' });
  expect(all[0].language).toBe('English (India)');
});

test('knows a company by one name', () => {
  const named = (network: string | null) => join([visit('a', 'x', NOW, { network })], LINKS, nobody)[0].network;
  expect(['Twitter, Inc.', 'Twitter Inc.', 'Reliance Jio Infocomm Limited', 'Atria Convergence Technologies Pvt. Ltd.', 'Costco', null].map(named)).toEqual(['Twitter', 'Twitter', 'Reliance Jio Infocomm', 'Atria Convergence Technologies', 'Costco', 'Unknown']);
});

test('leaves out people who don’t count, and uses the names they were given', () => {
  const clicks = join(VISITS, LINKS, new Map([['ben', { person: 'ben', name: null, counted: false }], ['asha', { person: 'asha', name: 'Asha', counted: true }]]));
  expect(narrowed(clicks, scope).some((c) => c.person === 'ben')).toBe(false);
  expect(everybody(clicks).find((p) => p.person === 'asha')?.name).toBe('Asha');
});

test('narrows by any mix of things, and can leave one out', () => {
  expect(narrowed(all, scope)).toHaveLength(5);
  expect(narrowed(all, { ...scope, robots: true }).map((c) => [c.person, c.unsure])).toEqual(expect.arrayContaining([['bot', false], ['maybe', true]]));
  expect(narrowed(all, { ...scope, robots: true })).toHaveLength(2);
  expect(narrowed(all, { ...scope, place: 'Resume', country: 'India' }).map((c) => c.goes)).toEqual(['resume', 'site']);
  expect(narrowed(all, { ...scope, place: 'Resume', country: 'India' }, ['place'])).toHaveLength(3);
});

test('cuts time into whole hours or days', () => {
  const [day, seven] = [spanOf('24h', NOW), spanOf('7d', NOW)];
  expect([day.points, new Date(day.to).getHours(), day.to - day.from]).toEqual([24, 16, DAY]);
  expect([seven.points, new Date(seven.to).getHours(), new Date(seven.to).getDate()]).toEqual([7, 0, 15]);
  expect(earlier(seven)[1]).toBe(seven.from);
  // Everything so far shows a week at least and about 90 steps at most.
  expect(spanOf('all', NOW).points).toBe(7);
  expect(spanOf('all', NOW, NOW - 400 * DAY)).toMatchObject({ size: 5 * DAY });
  expect(spanOf('all', NOW, NOW - 400 * DAY).points).toBeLessThanOrEqual(90);
});

test('the totals and the chart come from the same clicks', () => {
  const span = spanOf('7d', NOW);
  const clicks = during(narrowed(all, scope), span.from, span.to);
  const sums = totals(clicks);
  expect(sums).toEqual({ clicks: 4, people: 2, spent: 120_000, usual: 40_000, measured: 3, acted: 2, back: 1 });
  const add = (values: number[]) => values.reduce((a, b) => a + b, 0);
  expect(series(clicks, span, 'clicks')).toEqual([0, 0, 0, 2, 0, 0, 2]);
  expect(add(series(clicks, span, 'spent'))).toBe(sums.spent);
  expect(add(series(clicks, span, 'acted'))).toBe(sums.acted);
  expect(totals([])).toEqual({ clicks: 0, people: 0, spent: 0, usual: null, measured: 0, acted: 0, back: 0 });
});

test('ranks, places and hours add up to the same total', () => {
  const clicks = narrowed(all, scope);
  expect(rank(clicks, 'country').map((r) => [r.name, r.clicks, r.people, r.usual])).toEqual([['India', 3, 1, 60_000], ['Norway', 1, 1, 40_000], ['Unknown', 1, 1, null]]);
  const { places, rows } = matrix(clicks, LINKS);
  expect(places).toEqual(['Resume', 'LinkedIn', 'No place']);
  expect(rows).toEqual([
    { name: 'site', url: 'https://me.example/', total: 3, cells: [2, 1, null] },
    { name: 'resume', url: 'https://me.example/resume', total: 2, cells: [1, null, 1] },
  ]);
  // Without clicks every placed link still has its cell, and links without a place stay out of it.
  expect(matrix([], LINKS)).toMatchObject({ places: ['Resume', 'LinkedIn'], rows: [{ name: 'site', cells: [0, 0] }, { name: 'resume', cells: [0, null] }] });
  expect(week(clicks).flat().reduce((a, b) => a + b)).toBe(clicks.length);
  expect(week(clicks)[3][14]).toBe(1);
  expect(spots(clicks).map((s) => [s.town, s.clicks])).toEqual([['Oslo, Norway', 1], ['Pune, India', 3]]);
});

test('puts one person together', () => {
  const asha = everybody(narrowed(all, scope)).find((p) => p.person === 'asha')!;
  expect(asha).toMatchObject({ town: 'Pune, India', spent: 80_000, acts: 4, sittings: 2 });
  expect([isHere(asha.last, NOW), isHere(asha.first, NOW), isHere(asha.last, NOW + 10_000)]).toEqual([true, false, false]);
});

test('says it in plain words', () => {
  const say = (clicks: typeof all, more: Partial<Scope> = {}, robots = 0) => headline(clicks, { ...scope, ...more }, robots);
  const people = narrowed(all, scope);
  // Asha came once by the resume and once by LinkedIn, Ben by the resume.
  expect(say(people)).toEqual(['3 people opened your links in the last 7 days.', 'Resume brought the most.']);
  expect(say(people, { place: 'Resume' })).toEqual(['3 people opened your links in the last 7 days.', 'They opened site the most.']);
  expect(say(people.filter((c) => c.person === 'ben'), { range: 'all' })).toEqual(['One person opened your links so far.', '']);
  expect(say([], {}, 4)).toEqual(['Nobody opened your links in the last 7 days.', 'Only 4 robots did.']);
  expect([length(9000), length(130_000), length(120_000), length(7_500_000)]).toEqual(['9s', '2m 10s', '2m', '2h 5m']);
  expect([ago(NOW - 5000, NOW), ago(NOW - 300_000, NOW), ago(NOW - 5 * HOUR, NOW), ago(NOW - 9 * DAY, NOW)]).toEqual(['just now', '5 min ago', '5 h ago', 'Jan 5']);
  expect([weekHour('1-21'), weekHour('6-0'), bytes(1_258_291), bytes(638_976_000), bytes(30e9)]).toEqual(['Tuesday, 9 PM', 'Sunday, 12 AM', '1.2 MB', '609 MB', '28 GB']);
});
