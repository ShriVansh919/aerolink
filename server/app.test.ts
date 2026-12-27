import { env as bindings, exports } from 'cloudflare:workers';
import { beforeAll, expect, test } from 'vitest';
import schema from '../migrations/0001_links.sql?raw';
import { HOUR, type Link, type LinkList, type LiveClick } from '../shared/rules.ts';
import type { Env } from './env.ts';
import { clearOld } from './links.ts';

const { DB } = bindings as Env;
const worker = (exports as unknown as { default: Fetcher }).default;
const PERSON = 'Mozilla/5.0 (X11; Linux x86_64) Chrome/140';

beforeAll(async () => {
  const statements = schema.replace(/--.*/g, '').split(';').filter((s) => s.trim());
  await DB.batch(statements.map((s) => DB.prepare(s)));
});

type Options = { body?: unknown; headers?: Record<string, string> };
const send = (method: string, path: string, { body, headers }: Options = {}) =>
  worker.fetch(`https://aero.test${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });

/** Someone with their own cookie and address, like a browser. */
async function arrive() {
  const from = { 'cf-connecting-ip': crypto.randomUUID() };
  const first = await send('GET', '/api/links', { headers: from });
  expect(first.status).toBe(200);
  const headers = { ...from, cookie: first.headers.get('set-cookie')!.split(';')[0] };
  const ask = (method: string, path: string, body?: unknown) => send(method, `/api${path}`, { body, headers });
  const list = async () => (await (await ask('GET', '/links')).json<LinkList>()).links;
  const make = async (url = 'https://example.com/long') => {
    const made = await ask('POST', '/links', { url });
    expect(made.status).toBe(201);
    return made.json<Link>();
  };
  const change = async (link: Link, body: unknown) => (await ask('PATCH', `/links/${link.id}`, body)).status;
  return { headers, ask, list, make, change, links: (await first.json<LinkList>()).links };
}

const open = (slug: string, agent = PERSON, method = 'GET') => send(method, `/${slug}`, { headers: { 'user-agent': agent } });
const status = async (slug: string) => (await open(slug)).status;

test('a new visitor starts with five sample links, and keeps them', async () => {
  const { links, list } = await arrive();
  expect(links).toHaveLength(5);
  expect(links.every((l) => l.sample && l.hours.length === 720 && l.clicks > 0)).toBe(true);
  expect(await list()).toEqual(links);
});

test('many visitors can arrive at once', async () => {
  const all = await Promise.all(Array.from({ length: 12 }, arrive));
  expect(new Set(all.flatMap(({ links }) => links.map((l) => l.slug))).size).toBe(60);
});

test('a short link opens the long one and counts the visit', async () => {
  const { list, make } = await arrive();
  const link = await make('example.com/long?a=1');
  const answer = await open(link.slug.toUpperCase());
  expect([answer.status, answer.headers.get('location')]).toEqual([302, 'https://example.com/long?a=1']);
  const [first] = await list();
  expect([first.id, first.clicks, first.hours.at(-1)]).toEqual([link.id, 1, 1]);
});

test('clicks that land together are all counted', async () => {
  const { list, make } = await arrive();
  const link = await make();
  await Promise.all(Array.from({ length: 25 }, () => open(link.slug)));
  const [first] = await list();
  expect([first.clicks, first.hours.reduce((a, b) => a + b)]).toEqual([25, 25]);
});

test('link preview robots are sent on but not counted', async () => {
  const { list, make } = await arrive();
  const link = await make();
  expect((await open(link.slug, 'WhatsApp/2.23')).status).toBe(302);
  expect((await open(link.slug, 'Slackbot-LinkExpanding 1.0')).status).toBe(302);
  expect((await open(link.slug, PERSON, 'HEAD')).status).toBe(302);
  expect((await list())[0].clicks).toBe(0);
});

test.each([
  ['nothing', ''],
  ['plain text', 'nonsense'],
  ['a script', 'javascript:alert(1)'],
  ['a file server', 'ftp://example.com/a'],
  ['a huge address', `example.com/${'a'.repeat(3000)}`],
  ['our own links', 'https://aero.test/loom'],
])('refuses to shorten %s', async (_name, url) => {
  const { ask } = await arrive();
  expect((await ask('POST', '/links', { url })).status).toBe(400);
});

test('a link can be renamed, but not to a name that is taken or reserved', async () => {
  const { make, change } = await arrive();
  const [a, b] = [await make(), await make()];
  expect(await change(a, { slug: 'my-silk' })).toBe(200);
  expect(await status('my-silk')).toBe(302);
  expect(await status(a.slug)).toBe(404);
  expect(await change(b, { slug: 'my-silk' })).toBe(409);
  expect(await change(b, { slug: 'dashboard' })).toBe(400);
});

test('a link that is off goes nowhere until it is back on', async () => {
  const { make, change } = await arrive();
  const link = await make();
  expect(await change(link, { on: false })).toBe(200);
  expect(await status(link.slug)).toBe(404);
  expect(await change(link, { on: true })).toBe(200);
  expect(await status(link.slug)).toBe(302);
});

test('a deleted link stops working, and Undo brings it back', async () => {
  const { list, make, change } = await arrive();
  const link = await make();
  expect(await change(link, { deleted: true })).toBe(200);
  expect(await status(link.slug)).toBe(404);
  expect(await list()).toHaveLength(5);
  expect(await change(link, { deleted: false })).toBe(200);
  expect(await status(link.slug)).toBe(302);
});

test('the hourly clear-out only takes old links', async () => {
  const { list, make, change } = await arrive();
  const [old, fresh, kept] = [await make(), await make(), await make()];
  await change(old, { deleted: true });
  await change(fresh, { deleted: true });
  await DB.prepare('UPDATE links SET deleted_at = deleted_at - ? WHERE id = ?').bind(2 * HOUR, old.id).run();
  await clearOld(DB);
  expect(await change(old, { deleted: false })).toBe(404);
  expect(await change(fresh, { deleted: false })).toBe(200);
  expect((await list()).map((l) => l.id)).toContain(kept.id);
  expect(await list()).toHaveLength(7);
});

test('nobody can touch another visitor’s links', async () => {
  const [mine, theirs] = [await arrive(), await arrive()];
  const [link] = mine.links;
  expect(await theirs.change(link, { on: false })).toBe(404);
  expect((await theirs.ask('POST', `/links/${link.id}/demo`)).status).toBe(204);
  const [first] = await mine.list();
  expect([first.on, first.clicks]).toEqual([true, link.clicks]);
  expect((await send('POST', '/api/links', { body: { url: 'https://example.com' } })).status).toBe(401);
});

test('another website cannot act for a visitor', async () => {
  const { headers } = await arrive();
  const answer = await send('POST', '/api/links', { body: { url: 'https://example.com' }, headers: { ...headers, 'sec-fetch-site': 'cross-site' } });
  expect(answer.status).toBe(403);
});

test('demo clicks only land on sample links', async () => {
  const { ask, list, make, links } = await arrive();
  const real = await make();
  expect((await ask('POST', `/links/${links[0].id}/demo`)).status).toBe(204);
  expect((await ask('POST', `/links/${real.id}/demo`)).status).toBe(204);
  const after = await list();
  expect(after.find((l) => l.id === links[0].id)?.clicks).toBe(links[0].clicks + 1);
  expect(after.find((l) => l.id === real.id)?.clicks).toBe(0);
});

test('unexpected fields and shapes are refused', async () => {
  const { ask, change, links } = await arrive();
  expect(await change(links[0], { owner: 'me' })).toBe(400);
  expect(await change(links[0], { slug: { $ne: '' } })).toBe(400);
  expect((await ask('POST', '/links', { url: { $gt: '' } })).status).toBe(400);
  expect((await ask('POST', '/links')).status).toBe(400);
});

test('too many new links in a minute are turned away', async () => {
  const { ask } = await arrive();
  const answers = await Promise.all(Array.from({ length: 25 }, () => ask('POST', '/links', { url: 'example.com' })));
  expect(answers.filter((a) => a.status === 429)).toHaveLength(5);
});

test('an open page hears about a click as it happens, and only its own', async () => {
  const [mine, theirs] = [await arrive(), await arrive()];
  const live = await send('GET', '/api/live', { headers: { ...mine.headers, upgrade: 'websocket' } });
  expect(live.status).toBe(101);
  const page = live.webSocket!;
  const heard = new Promise<LiveClick>((resolve) => page.addEventListener('message', ({ data }) => resolve(JSON.parse(data as string))));
  page.accept();
  expect(await status(theirs.links[0].slug)).toBe(302);
  await open(mine.links[0].slug, 'Mozilla/5.0 (iPhone) Mobile');
  const click = await heard;
  expect([click.link, click.from]).toEqual([mine.links[0].id, 'A phone']);
  page.close();
});
