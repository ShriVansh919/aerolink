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
  /** Whether the page it opens runs t.js, which says how long people stay. */
  timed: boolean;
  /** Clicks since the link was made. */
  clicks: number;
  /** Clicks in each of the last 30 days' hours, oldest first. */
  hours: number[];
  /** When it stops working, or null if it never does. */
  expires: number | null;
};

export type Me = { name: string; email: string; admin: boolean };

/** The hour is counted from 1970, so both sides can line their numbers up. */
export type LinkList = { hour: number; links: Link[]; openings: Opening[]; me: Me | null; canSignIn: boolean };

/** A visit as everyone but the admin gets to see it: from where, the address, and the milliseconds they stayed, if known. */
export type Opening = { id: string; link: string; at: number; ip: string | null; town: string | null; stayed: number | null };

/** 0 is a person, 1 a robot, and 2 probably a robot. */
export type Robot = 0 | 1 | 2;

/** One visit to one of the admin's links. */
export type Visit = {
  id: string;
  /** The id of the link that was opened. */
  link: string;
  at: number;
  person: string;
  robot: Robot;
  ip: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  network: string | null;
  lat: number | null;
  lon: number | null;
  /** Their time zone, such as Asia/Kolkata. */
  zone: string | null;
  /** The first language their browser asks for, such as en-IN. */
  language: string | null;
  device: string;
  browser: string;
  system: string;
  came_from: string | null;
  // The rest is only known on the admin's own sites, which run t.js.
  /** Milliseconds in view. */
  stayed: number | null;
  acts: number | null;
  /** How far down the page they got, in percent. */
  depth: number | null;
  pages: string[] | null;
  screen: string | null;
  /** When they left. While they are still here it is a little ahead of now. */
  until: number | null;
};

/** What the admin has said about someone. */
export type Person = { person: string; name: string | null; counted: boolean };
/** Everything the admin's pages are worked out from. */
export type Seen = { now: number; visits: Visit[]; people: Person[] };

/** Someone who signed in, with the links they made. */
export type Account = { id: string; email: string; name: string; blocked: boolean; joined: number; seen: number; links: AccountLink[] };
export type AccountLink = { id: string; slug: string; url: string; on: boolean; clicks: number; made: number; ends: number | null };

/** How the server is doing. Sizes are in bytes, each as used and all there is. */
export type Health = {
  since: number;
  memory: [used: number, all: number];
  storage: [used: number, all: number];
  /** How busy the processor is, from 0 to 1. */
  busy: number;
  cores: number;
  database: number;
  /** When the last daily copy was made. */
  copied: number | null;
};

/** One click, as it is sent to its owner's open pages the moment it happens. */
export type LiveClick = { link: string; hour: number; from: string };
/** The visit itself follows, and again as it goes on: all about it for the admin, and an opening for everyone else. */
export type News = LiveClick | { visit: Visit } | { opening: Opening };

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
