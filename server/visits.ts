import { createHmac, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Context } from 'hono';
import { HOUR, type Account, type AccountLink, type Person, type Robot, type Seen, type Visit } from '../shared/rules.ts';
import type { App, Config } from './config.ts';
import type { Row } from './links.ts';

/** Programs that open links by themselves: previews, search engines, mail scanners and scripts. */
const ROBOT =
  /bot\b|bot[/_-]|crawl|spider|preview|facebookexternalhit|whatsapp|slack|discord|embed|linkedinbot|curl|wget|python|okhttp|go-http|java\/|headless|lighthouse|scan|monitor|fetch|axios|node|google-read-aloud|googleimageproxy/i;

/** Companies whose computers open links to check them. People work there too, so a visit from one is only probably a robot. */
const CHECKERS = /amazon|google(?! fiber)|microsoft|twitter|x corp|facebook|meta platforms|linkedin|digitalocean|ovh|hetzner|linode|vultr|oracle|alibaba|tencent|hosting|data ?cent(er|re)/i;

/** The front door says where a visit came from. Its key has been checked by then, so this can be trusted. */
export type Place = { ip: string; country?: string; region?: string; city?: string; network?: string; lat?: string; lon?: string; zone?: string };
export function placeOf(c: Context<App>): Place {
  try {
    return JSON.parse(decodeURIComponent(c.req.header('x-place') ?? '')) as Place;
  } catch {
    return { ip: 'local' };
  }
}

/** Tells people and robots apart. One that is probably a robot turns into a person when it does something: see noteStay. */
export function judge(c: Context<App>): Robot {
  const agent = c.req.header('user-agent') ?? '';
  const early = /prefetch/.test(c.req.header('sec-purpose') ?? c.req.header('purpose') ?? '');
  if (c.req.method !== 'GET' || early || ROBOT.test(agent) || readAgent(agent).browser === 'Unknown') return 1;
  // Browsers say they are opening a page. Programs that borrow a browser's name often forget to.
  if (c.req.header('sec-fetch-mode') !== 'navigate') return 2;
  return CHECKERS.test(placeOf(c).network ?? '') ? 2 : 0;
}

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

/** Someone at the same address with the same browser is the same person. Version numbers and the changing half of an IPv6 address are left out. */
function personOf(config: Config, ip: string, agent: string) {
  const home = ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip;
  return createHmac('sha256', config.secret).update(`${home}\n${agent.replace(/[\d._]+/g, '')}`).digest('base64url').slice(0, 16);
}

type VisitRow = Omit<Visit, 'pages'> & { pages: string | null };
const toVisit = (row: VisitRow): Visit => ({ ...row, pages: row.pages && JSON.parse(row.pages) });
const number = (text?: string) => (text && Number.isFinite(Number(text)) ? Number(text) : null);

/** Notes a visit to one of the admin's links. */
export function noteVisit(c: Context<App>, db: DatabaseSync, config: Config, link: Row, robot: Robot) {
  const { ip, country, region, city, network, lat, lon, zone } = placeOf(c);
  const agent = c.req.header('user-agent') ?? '';
  const { device, browser, system } = readAgent(agent);
  const language = /^[a-z]{2,3}(-[a-z\d]{2,8})*/i.exec(c.req.header('accept-language') ?? '')?.[0] ?? null;
  const row = db
    .prepare(
      `INSERT INTO visits (id, link, at, person, ip, country, region, city, network, lat, lon, zone, language, device, browser, system, came_from, robot)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
    )
    .get(
      randomBytes(9).toString('base64url'), link.id, Date.now(), personOf(config, ip, agent), ip, countryName(country), region ?? null, city ?? null, network ?? null,
      number(lat), number(lon), zone ?? null, language, device, browser, system, hostOf(c.req.header('referer')), robot,
    );
  return toVisit(row as VisitRow);
}

export type Stay = { v: string; stayed: number; acts: number; depth?: number; pages?: string[]; screen?: string; here?: boolean };

/** t.js saying how a visit is going, every 15 seconds. The numbers only ever go up, and only for a day. */
export function noteStay(db: DatabaseSync, { v, stayed, acts, depth, pages, screen, here }: Stay) {
  const now = Date.now();
  const row = db
    .prepare(
      `UPDATE visits SET
         stayed = max(coalesce(stayed, 0), ?2),
         acts = max(coalesce(acts, 0), ?3),
         depth = max(coalesce(depth, ?4), coalesce(?4, depth)),
         pages = coalesce(?5, pages),
         screen = coalesce(?6, screen),
         until = ?7,
         robot = CASE WHEN robot = 2 AND ?3 > 0 THEN 0 ELSE robot END
       WHERE id = ?1 AND at > ?8 AND robot <> 1 RETURNING *`,
    )
    .get(v, Math.min(Math.round(stayed), 4 * HOUR), Math.min(acts, 5000), depth ?? null, pages?.length ? JSON.stringify(pages) : null, screen ?? null, here ? now + 25_000 : now, now - 24 * HOUR);
  return row && toVisit(row as VisitRow);
}

/** Everything the admin's pages are worked out from: the newest visits, and what the admin has said about people. */
export function everything(db: DatabaseSync): Seen {
  const visits = db.prepare('SELECT visits.* FROM visits JOIN links ON links.id = visits.link WHERE deleted_at IS NULL ORDER BY at DESC LIMIT 20000').all() as VisitRow[];
  const people = db.prepare('SELECT * FROM people').all() as { person: string; name: string | null; counted: number }[];
  return { now: Date.now(), visits: visits.map(toVisit), people: people.map((p) => ({ ...p, name: p.name || null, counted: p.counted === 1 })) };
}

export function describe(db: DatabaseSync, person: string, { name, counted }: Partial<Person>) {
  db.prepare(
    `INSERT INTO people (person, name, counted) VALUES (?1, ?2, coalesce(?3, 1))
     ON CONFLICT (person) DO UPDATE SET name = coalesce(?2, name), counted = coalesce(?3, counted)`,
  ).run(person, name ?? null, counted === undefined ? null : Number(counted));
}

/** Everyone else who signed in, with their links. */
export function accounts(db: DatabaseSync, config: Config): Account[] {
  const users = db.prepare('SELECT * FROM users WHERE email <> ? ORDER BY seen_at DESC LIMIT 500').all(config.adminEmail) as {
    id: string; email: string; name: string; blocked: number; created_at: number; seen_at: number;
  }[];
  const theirs = db.prepare("SELECT id, slug, url, active, clicks, created_at made, expires_at ends FROM links WHERE owner = 'u:' || ? AND deleted_at IS NULL ORDER BY created_at DESC");
  return users.map(({ id, email, name, blocked, created_at, seen_at }) => ({
    id, email, name, blocked: blocked === 1, joined: created_at, seen: seen_at,
    links: (theirs.all(id) as (Omit<AccountLink, 'on'> & { active: number })[]).map(({ active, ...link }) => ({ ...link, on: active === 1 })),
  }));
}

/** Blocking someone signs them out and stops their links. */
export function block(db: DatabaseSync, id: string, blocked: boolean) {
  db.prepare('UPDATE users SET blocked = ? WHERE id = ?').run(Number(blocked), id);
  if (!blocked) return;
  db.prepare('DELETE FROM sessions WHERE user = ?').run(id);
  db.prepare("UPDATE links SET active = 0 WHERE owner = 'u:' || ?").run(id);
}

/** Lets the admin stop one link of someone else's. */
export const setTheirs = (db: DatabaseSync, id: string, on: boolean) => db.prepare("UPDATE links SET active = ? WHERE id = ? AND owner LIKE 'u:%'").run(Number(on), id);
