import { mkdtempSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { expect, test } from 'vitest';
import { GUEST_LINKS, HOUR, type Account, type Health, type Link, type LinkList, type News, type Seen, type Visit } from '../shared/rules.ts';
import { createApp } from './app.ts';
import { openDatabase, type Config } from './config.ts';
import { clearOld } from './links.ts';

const PERSON = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140 Safari/537.36';
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0) Mobile Safari/604';
const config: Config = {
  origin: 'https://aero.test',
  frontKey: 'front-key',
  secret: 'secret',
  adminEmail: 'boss@example.com',
  google: { id: 'client', secret: 'hush' },
  ownSites: ['mine.example'],
};

type Options = { body?: unknown; headers?: Record<string, string>; raw?: string };
let addresses = 0;

function world(keys = config.google) {
  const db = openDatabase(':memory:');
  const heard: [string, News][] = [];
  const health = () => ({ since: 1, memory: [1, 2], storage: [1, 2], busy: 0, cores: 2, database: 1, copied: null }) as Health;
  /** What Google will say about the next person to sign in. */
  const google = { claims: {} as Record<string, unknown>, sent: new URLSearchParams() };
  const askGoogle = (async (_url: string, init: RequestInit) => {
    google.sent = init.body as URLSearchParams;
    return Response.json({ id_token: `x.${Buffer.from(JSON.stringify(google.claims)).toString('base64url')}.x` });
  }) as unknown as typeof fetch;
  const app = createApp({ db, config: { ...config, google: keys }, tell: (owner, news) => heard.push([owner, news]), health, askGoogle });
  const send = async (method: string, path: string, { body, headers, raw }: Options = {}) =>
    app.request(`https://aero.test${path}`, { method, headers: { 'x-front-key': 'front-key', ...headers }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
  const from = (place: object) => ({ 'x-place': encodeURIComponent(JSON.stringify(place)) });
  const open = (slug: string, { agent = PERSON, method = 'GET', place = { ip: '1.1.1.1' }, headers = {} }: { agent?: string; method?: string; place?: object; headers?: Record<string, string> } = {}) =>
    send(method, `/${slug}`, { headers: { 'user-agent': agent, 'sec-fetch-mode': 'navigate', ...from(place), ...headers } });
  const status = async (slug: string) => (await open(slug)).status;

  async function person(headers: Record<string, string>) {
    const ask = (method: string, path: string, body?: unknown, more = {}) => send(method, `/api${path}`, { body, headers: { ...headers, ...more } });
    const all = async () => (await (await ask('GET', '/links')).json()) as LinkList;
    const make = async (url = 'https://example.com/long') => {
      const made = await ask('POST', '/links', { url });
      expect(made.status).toBe(201);
      return (await made.json()) as Link;
    };
    const change = async (link: Link, body: unknown) => (await ask('PATCH', `/links/${link.id}`, body)).status;
    const seen = async () => (await (await ask('GET', '/admin/visits')).json()) as Seen;
    return { headers, ask, all, list: async () => (await all()).links, make, change, seen, visits: async () => (await seen()).visits };
  }
  const address = () => from({ ip: `10.0.0.${++addresses}` });
  async function visitor() {
    const at = address();
    const first = await send('GET', '/api/links', { headers: at });
    return person({ ...at, cookie: first.headers.get('set-cookie')!.split(';')[0] });
  }
  async function signIn(email: string, claims = {}) {
    const at = address();
    const start = await send('GET', '/api/auth/google', { headers: at });
    const to = new URL(start.headers.get('location')!);
    google.claims = { aud: 'client', iss: 'https://accounts.google.com', exp: Date.now() / 1000 + 600, sub: `id-${email}`, email, email_verified: true, name: 'Someone', ...claims };
    const back = await send('GET', `/api/auth/callback?code=abc&state=${to.searchParams.get('state')}`, { headers: { ...at, cookie: start.headers.get('set-cookie')!.split(';')[0] } });
    const session = back.headers.getSetCookie().find((c) => c.startsWith('session='))?.split(';')[0];
    return { to, back, landed: back.headers.get('location'), ...(await person({ ...at, cookie: session ?? '' })) };
  }
  return { db, heard, google, send, open, status, visitor, signIn, from };
}

test('the front door can copy the admin’s live links, and nobody else can', async () => {
  const { signIn, send } = world();
  const [boss, guest] = [await signIn('boss@example.com'), await signIn('guest@example.com')];
  const [on, off] = [await boss.make('https://a.example/'), await boss.make()];
  await guest.make();
  await boss.change(off, { on: false });
  expect(await (await send('GET', '/spare', { headers: { 'x-front-job': 'spare' } })).json()).toEqual({ [on.slug]: 'https://a.example/' });
  expect((await send('GET', '/spare')).status).toBe(404);
});

test('until Google is set up, visitors can make links that end after a month', async () => {
  const { visitor } = world({ id: '', secret: '' });
  const me = await visitor();
  expect((await me.make()).expires).toBeGreaterThan(Date.now() + 29 * 24 * HOUR);
  expect((await me.all()).canSignIn).toBe(false);
});

test('nobody gets in around the front door', async () => {
  const { send } = world();
  expect((await send('GET', '/api/links', { headers: { 'x-front-key': 'nope' } })).status).toBe(403);
  expect((await send('GET', '/', { headers: { 'x-front-key': '' } })).status).toBe(403);
  expect((await send('GET', '/health', { headers: { 'x-front-key': '' } })).status).toBe(200);
});

test('someone new gets five sample links and keeps them, but has to sign in to make one', async () => {
  const { visitor } = world();
  const me = await visitor();
  const { links, me: who, canSignIn } = await me.all();
  expect([links.length, who, canSignIn]).toEqual([5, null, true]);
  expect(links.every((l) => l.sample && l.hours.length === 720 && l.clicks > 0)).toBe(true);
  expect(await me.list()).toEqual(links);
  expect((await me.ask('POST', '/links', { url: 'example.com' })).status).toBe(401);
});

test('many visitors can arrive at once', async () => {
  const { visitor } = world();
  const lists = await Promise.all(Array.from({ length: 12 }, async () => (await visitor()).list()));
  expect(new Set(lists.flat().map((l) => l.slug)).size).toBe(60);
});

test('signing in with Google uses PKCE and lands on the right page', async () => {
  const { signIn, google } = world();
  const guest = await signIn('guest@example.com');
  expect(guest.landed).toBe('/dashboard');
  expect(guest.to.searchParams.get('code_challenge_method')).toBe('S256');
  expect(google.sent.get('code_verifier')).toHaveLength(43);
  expect((await guest.all()).me).toEqual({ name: 'Someone', email: 'guest@example.com', admin: false });
  const boss = await signIn('Boss@Example.com');
  expect(boss.landed).toBe('/dashboard');
  expect((await boss.all()).me?.admin).toBe(true);
  await boss.ask('POST', '/auth/out');
  expect((await boss.ask('GET', '/admin/visits')).status).toBe(404);
});

test.each([
  ['an unverified email', { email_verified: false }],
  ['another app', { aud: 'someone-else' }],
  ['another issuer', { iss: 'https://evil.example' }],
  ['an old token', { exp: 1 }],
])('refuses a sign-in with %s', async (_name, claims) => {
  const { signIn } = world();
  const tried = await signIn('boss@example.com', claims);
  expect([tried.landed, tried.back.headers.getSetCookie().some((c) => c.startsWith('session='))]).toEqual(['/?signin=failed', false]);
});

test('a sign-in that this browser did not start is refused', async () => {
  const { send } = world();
  const back = await send('GET', '/api/auth/callback?code=abc&state=made-up');
  expect(back.headers.get('location')).toBe('/?signin=failed');
});

test('guests have a limit and their links end after a month; the admin has neither', async () => {
  const { signIn, status, db } = world();
  const guest = await signIn('guest@example.com');
  const links: Link[] = [];
  for (let i = 0; i < GUEST_LINKS; i++) links.push(await guest.make());
  const days = (links[0].expires! - Date.now()) / HOUR / 24;
  expect(Math.round(days)).toBe(30);
  expect((await guest.ask('POST', '/links', { url: 'example.com' })).status).toBe(403);
  // Deleting makes room, but Undo can't go past the limit.
  await guest.change(links[0], { deleted: true });
  await guest.make();
  expect(await guest.change(links[0], { deleted: false })).toBe(403);

  const boss = await signIn('boss@example.com');
  const made = [];
  for (let i = 0; i < GUEST_LINKS + 2; i++) made.push(await boss.make());
  expect(made.every((l) => l.expires === null)).toBe(true);

  expect(await status(links[1].slug)).toBe(302);
  db.prepare('UPDATE links SET expires_at = ? WHERE id = ?').run(Date.now() - 1, links[1].id);
  expect(await status(links[1].slug)).toBe(404);
  clearOld(db);
  expect((await guest.list()).some((l) => l.id === links[1].id)).toBe(false);
});

test('a short link opens the long one and counts every visit', async () => {
  const { signIn, open } = world();
  const me = await signIn('guest@example.com');
  const link = await me.make('example.com/long?a=1');
  const answer = await open(link.slug.toUpperCase());
  expect([answer.status, answer.headers.get('location')]).toEqual([302, 'https://example.com/long?a=1']);
  await Promise.all(Array.from({ length: 24 }, () => open(link.slug)));
  const [first] = await me.list();
  expect([first.clicks, first.hours.at(-1)]).toEqual([25, 25]);
});

test('the admin sees who visited: address, place, device, language and source', async () => {
  const { signIn, open, heard } = world();
  const boss = await signIn('boss@example.com');
  const link = await boss.make('https://example.com/');
  const pune = { ip: '9.9.9.9', country: 'IN', region: 'Maharashtra', city: 'Pune', network: 'Jio', lat: '18.52', lon: '73.86', zone: 'Asia/Kolkata' };
  await open(link.slug, { agent: PHONE, place: pune, headers: { referer: 'https://www.linkedin.com/feed', 'accept-language': 'en-IN,en;q=0.9' } });
  await open(link.slug, { place: { ip: '8.8.8.8', country: 'US' } });
  const [second, visit] = await boss.visits();
  expect(visit).toMatchObject({
    link: link.id, robot: 0, ip: '9.9.9.9', country: 'India', region: 'Maharashtra', city: 'Pune', network: 'Jio', lat: 18.52, lon: 73.86, zone: 'Asia/Kolkata', language: 'en-IN', device: 'Phone', system: 'iOS', came_from: 'linkedin.com', stayed: null, pages: null,
  });
  expect(second).toMatchObject({ country: 'United States', city: null, lat: null, language: null });
  expect(heard.filter(([, news]) => 'visit' in news)).toHaveLength(2);
});

test('a person stays the same person when their browser updates or their IPv6 address changes', async () => {
  const { signIn, open } = world();
  const boss = await signIn('boss@example.com');
  const { slug } = await boss.make();
  await open(slug, { place: { ip: '2001:db8:1a:2b:1111:2222:3333:4444' } });
  await open(slug, { place: { ip: '2001:db8:1a:2b:aaaa:bbbb:cccc:dddd' }, agent: PERSON.replace('140', '141.0') });
  await open(slug, { place: { ip: '2001:db8:1a:2b:aaaa:bbbb:cccc:dddd' }, agent: PHONE });
  expect(new Set((await boss.visits()).map((v) => v.person)).size).toBe(2);
});

test('robots are noted apart, and the admin’s own clicks are not visits', async () => {
  const { signIn, open } = world();
  const boss = await signIn('boss@example.com');
  const link = await boss.make('https://mine.example/');
  expect((await open(link.slug, { agent: 'LinkedInBot/1.0' })).headers.get('location')).toBe('https://mine.example/');
  expect((await open(link.slug, { agent: 'WhatsApp/2.23' })).status).toBe(302);
  expect((await open(link.slug, { agent: 'Mozilla/5.0' })).status).toBe(302);
  expect((await open(link.slug, { method: 'HEAD' })).status).toBe(302);
  await open(link.slug, { headers: { cookie: boss.headers.cookie } });
  expect((await boss.visits()).map((v) => v.robot)).toEqual([1, 1, 1]);
  expect((await boss.list())[0].clicks).toBe(0);
});

test('a visit that looks like a link checker counts once it does something', async () => {
  const { signIn, open, send } = world();
  const boss = await signIn('boss@example.com');
  const { slug } = await boss.make('https://mine.example/');
  const office = { ip: '4.4.4.4', network: 'Microsoft Corporation' };
  const v = new URL((await open(slug, { place: office })).headers.get('location')!).searchParams.get('av')!;
  await open(slug, { headers: { 'sec-fetch-mode': '' } });
  await open(slug, { place: { ip: '5.5.5.5', network: 'Google Fiber Inc.' } });
  const robots = async () => (await boss.visits()).map((visit) => visit.robot).reverse();
  expect(await robots()).toEqual([2, 2, 0]);
  await send('POST', '/api/stay', { body: { v, stayed: 9000, acts: 0 } });
  expect(await robots()).toEqual([2, 2, 0]);
  await send('POST', '/api/stay', { body: { v, stayed: 12_000, acts: 2 } });
  expect(await robots()).toEqual([0, 2, 0]);
});

test('visits to the admin’s own sites say how they went', async () => {
  const { signIn, open, send, heard } = world();
  const boss = await signIn('boss@example.com');
  const [own, other] = [await boss.make('https://mine.example/?a=1'), await boss.make('https://example.com/')];
  expect((await open(other.slug)).headers.get('location')).toBe('https://example.com/');
  const to = new URL((await open(own.slug)).headers.get('location')!);
  const v = to.searchParams.get('av')!;
  expect([to.searchParams.get('a'), v.length]).toEqual(['1', 12]);
  const stay = (body: unknown) => send('POST', '/api/stay', { body, headers: { 'sec-fetch-site': 'cross-site', 'content-type': 'text/plain' } });
  expect((await stay({ v, stayed: 42_000, acts: 7, depth: 60, pages: ['/', '/resume', '/#work'], screen: '1440x900', here: true })).status).toBe(204);
  const visit = async () => (await boss.visits()).find((seen) => seen.id === v)!;
  expect((await visit()).until).toBeGreaterThan(Date.now() + 10_000);
  // Older news arriving late changes nothing, and neither does a made-up visit or nonsense.
  await stay({ v, stayed: 1000, acts: 1, here: false });
  await stay({ v: 'x'.repeat(12), stayed: 5, acts: 1 });
  await stay({ v, stayed: 'long' });
  await stay({ v, stayed: 90_000, acts: 9, pages: ['/b/secret-board'] });
  expect(await visit()).toMatchObject({ stayed: 42_000, acts: 7, depth: 60, pages: ['/', '/resume', '/#work'], screen: '1440x900' });
  expect((await visit()).until).toBeLessThanOrEqual(Date.now());
  expect(heard.map(([, news]) => 'visit' in news && news.visit).filter((heard): heard is Visit => !!heard && heard.id === v).map((heard) => heard.stayed)).toEqual([null, 42_000, 42_000]);
});

test('people see where visitors to their own links came from, and nothing more', async () => {
  const { signIn, open, heard } = world();
  const [boss, guest, other] = [await signIn('boss@example.com'), await signIn('guest@example.com'), await signIn('other@example.com')];
  const link = await guest.make();
  await open(link.slug, { agent: PHONE, place: { ip: '9.9.9.9', country: 'IN', region: 'Maharashtra', city: 'Pune', network: 'Jio', lat: '18.52', lon: '73.86' } });
  await open(link.slug, { place: { ip: '8.8.8.8', country: 'SG', city: 'Singapore' } });
  await open(link.slug, { agent: 'LinkedInBot/1.0' });
  const { openings } = await guest.all();
  expect(openings.map(({ id: _id, at: _at, ...seen }) => seen)).toEqual([
    { link: link.id, ip: '8.8.8.8', town: 'Singapore', stayed: null },
    { link: link.id, ip: '9.9.9.9', town: 'Pune, India', stayed: null },
  ]);
  expect(heard.flatMap(([, news]) => ('opening' in news ? [news.opening] : []))).toEqual(openings.toReversed());
  expect(new Set(heard.map(([owner]) => owner)).size).toBe(1);
  expect([(await other.all()).openings, await boss.visits(), (await boss.all()).openings]).toEqual([[], [], []]);
  for (const path of ['visits', 'accounts', 'server']) expect((await guest.ask('GET', `/admin/${path}`)).status).toBe(404);
  expect((await guest.ask('PATCH', '/admin/people/abc', { name: 'Me' })).status).toBe(404);
});

test('a page that runs t.js says how long visits to someone’s link lasted', async () => {
  const { signIn, open, send, heard } = world();
  const guest = await signIn('guest@example.com');
  const link = await guest.make('https://shop.example/?a=1');
  expect((await open(link.slug)).headers.get('location')).toBe('https://shop.example/?a=1');
  expect(await guest.change(link, { timed: true })).toBe(200);
  const v = new URL((await open(link.slug)).headers.get('location')!).searchParams.get('av')!;
  for (const stayed of [42_000, 1000]) await send('POST', '/api/stay', { body: { v, stayed, acts: 3, depth: 50, pages: ['/'], screen: '1440x900' }, headers: { 'sec-fetch-site': 'cross-site' } });
  const [timed, before] = (await guest.all()).openings;
  expect([timed.id, timed.stayed, before.stayed]).toEqual([v, 42_000, null]);
  expect(heard.at(-1)).toEqual([heard[0][0], { opening: timed }]);
});

test('the trial has a made-up visitor for every click of the day, and no address but your own', async () => {
  const { visitor, open } = world();
  const me = await visitor();
  const { links, openings } = await me.all();
  const [link] = links;
  const today = link.hours.slice(-24).reduce((a, b) => a + b, 0);
  const seen = openings.filter((o) => o.link === link.id);
  expect(seen).toHaveLength(Math.min(today, 100));
  expect(seen.every((o) => o.ip!.startsWith('203.0.113.') && o.stayed! > 0 && o.at <= Date.now())).toBe(true);
  await me.ask('POST', `/links/${link.id}/demo`);
  await open(link.slug, { place: { ip: '7.7.7.7', city: 'Oslo', country: 'NO' } });
  await open(link.slug, { place: { ip: '6.6.6.6' }, headers: { cookie: me.headers.cookie } });
  const now = (await me.all()).openings;
  expect(now.slice(0, 2).map((o) => [o.ip, o.town])).toEqual([['6.6.6.6', null], [null, 'Oslo, Norway']]);
  expect(now[2].ip).toMatch(/^203\.0\.113\./);
});

test('only the newest 100 visits to a link are listed, and kept', async () => {
  const { signIn, open, db } = world();
  const guest = await signIn('guest@example.com');
  const [busy, quiet] = [await guest.make(), await guest.make()];
  await open(quiet.slug);
  for (let i = 1; i <= 105; i++) await open(busy.slug, { place: { ip: `1.1.1.${i}` } });
  const { openings } = await guest.all();
  expect([openings.length, openings[0].ip, openings[99].ip, openings[100].link]).toEqual([101, '1.1.1.105', '1.1.1.6', quiet.id]);
  clearOld(db);
  expect(db.prepare('SELECT count(*) n FROM openings').get()).toEqual({ n: 101 });
  expect((await guest.list()).find((l) => l.id === busy.id)?.clicks).toBe(105);
});

test('the admin can name someone, or leave them out', async () => {
  const { signIn } = world();
  const boss = await signIn('boss@example.com');
  const say = async (body: unknown) => (await boss.ask('PATCH', '/admin/people/abc', body)).status;
  expect([await say({ name: ' Asha ' }), await say({ counted: false }), await say({ name: 5 })]).toEqual([204, 204, 400]);
  expect((await boss.seen()).people).toEqual([{ person: 'abc', name: 'Asha', counted: false }]);
  await say({ name: '' });
  expect((await boss.seen()).people).toEqual([{ person: 'abc', name: null, counted: false }]);
});

test('addresses are wiped after 90 days, and the visit stays', async () => {
  const { signIn, open, db } = world();
  const boss = await signIn('boss@example.com');
  await open((await boss.make()).slug);
  db.prepare('UPDATE visits SET at = at - ?').run(91 * 24 * HOUR);
  clearOld(db);
  expect(db.prepare('SELECT ip, city FROM visits').all()).toEqual([{ ip: null, city: null }]);
});

test('the admin can stop one link of an account, or block it, which signs them out', async () => {
  const { signIn, status } = world();
  const [boss, guest] = [await signIn('boss@example.com'), await signIn('guest@example.com')];
  const [link, other] = [await guest.make(), await guest.make()];
  const all = async () => (await (await boss.ask('GET', '/admin/accounts')).json()) as Account[];
  const [listed] = await all();
  expect(listed).toMatchObject({ email: 'guest@example.com', blocked: false });
  expect(listed.links.map((l) => l.on)).toEqual([true, true]);
  expect((await boss.ask('PATCH', `/admin/links/${link.id}`, { on: false })).status).toBe(204);
  expect([await status(link.slug), await status(other.slug)]).toEqual([404, 302]);
  expect((await boss.ask('PATCH', `/admin/accounts/${listed.id}`, { blocked: true })).status).toBe(204);
  expect([await status(other.slug), (await all())[0].blocked]).toEqual([404, true]);
  expect((await guest.ask('POST', '/links', { url: 'example.com' })).status).toBe(401);
  expect((await signIn('guest@example.com')).landed).toBe('/?signin=blocked');
});

test('a database made before a column existed gets it', () => {
  const file = `${mkdtempSync(`${tmpdir()}/aerolink-`)}/old.db`;
  const old = new DatabaseSync(file);
  old.exec('CREATE TABLE visits (id TEXT PRIMARY KEY, link TEXT, at INTEGER, person TEXT, robot INTEGER); CREATE TABLE links (id TEXT PRIMARY KEY, owner TEXT); INSERT INTO links VALUES (1, 2)');
  old.close();
  const db = openDatabase(file);
  expect(db.prepare('SELECT zone, until FROM visits').all()).toEqual([]);
  expect(db.prepare('SELECT timed FROM links').get()).toEqual({ timed: 0 });
});

test.each([
  ['nothing', ''],
  ['plain text', 'nonsense'],
  ['a script', 'javascript:alert(1)'],
  ['a file server', 'ftp://example.com/a'],
  ['a huge address', `example.com/${'a'.repeat(3000)}`],
  ['our own links', 'https://aero.test/loom'],
])('refuses to shorten %s', async (_name, url) => {
  const me = await world().signIn('guest@example.com');
  expect((await me.ask('POST', '/links', { url })).status).toBe(400);
});

test('links can be renamed, switched off, deleted and brought back', async () => {
  const { signIn, status } = world();
  const me = await signIn('guest@example.com');
  const [a, b] = [await me.make(), await me.make()];
  expect(await me.change(a, { slug: 'my-silk' })).toBe(200);
  expect([await status('my-silk'), await status(a.slug)]).toEqual([302, 404]);
  expect(await me.change(b, { slug: 'my-silk' })).toBe(409);
  for (const slug of ['dashboard', 'visitors', 'privacy', 'api']) expect(await me.change(b, { slug })).toBe(400);
  await me.change(b, { on: false });
  expect(await status(b.slug)).toBe(404);
  await me.change(b, { on: true, deleted: true });
  expect(await status(b.slug)).toBe(404);
  await me.change(b, { deleted: false });
  expect(await status(b.slug)).toBe(302);
  expect(await me.change(a, { place: 'Resume' })).toBe(400);
  expect(await me.change(a, { owner: 'me' })).toBe(400);
});

test('nobody can touch another person’s links, or act from another website', async () => {
  const { signIn, visitor } = world();
  const [mine, theirs, looker] = [await signIn('a@example.com'), await signIn('b@example.com'), await visitor()];
  const link = await mine.make();
  expect(await theirs.change(link, { on: false })).toBe(404);
  expect(await looker.change(link, { on: false })).toBe(404);
  expect((await mine.ask('POST', '/links', { url: 'example.com' }, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
});

test('demo clicks only land on sample links, and only their owner hears', async () => {
  const { visitor, signIn, heard } = world();
  const [looker, me] = [await visitor(), await signIn('a@example.com')];
  const [[sample], real] = [await looker.list(), await me.make()];
  await looker.ask('POST', `/links/${sample.id}/demo`);
  await me.ask('POST', `/links/${real.id}/demo`);
  expect((await looker.list())[0].clicks).toBe(sample.clicks + 1);
  expect((await me.list())[0].clicks).toBe(0);
  expect(heard.map(([, news]) => ('link' in news ? news.link : 'opening' in news && news.opening.link))).toEqual([sample.id, sample.id]);
});

test('too many new links in a minute are turned away', async () => {
  const boss = await world().signIn('boss@example.com');
  const answers = await Promise.all(Array.from({ length: 25 }, () => boss.ask('POST', '/links', { url: 'example.com' })));
  expect(answers.filter((a) => a.status === 429)).toHaveLength(5);
});
