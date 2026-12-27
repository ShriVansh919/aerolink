import { randomInt } from 'node:crypto';
import type { Context } from 'hono';
import { DYES, HOUR, HOURS_KEPT, type Link } from '../shared/rules.ts';
import type { App } from './env.ts';

/** A link as the database keeps it. See migrations/0001_links.sql. */
type Row = {
  id: string;
  owner: string;
  slug: string;
  url: string;
  active: number;
  dye: number;
  sample: number;
  clicks: number;
  hours: string;
};

export const thisHour = () => Math.floor(Date.now() / HOUR);

export function toShared({ id, slug, url, active, dye, sample, clicks, hours }: Row): Link {
  const counts: Record<string, number> = JSON.parse(hours);
  const first = thisHour() - HOURS_KEPT + 1;
  return {
    id,
    slug,
    url,
    on: active === 1,
    dye,
    sample: sample === 1,
    clicks,
    hours: Array.from({ length: HOURS_KEPT }, (_, i) => counts[first + i] ?? 0),
  };
}

export async function linksOf(db: D1Database, owner: string) {
  const found = await db
    .prepare('SELECT * FROM links WHERE owner = ? AND deleted_at IS NULL ORDER BY created_at DESC, rowid DESC')
    .bind(owner)
    .all<Row>();
  return found.results;
}

const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const randomSlug = () => Array.from({ length: 5 }, () => LETTERS[randomInt(LETTERS.length)]).join('');

/** Saves a link under a random name, trying again if that name is in use. */
export async function createLink(db: D1Database, owner: string, url: string) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const made = await db
      .prepare(
        `INSERT INTO links (id, owner, slug, url, created_at, dye)
         VALUES (?1, ?2, ?3, ?4, ?5, (SELECT count(*) FROM links WHERE owner = ?2) % ?6)
         ON CONFLICT (slug) DO NOTHING RETURNING *`,
      )
      .bind(crypto.randomUUID(), owner, randomSlug(), url, Date.now(), DYES)
      .first<Row>();
    if (made) return made;
  }
  throw new Error('No free name found');
}

export type Change = { slug?: string; on?: boolean; deleted?: boolean };

/** Returns the changed link, null when it is not theirs, or 'taken' when the name is in use. */
export async function changeLink(db: D1Database, owner: string, id: string, { slug, on, deleted }: Change) {
  const flag = (value?: boolean) => (value === undefined ? null : Number(value));
  try {
    return await db
      .prepare(
        `UPDATE links SET
           slug = coalesce(?3, slug),
           active = coalesce(?4, active),
           deleted_at = CASE ?5 WHEN 1 THEN ?6 WHEN 0 THEN NULL ELSE deleted_at END
         WHERE id = ?1 AND owner = ?2 RETURNING *`,
      )
      .bind(id, owner, slug ?? null, flag(on), flag(deleted), Date.now())
      .first<Row>();
  } catch (error) {
    if (String(error).includes('UNIQUE constraint failed')) return 'taken';
    throw error;
  }
}

/** Where a live link goes, without counting a visit. */
export const findOpen = (db: D1Database, slug: string) =>
  db.prepare('SELECT url FROM links WHERE slug = ? AND active = 1 AND deleted_at IS NULL').bind(slug).first<string>('url');

/**
 * Counts one click on a live link, tells its owner's open pages, and returns where the link goes.
 * Demo clicks name the link by id and owner, and only land on samples.
 */
export async function countClick(c: Context<App>, which: { slug: string } | { id: string; owner: string }, from: string) {
  const hour = thisHour();
  const [where, values] = 'slug' in which ? ['slug = ?2', [which.slug]] : ['id = ?2 AND owner = ?3 AND sample = 1', [which.id, which.owner]];
  const link = await c.env.DB.prepare(
    `UPDATE links SET clicks = clicks + 1, hours = json_set(hours, ?1, coalesce(hours ->> ?1, 0) + 1)
     WHERE ${where} AND active = 1 AND deleted_at IS NULL RETURNING id, owner, url`,
  )
    .bind(`$."${hour}"`, ...values)
    .first<Pick<Row, 'id' | 'owner' | 'url'>>();
  if (!link) return null;
  c.executionCtx.waitUntil(c.env.LIVE.getByName(link.owner).tell({ link: link.id, hour, from }));
  return link.url;
}

/** Removes links deleted over an hour ago, and samples past their time. */
export async function clearOld(db: D1Database) {
  const now = Date.now();
  await db.prepare('DELETE FROM links WHERE deleted_at < ? OR expires_at < ?').bind(now - HOUR, now).run();
}

const SAMPLES: [name: string, url: string, busy: number, peak: number][] = [
  ['loom', 'https://en.wikipedia.org/wiki/Loom#Types_of_looms', 9, 19],
  ['bread', 'https://en.wikipedia.org/wiki/Sourdough#Preparation_of_the_starter', 6, 9],
  ['stars', 'https://apod.nasa.gov/apod/archivepix.html', 5, 23],
  ['grid', 'https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout/Basic_concepts_of_grid_layout', 4, 15],
  ['moss', 'https://en.wikipedia.org/wiki/Moss#Cultivation', 2, 12],
];

/** A month of made-up clicks, busiest around one hour of the day. */
function madeUpClicks(busy: number, peak: number) {
  const hours: Record<string, number> = {};
  let clicks = 0;
  for (let hour = thisHour() - HOURS_KEPT + 1; hour <= thisHour(); hour++) {
    const apart = Math.abs((hour % 24) - peak);
    const count = Math.round(busy * Math.exp(-(Math.min(apart, 24 - apart) ** 2) / 26) * (0.55 + Math.random() * 0.7));
    if (count) hours[hour] = count;
    clicks += count;
  }
  return { hours: JSON.stringify(hours), clicks };
}

/** Gives a new visitor five links to look at. The names that turn out to be in use are tried again with a number. */
export async function plantSamples(db: D1Database, owner: string) {
  const now = Date.now();
  const planted: Row[] = [];
  const insert = db.prepare(
    `INSERT INTO links (id, owner, slug, url, dye, hours, clicks, sample, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?) ON CONFLICT (slug) DO NOTHING RETURNING *`,
  );
  let waiting = SAMPLES.map(([name, url, busy, peak], dye) => ({ name, url, dye, ...madeUpClicks(busy, peak) }));
  for (let attempt = 0; waiting.length; attempt++) {
    if (attempt > 20) throw new Error('No free names found');
    const slug = (name: string) => (attempt ? `${name}${randomInt(10, 10 ** Math.min(attempt + 1, 5))}` : name);
    const tried = await db.batch<Row>(
      waiting.map(({ name, url, dye, hours, clicks }) =>
        insert.bind(crypto.randomUUID(), owner, slug(name), url, dye, hours, clicks, now - dye * 1000, now + 60 * 24 * HOUR),
      ),
    );
    planted.push(...tried.flatMap(({ results }) => results));
    waiting = waiting.filter((_, i) => !tried[i].results.length);
  }
  return planted.sort((a, b) => a.dye - b.dye);
}
