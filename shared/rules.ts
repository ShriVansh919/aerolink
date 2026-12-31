/** What the browser and the server both need to agree on. */

export const HOUR = 3_600_000;
export const HOURS_KEPT = 30 * 24;
export const DYES = 5;
/** What everyone but the admin gets. */
export const GUEST_LINKS = 10;
export const GUEST_DAYS = 30;
export const RESERVED = ['api', 'dashboard', 'visitors', 'privacy', 'assets', 'fonts', 'index', 'health'];

export type Link = {
  id: string;
  slug: string;
  url: string;
  /** Where the admin put it, such as Resume. */
  place: string | null;
  on: boolean;
  /** Which of the thread colours it wears, from 0 to DYES - 1. */
  dye: number;
  /** One of the links every visitor starts with. Only these get demo clicks. */
  sample: boolean;
  /** Clicks since the link was made. */
  clicks: number;
  /** Clicks in each of the last 30 days' hours, oldest first. */
  hours: number[];
  /** When it stops working, or null if it never does. */
  expires: number | null;
};

export type Me = { name: string; email: string; admin: boolean };

/** The hour is counted from 1970, so both sides can line their numbers up. */
export type LinkList = { hour: number; links: Link[]; me: Me | null; canSignIn: boolean };

/** One visit to one of the admin's links. */
export type Visit = {
  id: string;
  at: number;
  slug: string;
  place: string | null;
  person: string;
  /** How many visits this person has made in all. */
  times: number;
  ip: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  network: string | null;
  device: string;
  browser: string;
  system: string;
  came_from: string | null;
  robot: number;
  /** Milliseconds in view, or null when the site can't tell. */
  stayed: number | null;
  acts: number | null;
};
export type Tally = { name: string; visits: number; people: number };
export type LinkTally = { id: string; slug: string; url: string; place: string | null; visits: number; people: number; acted: number; stayed: number | null; last: number | null };
export type Report = {
  visits: number;
  people: number;
  returning: number;
  robots: number;
  /** Visits where the length is known, how many of those did something, and the usual length. */
  measured: number;
  acted: number;
  stayed: number | null;
  days: { day: string; visits: number }[];
  links: LinkTally[];
  countries: Tally[];
  places: Tally[];
  recent: Visit[];
};
export type Guest = { id: string; email: string; name: string; blocked: number; created_at: number; seen_at: number; links: number; clicks: number };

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
