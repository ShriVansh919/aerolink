import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { isSlug, readUrl, type LinkList } from '../shared/rules.ts';
import type { App } from './env.ts';
import { changeLink, countClick, createLink, linksOf, plantSamples, thisHour, toShared } from './links.ts';
import { ownerOf, visitorsOnly, welcome } from './visitor.ts';

const PLACES = ['Lisbon', 'Osaka', 'Nairobi', 'Montreal', 'Pune', 'Oslo', 'Lima', 'Seoul', 'Naples', 'Accra'];

/** The limits themselves are in wrangler.jsonc. */
const limit = (name: 'READS' | 'CREATES' | 'CHANGES' | 'DEMOS'): MiddlewareHandler<App> => async (c, next) => {
  const { success } = await c.env[name].limit({ key: c.req.header('cf-connecting-ip') ?? 'local' });
  if (!success) return c.json({ problem: 'Too fast. Wait a minute' }, 429);
  await next();
};

const newBody = z.object({ url: z.string() });
const changeBody = z.strictObject({
  slug: z.string().refine(isSlug).optional(),
  on: z.boolean().optional(),
  deleted: z.boolean().optional(),
});

export const api = new Hono<App>();
api.use(bodyLimit({ maxSize: 10_000 }));

/** Loading the list is also how a visitor arrives for the first time. */
api.get('/links', limit('READS'), async (c) => {
  const known = ownerOf(c);
  const links = known ? await linksOf(c.env.DB, known) : await plantSamples(c.env.DB, welcome(c));
  c.header('Cache-Control', 'no-store');
  return c.json({ hour: thisHour(), links: links.map(toShared) } satisfies LinkList);
});

api.use(visitorsOnly);

api.get('/live', (c) => {
  if (c.req.header('upgrade') !== 'websocket') return c.body(null, 426);
  return c.env.LIVE.getByName(c.get('owner')).fetch(c.req.raw);
});

api.post('/links', limit('CREATES'), async (c) => {
  const body = newBody.safeParse(await c.req.json().catch(() => null));
  const url = body.success && readUrl(body.data.url);
  if (!url) return c.json({ problem: 'That isn’t a web address' }, 400);
  if (new URL(url).host === new URL(c.req.url).host) return c.json({ problem: 'That link is already short' }, 400);
  return c.json(toShared(await createLink(c.env.DB, c.get('owner'), url)), 201);
});

api.patch('/links/:id', limit('CHANGES'), async (c) => {
  const body = changeBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ problem: 'That name won’t work' }, 400);
  const link = await changeLink(c.env.DB, c.get('owner'), c.req.param('id'), body.data);
  if (!link) return c.body(null, 404);
  if (link === 'taken') return c.json({ problem: 'That name is taken' }, 409);
  return c.json(toShared(link));
});

/** A made-up visitor, for sample links only. It is counted exactly like a real one. */
api.post('/links/:id/demo', limit('DEMOS'), async (c) => {
  const place = PLACES[Math.floor(Math.random() * PLACES.length)];
  await countClick(c, { id: c.req.param('id'), owner: c.get('owner') }, place);
  return c.body(null, 204);
});
