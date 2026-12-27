/** What the browser and the server both need to agree on. */

export const HOUR = 3_600_000;
export const HOURS_KEPT = 30 * 24;
export const DYES = 5;
export const RESERVED = ['api', 'dashboard', 'assets', 'fonts', 'index'];

export type Link = {
  id: string;
  slug: string;
  url: string;
  on: boolean;
  /** Which of the thread colours it wears, from 0 to DYES - 1. */
  dye: number;
  /** One of the links every visitor starts with. Only these get demo clicks. */
  sample: boolean;
  /** Clicks since the link was made. */
  clicks: number;
  /** Clicks in each of the last 30 days' hours, oldest first. */
  hours: number[];
};

/** The hour is counted from 1970, so both sides can line their numbers up. */
export type LinkList = { hour: number; links: Link[] };

/** One click, as it is sent to the open page the moment it happens. */
export type LiveClick = { link: string; hour: number; from: string };

export const cleanSlug = (text: string) =>
  text
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z\d-]/g, '')
    .slice(0, 24);

export const isSlug = (text: string) => /^[a-z\d-]{1,24}$/.test(text) && !RESERVED.includes(text);

/** Adds a missing https:// and turns away anything that is not a web address. */
export function readUrl(text: string): string | null {
  const typed = text.trim();
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(typed) ? typed : `https://${typed}`);
    return /^https?:$/.test(url.protocol) && url.hostname.includes('.') && url.href.length <= 2048 ? url.href : null;
  } catch {
    return null;
  }
}
