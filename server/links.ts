import { randomInt, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { DYES, GUEST_DAYS, GUEST_LINKS, HOUR, HOURS_KEPT, type Link } from '../shared/rules.ts';
import { keep, madeUp, trimOpenings } from './openings.ts';

/** A link as the database keeps it. See schema.sql. */
export type Row = {
  id: string;
  owner: string;
  slug: string;
  url: string;
  place: string | null;
  active: number;
  dye: number;
  sample: number;
  timed: number;
  clicks: number;
  hours: string;
  expires_at: number | null;
};

export const ADMIN = 'admin';
export const thisHour = () => Math.floor(Date.now() / HOUR);
const LIVE = 'active = 1 AND deleted_at IS NULL AND (expires_at IS NULL OR expires_at > ?)';

export function toShared({ id, slug, url, place, active, dye, sample, timed, clicks, hours, expires_at }: Row): Link {
  const counts: Record<string, number> = JSON.parse(hours);
  const first = thisHour() - HOURS_KEPT + 1;
  return {
    id,
    slug,
    url,
    place,
    on: active === 1,
    dye,
    sample: sample === 1,
    timed: timed === 1,
    clicks,
    hours: Array.from({ length: HOURS_KEPT }, (_, i) => counts[first + i] ?? 0),
    expires: sample ? null : expires_at,
  };
}

export const linksOf = (db: DatabaseSync, owner: string) =>
  db
    .prepare('SELECT * FROM links WHERE owner = ? AND deleted_at IS NULL AND (expires_at IS NULL OR expires_at > ?) ORDER BY created_at DESC, rowid DESC')
    .all(owner, Date.now()) as Row[];

const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const randomSlug = () => Array.from({ length: 5 }, () => LETTERS[randomInt(LETTERS.length)]).join('');

/** Saves a link under a random name. Everyone but the admin has a limit, and links that end after a month. */
export function createLink(db: DatabaseSync, owner: string, url: string): Row | 'full' {
  const guest = owner !== ADMIN;
  if (guest && linksOf(db, owner).length >= GUEST_LINKS) return 'full';
  const now = Date.now();
  const insert = db.prepare(
    `INSERT INTO links (id, owner, slug, url, created_at, expires_at, dye)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, (SELECT count(*) FROM links WHERE owner = ?2) % ?7)
     ON CONFLICT (slug) DO NOTHING RETURNING *`,
  );
  for (let attempt = 0; attempt < 20; attempt++) {
    const made = insert.get(randomUUID(), owner, randomSlug(), url, now, guest ? now + GUEST_DAYS * 24 * HOUR : null, DYES);
    if (made) return made as Row;
  }
  throw new Error('No free name found');
}

export type Change = { slug?: string; on?: boolean; deleted?: boolean; place?: string; timed?: boolean };

/** Returns the changed link, null when it is not theirs, or why it can't be done. */
export function changeLink(db: DatabaseSync, owner: string, id: string, { slug, on, deleted, place, timed }: Change): Row | null | 'taken' | 'full' {
  // Undo may not be used to go past the limit.
  if (deleted === false && owner !== ADMIN && linksOf(db, owner).filter((l) => !l.sample && l.id !== id).length >= GUEST_LINKS) return 'full';
  const flag = (value?: boolean) => (value === undefined ? null : Number(value));
  try {
    const row = db
      .prepare(
        `UPDATE links SET
           slug = coalesce(?3, slug),
           active = coalesce(?4, active),
           deleted_at = CASE ?5 WHEN 1 THEN ?6 WHEN 0 THEN NULL ELSE deleted_at END,
           place = coalesce(?7, place),
           timed = coalesce(?8, timed)
         WHERE id = ?1 AND owner = ?2 RETURNING *`,
      )
      .get(id, owner, slug ?? null, flag(on), flag(deleted), Date.now(), place ?? null, flag(timed));
    return (row as Row | undefined) ?? null;
  } catch (error) {
    if (String(error).includes('UNIQUE constraint failed')) return 'taken';
    throw error;
  }
}

/** Where a live link goes, without counting a visit. */
export const findOpen = (db: DatabaseSync, slug: string) =>
  db.prepare(`SELECT * FROM links WHERE slug = ? AND ${LIVE}`).get(slug, Date.now()) as Row | undefined;

/** Counts one click. Demo clicks name the link by id and owner, and only land on samples. */
export function countClick(db: DatabaseSync, which: { slug: string } | { id: string; owner: string }) {
  const [where, values] = 'slug' in which ? ['slug = ?', [which.slug]] : ['id = ? AND owner = ? AND sample = 1', [which.id, which.owner]];
  const key = `$."${thisHour()}"`;
  return db
    .prepare(`UPDATE links SET clicks = clicks + 1, hours = json_set(hours, ?, coalesce(hours ->> ?, 0) + 1) WHERE ${where} AND ${LIVE} RETURNING *`)
    .get(key, key, ...values, Date.now()) as Row | undefined;
}

/** Removes links deleted over an hour ago and links past their time, trims what is noted about visits, and ends old sessions. */
export function clearOld(db: DatabaseSync, keepIpDays = 90) {
  const now = Date.now();
  db.prepare('DELETE FROM links WHERE deleted_at < ? OR expires_at < ?').run(now - HOUR, now);
  db.prepare('UPDATE visits SET ip = NULL WHERE ip IS NOT NULL AND at < ?').run(now - keepIpDays * 24 * HOUR);
  trimOpenings(db);
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
}

const SAMPLES: [name: string, url: string, busy: number, peak: number][] = [
  ['loom', 'https://en.wikipedia.org/wiki/Loom#Types_of_looms', 9, 19],
  ['bread', 'https://en.wikipedia.org/wiki/Sourdough#Preparation_of_the_starter', 6, 9],
  ['stars', 'https://apod.nasa.gov/apod/archivepix.html', 5, 23],
  ['grid', 'https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout/Basic_concepts_of_grid_layout', 4, 15],
  ['moss', 'https://en.wikipedia.org/wiki/Moss#Cultivation', 2, 12],
];

/** A month of made-up clicks, busiest around one hour of the day, with the moments of the last day's. */
function madeUpClicks(busy: number, peak: number) {
  const hours: Record<string, number> = {};
  let clicks = 0;
  const lately: number[] = [];
  for (let hour = thisHour() - HOURS_KEPT + 1; hour <= thisHour(); hour++) {
    const apart = Math.abs((hour % 24) - peak);
    const count = Math.round(busy * Math.exp(-(Math.min(apart, 24 - apart) ** 2) / 26) * (0.55 + Math.random() * 0.7));
    if (count) hours[hour] = count;
    clicks += count;
    if (hour > thisHour() - 24) for (let i = 0; i < count; i++) lately.push(Math.min(Date.now(), Math.round((hour + Math.random()) * HOUR)));
  }
  return { hours: JSON.stringify(hours), clicks, lately };
}

/** Gives someone who has not signed in five links to look at, with made-up visitors. Names in use are tried again with a number. */
export function plantSamples(db: DatabaseSync, owner: string) {
  const now = Date.now();
  const insert = db.prepare(
    `INSERT INTO links (id, owner, slug, url, dye, hours, clicks, sample, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?) ON CONFLICT (slug) DO NOTHING RETURNING *`,
  );
  return SAMPLES.map(([name, url, busy, peak], dye) => {
    const { hours, clicks, lately } = madeUpClicks(busy, peak);
    for (let attempt = 0; attempt <= 20; attempt++) {
      const slug = attempt ? `${name}${randomInt(10, 10 ** Math.min(attempt + 1, 5))}` : name;
      const made = insert.get(randomUUID(), owner, slug, url, dye, hours, clicks, now - dye * 1000, now + 7 * 24 * HOUR) as Row | undefined;
      if (!made) continue;
      keep(db, lately.map((at) => madeUp(made.id, at)));
      return made;
    }
    throw new Error('No free names found');
  });
}
