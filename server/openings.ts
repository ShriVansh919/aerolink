import { randomBytes, randomInt } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Context } from 'hono';
import { HOUR, type Opening } from '../shared/rules.ts';
import type { App } from './config.ts';
import type { Row } from './links.ts';
import { countryName, placeOf, type Stay } from './visits.ts';

/** How many visits are listed for each link, and kept. */
const LISTED = 100;
const newId = () => randomBytes(9).toString('base64url');

/** A visit to a link that is not the admin's. Its owner sees all of this, and nothing else is noted. */
export function openingOf(c: Context<App>, link: Row, asker?: string): Opening {
  const { ip, city, country } = placeOf(c);
  const town = [...new Set([city, countryName(country)])].filter(Boolean).join(', ') || null;
  // Without an account, the only address someone gets to see is their own.
  const shown = link.owner.startsWith('u:') || link.owner === asker;
  return { id: newId(), link: link.id, at: Date.now(), ip: shown ? ip : null, town, stayed: null };
}

const TOWNS = ['Lisbon, Portugal', 'Osaka, Japan', 'Nairobi, Kenya', 'Montreal, Canada', 'Pune, India', 'Oslo, Norway', 'Lima, Peru', 'Seoul, South Korea', 'Naples, Italy', 'Accra, Ghana'];
/** A made-up visitor for a sample link, with an address from those set aside for examples. */
export const madeUp = (link: string, at = Date.now()): Opening => ({
  id: newId(),
  link,
  at,
  ip: `203.0.113.${randomInt(1, 255)}`,
  town: TOWNS[randomInt(TOWNS.length)],
  stayed: Math.round(4000 + Math.random() ** 3 * 500_000),
});

export function keep(db: DatabaseSync, openings: Opening[]) {
  db.prepare(
    `INSERT INTO openings (id, link, at, ip, town, stayed)
     SELECT value ->> 'id', value ->> 'link', value ->> 'at', value ->> 'ip', value ->> 'town', value ->> 'stayed' FROM json_each(?)`,
  ).run(JSON.stringify(openings));
}

/** t.js saying how long a visit lasts. Comes with the link's owner, who gets to hear it. */
export function timeOpening(db: DatabaseSync, { v, stayed }: Stay) {
  const row = db
    .prepare(
      `UPDATE openings SET stayed = max(coalesce(stayed, 0), ?2) WHERE id = ?1 AND at > ?3
       RETURNING *, (SELECT owner FROM links WHERE links.id = openings.link) owner`,
    )
    .get(v, Math.min(Math.round(stayed), 4 * HOUR), Date.now() - 24 * HOUR);
  if (!row) return null;
  const { owner, ...opening } = row as Opening & { owner: string };
  return { owner, opening };
}

/** The newest visits to each of someone's links, newest first. */
export const openingsOf = (db: DatabaseSync, owner: string) =>
  db
    .prepare(
      `SELECT id, link, at, ip, town, stayed FROM (
         SELECT openings.*, row_number() OVER (PARTITION BY link ORDER BY at DESC, openings.rowid DESC) nth
         FROM openings JOIN links ON links.id = openings.link WHERE owner = ? AND deleted_at IS NULL
       ) WHERE nth <= ? ORDER BY at DESC, nth`,
    )
    .all(owner, LISTED) as Opening[];

/** What is too old to be listed is not kept either. */
export const trimOpenings = (db: DatabaseSync) =>
  db.prepare('DELETE FROM openings WHERE id IN (SELECT id FROM (SELECT id, row_number() OVER (PARTITION BY link ORDER BY at DESC) nth FROM openings) WHERE nth > ?)').run(LISTED);
