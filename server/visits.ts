import { createHmac, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Context } from 'hono';
import { HOUR, type Guest, type LinkTally, type Report, type Tally, type Visit } from '../shared/rules.ts';
import type { App, Config } from './config.ts';
import type { Row } from './links.ts';

/** Programs that open links by themselves: previews, search engines, mail scanners and scripts. */
const ROBOT =
  /bot\b|bot[/_-]|crawl|spider|preview|facebookexternalhit|whatsapp|slack|discord|embed|linkedinbot|curl|wget|python|okhttp|go-http|java\/|headless|lighthouse|scan|monitor|fetch|axios|node|google-read-aloud|googleimageproxy/i;

/** The front door says where a visit came from. Its key has been checked by then, so this can be trusted. */
export type Place = { ip: string; country?: string; region?: string; city?: string; network?: string };
export function placeOf(c: Context<App>): Place {
  try {
    return JSON.parse(decodeURIComponent(c.req.header('x-place') ?? '')) as Place;
  } catch {
    return { ip: 'local' };
  }
}

export const isPerson = (c: Context) =>
  c.req.method === 'GET' && !ROBOT.test(c.req.header('user-agent') ?? 'bot') && !/prefetch/.test(c.req.header('sec-purpose') ?? c.req.header('purpose') ?? '');

const first = (agent: string, names: [RegExp, string][]) => names.find(([test]) => test.test(agent))?.[1] ?? 'Unknown';
export function readAgent(agent: string) {
  return {
    device: /ipad|tablet|android(?!.*mobi)/i.test(agent) ? 'Tablet' : /mobi|iphone/i.test(agent) ? 'Phone' : 'Computer',
    browser: first(agent, [
      [/linkedinapp/i, 'LinkedIn app'],
      [/instagram/i, 'Instagram app'],
      [/edg/i, 'Edge'],
      [/opr\/|opera/i, 'Opera'],
      [/samsungbrowser/i, 'Samsung Internet'],
      [/firefox|fxios/i, 'Firefox'],
      [/chrome|crios/i, 'Chrome'],
      [/safari/i, 'Safari'],
    ]),
    system: first(agent, [
      [/windows/i, 'Windows'],
      [/android/i, 'Android'],
      [/iphone|ipad/i, 'iOS'],
      [/mac os/i, 'macOS'],
      [/cros/i, 'ChromeOS'],
      [/linux/i, 'Linux'],
    ]),
  };
}

const countries = new Intl.DisplayNames('en', { type: 'region' });
export const countryName = (code?: string) => (code && /^[A-Z]{2}$/.test(code) && code !== 'XX' ? (countries.of(code) ?? code) : null);

function hostOf(address?: string) {
  try {
    return new URL(address!).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
}

/** Notes a visit to one of the admin's links and returns its id. */
export function noteVisit(c: Context<App>, db: DatabaseSync, config: Config, link: Row, robot: boolean) {
  const { ip, country, region, city, network } = placeOf(c);
  const agent = c.req.header('user-agent') ?? '';
  const { device, browser, system } = readAgent(agent);
  const id = randomBytes(9).toString('base64url');
  const person = createHmac('sha256', config.secret).update(`${ip}\n${agent}`).digest('base64url').slice(0, 16);
  db.prepare(
    `INSERT INTO visits (id, link, at, person, ip, country, region, city, network, device, browser, system, came_from, robot)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, link.id, Date.now(), person, ip, countryName(country), region ?? null, city ?? null, network ?? null, device, browser, system, hostOf(c.req.header('referer')), Number(robot));
  return id;
}

/** t.js saying how a visit is going. It only ever goes up, and only for a day. */
export function noteStay(db: DatabaseSync, id: string, stayed: number, acts: number) {
  db.prepare(
    'UPDATE visits SET stayed = max(coalesce(stayed, 0), ?), acts = max(coalesce(acts, 0), ?) WHERE id = ? AND at > ? AND robot = 0',
  ).run(Math.min(stayed, 4 * HOUR), Math.min(acts, 5000), id, Date.now() - 24 * HOUR);
}

const middle = (values: number[]) => (values.length ? values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] : null);

/** Everything the admin's page shows, for the last so many days and maybe one link. */
export function report(db: DatabaseSync, days: number, link: string | null, zone: string): Report {
  const since = Date.now() - days * 24 * HOUR;
  const where = 'visits.at > ?1 AND (?2 IS NULL OR visits.link = ?2)';
  const all = <T>(sql: string) => db.prepare(sql).all(since, link) as T[];
  const one = all<{ visits: number; people: number; robots: number; measured: number; acted: number }>(
    `SELECT coalesce(sum(robot = 0), 0) visits, count(DISTINCT CASE WHEN robot = 0 THEN person END) people, coalesce(sum(robot), 0) robots,
            coalesce(sum(robot = 0 AND stayed IS NOT NULL), 0) measured, coalesce(sum(robot = 0 AND acts > 0), 0) acted FROM visits WHERE ${where}`,
  )[0];
  const returning = all<{ n: number }>(`SELECT count(*) n FROM (SELECT person FROM visits WHERE ${where} AND robot = 0 GROUP BY person HAVING count(*) > 1)`)[0].n;
  const stays = all<{ link: string; stayed: number }>(`SELECT link, stayed FROM visits WHERE ${where} AND robot = 0 AND stayed IS NOT NULL`);
  const times = all<{ at: number }>(`SELECT at FROM visits WHERE ${where} AND robot = 0`);

  const dayOf = new Intl.DateTimeFormat('en-CA', { timeZone: zone, dateStyle: 'short' });
  const perDay = new Map<string, number>();
  for (let back = days - 1; back >= 0; back--) perDay.set(dayOf.format(Date.now() - back * 24 * HOUR), 0);
  for (const { at } of times) {
    const day = dayOf.format(at);
    if (perDay.has(day)) perDay.set(day, perDay.get(day)! + 1);
  }
  const tally = (what: string) =>
    all<Tally>(
      `SELECT coalesce(${what}, 'Unknown') name, count(*) visits, count(DISTINCT person) people FROM visits JOIN links ON links.id = visits.link
       WHERE ${where} AND robot = 0 GROUP BY 1 ORDER BY 2 DESC LIMIT 12`,
    );
  // The list of links ignores the chosen one, so another can be picked.
  const links = (
    db
      .prepare(
        `SELECT links.id, slug, url, place, count(visits.id) visits, count(DISTINCT visits.person) people, coalesce(sum(visits.acts > 0), 0) acted, max(visits.at) last
         FROM links LEFT JOIN visits ON visits.link = links.id AND visits.at > ? AND robot = 0
         WHERE owner = 'admin' AND deleted_at IS NULL GROUP BY links.id ORDER BY visits DESC, place, slug`,
      )
      .all(since) as Omit<LinkTally, 'stayed'>[]
  ).map((l) => ({ ...l, stayed: middle(stays.filter((s) => s.link === l.id).map((s) => s.stayed)) }));

  return {
    ...one,
    returning,
    stayed: middle(stays.map((s) => s.stayed)),
    days: [...perDay].map(([day, visits]) => ({ day, visits })),
    links,
    countries: tally('country'),
    places: tally('links.place'),
    recent: all<Visit>(
      `SELECT visits.id, at, slug, place, person, ip, country, region, city, network, device, browser, system, came_from, robot, stayed, acts,
              (SELECT count(*) FROM visits v WHERE v.person = visits.person AND v.robot = 0) times
       FROM visits JOIN links ON links.id = visits.link WHERE ${where} ORDER BY at DESC LIMIT 300`,
    ),
  };
}

export const guests = (db: DatabaseSync, config: Config) =>
  db
    .prepare(
      `SELECT users.id, email, name, blocked, users.created_at, seen_at, count(links.id) links, coalesce(sum(clicks), 0) clicks
       FROM users LEFT JOIN links ON links.owner = 'u:' || users.id AND deleted_at IS NULL WHERE email <> ? GROUP BY users.id ORDER BY seen_at DESC LIMIT 200`,
    )
    .all(config.adminEmail) as Guest[];

/** Blocking someone signs them out and stops their links. */
export function block(db: DatabaseSync, id: string, blocked: boolean) {
  db.prepare('UPDATE users SET blocked = ? WHERE id = ?').run(Number(blocked), id);
  if (!blocked) return;
  db.prepare('DELETE FROM sessions WHERE user = ?').run(id);
  db.prepare("UPDATE links SET active = 0 WHERE owner = 'u:' || ?").run(id);
}
