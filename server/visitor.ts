import { createHash, randomBytes } from 'node:crypto';
import type { Context, MiddlewareHandler } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import type { App } from './env.ts';

/**
 * There is no sign-up. A visitor is whoever holds the random key in this cookie,
 * and the database only ever sees a hash of it.
 */
const COOKIE = 'visitor';
const hash = (key: string) => createHash('sha256').update(key).digest('base64url');

export function ownerOf(c: Context<App>): string | null {
  const key = getCookie(c, COOKIE);
  return key?.length === 43 ? hash(key) : null;
}

export function welcome(c: Context<App>): string {
  const key = randomBytes(32).toString('base64url');
  const secure = new URL(c.req.url).protocol === 'https:';
  setCookie(c, COOKIE, key, { httpOnly: true, sameSite: 'Lax', secure, maxAge: 400 * 24 * 3600, path: '/' });
  return hash(key);
}

/** Lets a request through only when it comes from a known visitor, on our own page. */
export const visitorsOnly: MiddlewareHandler<App> = async (c, next) => {
  const owner = ownerOf(c);
  if (!owner) return c.json({ problem: 'Reload the page to start' }, 401);
  if (c.req.method !== 'GET' && c.req.header('sec-fetch-site') === 'cross-site') return c.body(null, 403);
  c.set('owner', owner);
  await next();
};
