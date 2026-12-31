import { timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import { z } from 'zod';
import { GUEST_LINKS, isSlug, readUrl, type LinkList, type LiveClick } from '../shared/rules.ts';
import type { App, Config } from './config.ts';
import { ADMIN, changeLink, countClick, createLink, findOpen, linksOf, plantSamples, thisHour, toShared, type Row } from './links.ts';
import { block, countryName, guests, isPerson, noteStay, noteVisit, placeOf, readAgent, report } from './visits.ts';
import { asking, signIn, welcome } from './who.ts';

const PLACES = ['Lisbon', 'Osaka', 'Nairobi', 'Montreal', 'Pune', 'Oslo', 'Lima', 'Seoul', 'Naples', 'Accra'];
const DIST = new URL('../dist/', import.meta.url).pathname;

const newBody = z.object({ url: z.string() });
const changeBody = z.strictObject({
  slug: z.string().refine(isSlug).optional(),
  on: z.boolean().optional(),
  deleted: z.boolean().optional(),
  place: z.string().trim().max(24).optional(),
});
const stayBody = z.object({ v: z.string().length(12), stayed: z.number().min(0), acts: z.number().int().min(0) });

/** Counts what each address does in a minute. */
function limits() {
  let minute = 0;
  let seen = new Map<string, number>();
  return (name: string, most: number): MiddlewareHandler<App> =>
    async (c, next) => {
      const now = Math.floor(Date.now() / 60_000);
      if (now !== minute) [minute, seen] = [now, new Map()];
      const key = `${name} ${placeOf(c).ip}`;
      const count = (seen.get(key) ?? 0) + 1;
      seen.set(key, count);
      if (count > most) return c.json({ problem: 'Too fast. Wait a minute' }, 429);
      await next();
    };
}

export type Setup = { db: DatabaseSync; config: Config; tell: (owner: string, click: LiveClick) => void; askGoogle?: typeof fetch };

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
export const fromFront = (config: Config, key?: string | string[]) => typeof key === 'string' && same(key, config.frontKey);

export function createApp({ db, config, tell, askGoogle = fetch }: Setup) {
  const app = new Hono<App>();
  const limit = limits();

  app.get('/health', (c) => c.text('ok'));
  app.use(async (c, next) => (fromFront(config, c.req.header('x-front-key')) ? next() : c.body(null, 403)));
  app.use(
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        scriptSrcAttr: ["'none'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
      },
      crossOriginResourcePolicy: false,
      referrerPolicy: 'no-referrer',
    }),
  );

  /** The front door's own copy of the admin's links. It strips this header from everyone else's requests. */
  app.get('/spare', (c, next) => {
    if (c.req.header('x-front-job') !== 'spare') return next();
    return c.json(Object.fromEntries(linksOf(db, ADMIN).filter((l) => l.active).map((l) => [l.slug, l.url])));
  });

  /** t.js on the admin's own sites reports here, from another address, as plain text so no preflight is needed. */
  app.post('/api/stay', limit('stay', 120), bodyLimit({ maxSize: 500 }), async (c) => {
    const body = stayBody.safeParse(await c.req.json().catch(() => null));
    if (body.success) noteStay(db, body.data.v, Math.round(body.data.stayed), body.data.acts);
    return c.body(null, 204);
  });

  app.use('/api/*', bodyLimit({ maxSize: 10_000 }), async (c, next) => {
    if (c.req.method !== 'GET' && c.req.header('sec-fetch-site') === 'cross-site') return c.body(null, 403);
    c.header('Cache-Control', 'no-store');
    await next();
  });
  app.use('/api/auth/*', limit('signin', 30));
  app.route('/api/auth', signIn(db, config, askGoogle));

  /** Loading the list is also how someone arrives for the first time. */
  app.get('/api/links', limit('read', 60), (c) => {
    const who = asking(c, db, config);
    const owner = who?.owner ?? welcome(c, config);
    let links = linksOf(db, owner);
    if (!who?.me && !links.length) links = plantSamples(db, owner);
    return c.json({ hour: thisHour(), links: links.map(toShared), me: who?.me ?? null, canSignIn: !!config.google.id } satisfies LinkList);
  });

  app.use('/api/admin/*', async (c, next) => (asking(c, db, config)?.me?.admin ? next() : c.body(null, 404)));
  app.get('/api/admin/report', (c) => {
    const days = Number(c.req.query('days'));
    const zone = c.req.query('zone') ?? 'UTC';
    if (![1, 7, 30, 90].includes(days) || !isZone(zone)) return c.json({ problem: 'Pick another range' }, 400);
    return c.json(report(db, days, c.req.query('link') || null, zone));
  });
  app.get('/api/admin/guests', (c) => c.json(guests(db, config)));
  app.post('/api/admin/guests/:id', async (c) => {
    const body = z.strictObject({ blocked: z.boolean() }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ problem: 'That didn’t work' }, 400);
    block(db, c.req.param('id'), body.data.blocked);
    return c.body(null, 204);
  });

  app.use('/api/links/*', async (c, next) => {
    const who = asking(c, db, config);
    if (!who) return c.json({ problem: 'Reload the page to start' }, 401);
    c.set('owner', who.owner);
    await next();
  });

  app.post('/api/links', limit('create', 20), async (c) => {
    const who = asking(c, db, config);
    // Until Google is set up, visitors can make links under the same limits.
    if (!who || (!who.me && config.google.id)) return c.json({ problem: 'Sign in with Google to make links' }, 401);
    const body = newBody.safeParse(await c.req.json().catch(() => null));
    const url = body.success && readUrl(body.data.url);
    if (!url) return c.json({ problem: 'That isn’t a web address' }, 400);
    if (new URL(url).host === new URL(config.origin).host) return c.json({ problem: 'That link is already short' }, 400);
    const link = createLink(db, who.owner, url);
    if (link === 'full') return c.json({ problem: `You have ${GUEST_LINKS} links, which is the most. Delete one first` }, 403);
    return c.json(toShared(link), 201);
  });

  app.patch('/api/links/:id', limit('change', 120), async (c) => {
    const body = changeBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success || (body.data.place !== undefined && c.get('owner') !== ADMIN)) return c.json({ problem: 'That name won’t work' }, 400);
    const link = changeLink(db, c.get('owner'), c.req.param('id'), body.data);
    if (!link) return c.body(null, 404);
    if (link === 'taken') return c.json({ problem: 'That name is taken' }, 409);
    if (link === 'full') return c.json({ problem: `You have ${GUEST_LINKS} links already` }, 403);
    return c.json(toShared(link));
  });

  /** A made-up visitor, for sample links only. */
  app.post('/api/links/:id/demo', limit('demo', 90), (c) => {
    const link = countClick(db, { id: c.req.param('id'), owner: c.get('owner') });
    if (link) tell(link.owner, { link: link.id, hour: thisHour(), from: PLACES[Math.floor(Math.random() * PLACES.length)] });
    return c.body(null, 204);
  });
  app.all('/api/*', (c) => c.body(null, 404));

  /** Where the visit came from, in a word or two, for the page that is watching. */
  function cameFrom(c: Context<App>) {
    const { city, country } = placeOf(c);
    return city ?? countryName(country) ?? (readAgent(c.req.header('user-agent') ?? '').device === 'Phone' ? 'A phone' : 'A computer');
  }

  /** The admin's own sites get the visit's id, so t.js can say how long it lasted. */
  function onward(link: Row, visit: string | null) {
    const url = new URL(link.url);
    if (visit && config.ownSites.includes(url.hostname)) url.searchParams.set('av', visit);
    return url.href;
  }

  const page = existsSync(`${DIST}index.html`) ? readFileSync(`${DIST}index.html`, 'utf8') : '<!doctype html><title>AeroLink</title>';

  /** Sends /name on to its long address. Unknown, ended and switched-off names get the app's own page. */
  app.get('/:slug', async (c, next) => {
    const slug = c.req.param('slug').toLowerCase();
    if (!isSlug(slug)) return next();
    const link = findOpen(db, slug);
    if (!link) return c.html(page, 404);
    const person = isPerson(c);
    // The admin trying their own links is not a visit.
    const mine = link.owner === ADMIN && asking(c, db, config)?.me?.admin === true;
    let visit: string | null = null;
    if (person && !mine) {
      countClick(db, { slug });
      tell(link.owner, { link: link.id, hour: thisHour(), from: cameFrom(c) });
    }
    if (link.owner === ADMIN && !mine && c.req.method === 'GET') visit = noteVisit(c, db, config, link, !person);
    c.header('Cache-Control', 'no-store');
    c.header('Referrer-Policy', 'no-referrer-when-downgrade');
    return c.redirect(onward(link, person ? visit : null), 302);
  });

  app.use('*', async (c, next) => {
    await next();
    if (c.res.ok) c.res.headers.set('Cache-Control', /^\/assets\//.test(c.req.path) ? 'public, max-age=31536000, immutable' : /^\/(fonts\/|t\.js$)/.test(c.req.path) ? 'public, max-age=86400' : 'no-cache');
  });
  app.get('*', serveStatic({ root: DIST }));
  /** Every other address gets the app, which draws the right page itself. */
  app.get('*', (c) => c.html(page));

  app.onError((error, c) => {
    console.error(error);
    return c.json({ problem: 'Something went wrong. Try again' }, 500);
  });
  return app;
}

function isZone(zone: string) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}
