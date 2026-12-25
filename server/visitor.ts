import { createHash, randomBytes } from 'node:crypto';
import type { CookieOptions, NextFunction, Request, Response } from 'express';

/**
 * There is no sign-up. A visitor is whoever holds the random key in this cookie,
 * and the database only ever sees a hash of it.
 */
const COOKIE = 'visitor';
const hash = (key: string) => createHash('sha256').update(key).digest('base64url');
const options = (req: Request): CookieOptions => ({ httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: 400 * 24 * 3_600_000 });

export function ownerOf(req: Request): string | null {
  const key: unknown = req.cookies[COOKIE];
  return typeof key === 'string' && key.length === 43 ? hash(key) : null;
}

export function welcome(req: Request, res: Response): string {
  const key = randomBytes(32).toString('base64url');
  res.cookie(COOKIE, key, options(req));
  return hash(key);
}

/** Lets a request through only when it comes from a known visitor, on our own page. */
export function visitorsOnly(req: Request, res: Response, next: NextFunction) {
  const owner = ownerOf(req);
  if (!owner) return void res.status(401).json({ problem: 'Reload the page to start' });
  if (req.method !== 'GET' && req.get('sec-fetch-site') === 'cross-site') return void res.sendStatus(403);
  res.locals.owner = owner;
  next();
}
