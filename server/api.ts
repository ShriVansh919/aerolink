import { json, Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { isSlug, readUrl, type LinkList } from '../shared/rules.ts';
import { changeLink, countClick, createLink, linksOf, plantSamples, thisHour, toShared, type Change } from './links.ts';
import { follow } from './live.ts';
import { ownerOf, visitorsOnly, welcome } from './visitor.ts';

const PLACES = ['Lisbon', 'Osaka', 'Nairobi', 'Montreal', 'Pune', 'Oslo', 'Lima', 'Seoul', 'Naples', 'Accra'];

const limit = (max: number) =>
  rateLimit({ windowMs: 60_000, limit: max, legacyHeaders: false, message: { problem: 'Too fast. Wait a minute' } });

const changeBody = z.strictObject({
  slug: z.string().refine(isSlug).optional(),
  on: z.boolean().optional(),
  deleted: z.boolean().optional(),
});

export const api = Router();
api.use(json({ limit: '10kb' }));

/** Loading the list is also how a visitor arrives for the first time. */
api.get('/links', limit(60), async (req, res) => {
  const known = ownerOf(req);
  if (!known) await plantSamples((res.locals.owner = welcome(req, res)));
  const links = await linksOf(known ?? res.locals.owner);
  res.json({ hour: thisHour(), links: links.map(toShared) } satisfies LinkList);
});

api.use(visitorsOnly);

api.get('/live', (_req, res) => follow(res.locals.owner, res));

api.post('/links', limit(20), async (req, res) => {
  const url = readUrl(String(req.body?.url ?? ''));
  if (!url) return void res.status(400).json({ problem: 'That isn’t a web address' });
  if (new URL(url).host === req.get('host')) return void res.status(400).json({ problem: 'That link is already short' });
  res.status(201).json(toShared(await createLink(res.locals.owner, url)));
});

api.param('id', (_req, res, next, id) => (isValidObjectId(id) ? next() : void res.sendStatus(404)));

api.patch<{ id: string }>('/links/:id', limit(120), async (req, res) => {
  const body = changeBody.safeParse(req.body);
  if (!body.success) return void res.status(400).json({ problem: 'That name won’t work' });
  const link = await changeLink(res.locals.owner, req.params.id, body.data as Change);
  if (!link) return void res.sendStatus(404);
  if (link === 'taken') return void res.status(409).json({ problem: 'That name is taken' });
  res.json(toShared(link));
});

/** A made-up visitor, for sample links only. It is counted exactly like a real one. */
api.post<{ id: string }>('/links/:id/demo', limit(90), async (req, res) => {
  const place = PLACES[Math.floor(Math.random() * PLACES.length)];
  await countClick({ _id: req.params.id, owner: res.locals.owner, sample: true }, place);
  res.sendStatus(204);
});
