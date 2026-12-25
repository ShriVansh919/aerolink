import type { AddressInfo } from 'node:net';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Link as SharedLink, LiveClick } from '../shared/rules.ts';
import { createApp, onError } from './app.ts';
import { Link } from './links.ts';
import { watchClicks } from './live.ts';

const app = createApp().use(onError);
const PERSON = 'Mozilla/5.0 (X11; Linux x86_64) Chrome/140';
let db: MongoMemoryReplSet;
let stream: ReturnType<typeof watchClicks>;

beforeAll(async () => {
  db = await MongoMemoryReplSet.create();
  await mongoose.connect(db.getUri('test'));
  await Link.init();
  stream = watchClicks();
});

afterAll(async () => {
  await stream.close();
  await mongoose.disconnect();
  await db.stop();
});

/** Someone with their own cookie, like a browser. */
async function arrive() {
  const me = request.agent(app);
  const { body, headers } = await me.get('/api/links').expect(200);
  return { me, links: body.links as SharedLink[], cookie: headers['set-cookie'][0].split(';')[0] };
}

const open = (slug: string, agent = PERSON) => request(app).get(`/${slug}`).set('User-Agent', agent);

async function make(me: Awaited<ReturnType<typeof arrive>>['me'], url = 'https://example.com/long') {
  return (await me.post('/api/links').send({ url }).expect(201)).body as SharedLink;
}

test('a new visitor starts with five sample links, and keeps them', async () => {
  const { me, links } = await arrive();
  expect(links).toHaveLength(5);
  expect(links.every((l) => l.sample && l.hours.length === 720 && l.clicks > 0)).toBe(true);
  const again = await me.get('/api/links');
  expect(again.body.links.map((l: SharedLink) => l.id)).toEqual(links.map((l) => l.id));
});

test('a short link opens the long one and counts the visit', async () => {
  const { me } = await arrive();
  const link = await make(me, 'example.com/long?a=1');
  await open(link.slug).expect(302).expect('Location', 'https://example.com/long?a=1');
  const [first] = (await me.get('/api/links')).body.links as SharedLink[];
  expect([first.id, first.clicks, first.hours.at(-1)]).toEqual([link.id, 1, 1]);
});

test('link preview robots are sent on but not counted', async () => {
  const { me } = await arrive();
  const link = await make(me);
  await open(link.slug, 'WhatsApp/2.23').expect(302);
  await open(link.slug, 'Slackbot-LinkExpanding 1.0').expect(302);
  expect((await me.get('/api/links')).body.links[0].clicks).toBe(0);
});

test.each([
  ['nothing', ''],
  ['plain text', 'nonsense'],
  ['a script', 'javascript:alert(1)'],
  ['a file server', 'ftp://example.com/a'],
  ['a huge address', `example.com/${'a'.repeat(3000)}`],
])(
  'refuses to shorten %s',
  async (_name, url) => {
    const { me } = await arrive();
    await me.post('/api/links').send({ url }).expect(400);
  },
);

test('a link can be renamed, but not to a name that is taken or reserved', async () => {
  const { me } = await arrive();
  const [a, b] = [await make(me), await make(me)];
  await me.patch(`/api/links/${a.id}`).send({ slug: 'my-silk' }).expect(200);
  await open('my-silk').expect(302);
  await open(a.slug).expect(404);
  await me.patch(`/api/links/${b.id}`).send({ slug: 'my-silk' }).expect(409);
  await me.patch(`/api/links/${b.id}`).send({ slug: 'dashboard' }).expect(400);
});

test('a link that is off goes nowhere until it is back on', async () => {
  const { me } = await arrive();
  const link = await make(me);
  await me.patch(`/api/links/${link.id}`).send({ on: false }).expect(200);
  await open(link.slug).expect(404);
  await me.patch(`/api/links/${link.id}`).send({ on: true }).expect(200);
  await open(link.slug).expect(302);
});

test('a deleted link stops working, and Undo brings it back', async () => {
  const { me } = await arrive();
  const link = await make(me);
  await me.patch(`/api/links/${link.id}`).send({ deleted: true }).expect(200);
  await open(link.slug).expect(404);
  expect((await me.get('/api/links')).body.links).toHaveLength(5);
  await me.patch(`/api/links/${link.id}`).send({ deleted: false }).expect(200);
  await open(link.slug).expect(302);
});

test('nobody can touch another visitor’s links', async () => {
  const [mine, theirs] = [await arrive(), await arrive()];
  const id = mine.links[0].id;
  await theirs.me.patch(`/api/links/${id}`).send({ on: false }).expect(404);
  await theirs.me.post(`/api/links/${id}/demo`).expect(204);
  const [first] = (await mine.me.get('/api/links')).body.links as SharedLink[];
  expect([first.on, first.clicks]).toEqual([true, mine.links[0].clicks]);
  await request(app).post('/api/links').send({ url: 'https://example.com' }).expect(401);
});

test('demo clicks only land on sample links', async () => {
  const { me, links } = await arrive();
  const real = await make(me);
  await me.post(`/api/links/${links[0].id}/demo`).expect(204);
  await me.post(`/api/links/${real.id}/demo`).expect(204);
  const after = (await me.get('/api/links')).body.links as SharedLink[];
  expect(after.find((l) => l.id === links[0].id)?.clicks).toBe(links[0].clicks + 1);
  expect(after.find((l) => l.id === real.id)?.clicks).toBe(0);
});

test('unexpected fields and operators are refused', async () => {
  const { me, links } = await arrive();
  await me.patch(`/api/links/${links[0].id}`).send({ owner: 'me' }).expect(400);
  await me.patch(`/api/links/${links[0].id}`).send({ slug: { $ne: '' } }).expect(400);
  await me.post('/api/links').send({ url: { $gt: '' } }).expect(400);
});

test('an open page hears about a click as it happens, and only its own', async () => {
  const [mine, theirs] = [await arrive(), await arrive()];
  const server = app.listen(0);
  try {
    const { port } = server.address() as AddressInfo;
    const live = await fetch(`http://localhost:${port}/api/live`, { headers: { cookie: mine.cookie } });
    expect(live.status).toBe(200);
    const reader = live.body!.pipeThrough(new TextDecoderStream()).getReader();
    await open(theirs.links[0].slug).expect(302);
    await open(mine.links[0].slug, 'Mozilla/5.0 (iPhone) Mobile').expect(302);
    let heard = '';
    while (!heard.includes('data:')) {
      const { done, value } = await reader.read();
      if (done) break;
      heard += value;
    }
    const click = JSON.parse(heard.slice(heard.indexOf('data:') + 5)) as LiveClick;
    expect([click.link, click.from]).toEqual([mine.links[0].id, 'A phone']);
    await reader.cancel();
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
