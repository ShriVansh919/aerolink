import { expect, test } from 'vitest';
import { GUEST_LINKS, HOUR, type Link, type LinkList, type LiveClick, type Report } from '../shared/rules.ts';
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
  const heard: [string, LiveClick][] = [];
  /** What Google will say about the next person to sign in. */
  const google = { claims: {} as Record<string, unknown>, sent: new URLSearchParams() };
  const askGoogle = (async (_url: string, init: RequestInit) => {
    google.sent = init.body as URLSearchParams;
    return Response.json({ id_token: `x.${Buffer.from(JSON.stringify(google.claims)).toString('base64url')}.x` });
  }) as unknown as typeof fetch;
  const app = createApp({ db, config: { ...config, google: keys }, tell: (owner, click) => heard.push([owner, click]), askGoogle });
  const send = async (method: string, path: string, { body, headers, raw }: Options = {}) =>
    app.request(`https://aero.test${path}`, { method, headers: { 'x-front-key': 'front-key', ...headers }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
  const from = (place: object) => ({ 'x-place': encodeURIComponent(JSON.stringify(place)) });
  const open = (slug: string, { agent = PERSON, method = 'GET', place = { ip: '1.1.1.1' }, headers = {} }: { agent?: string; method?: string; place?: object; headers?: Record<string, string> } = {}) =>
    send(method, `/${slug}`, { headers: { 'user-agent': agent, ...from(place), ...headers } });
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
    const report = async (query = '') => (await (await ask('GET', `/admin/report?days=30${query}`)).json()) as Report;
    return { headers, ask, all, list: async () => (await all()).links, make, change, report };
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
  expect(boss.landed).toBe('/visitors');
  expect((await boss.all()).me?.admin).toBe(true);
  await boss.ask('POST', '/auth/out');
  expect((await boss.ask('GET', '/admin/report?days=30')).status).toBe(404);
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

test('the admin sees who visited: address, place, device and source', async () => {
  const { signIn, open } = world();
  const boss = await signIn('boss@example.com');
  const link = await boss.make('https://example.com/');
  await boss.change(link, { slug: 'cv-site', place: 'Resume' });
  const pune = { ip: '9.9.9.9', country: 'IN', region: 'Maharashtra', city: 'Pune', network: 'Jio' };
  await open('cv-site', { agent: PHONE, place: pune, headers: { referer: 'https://www.linkedin.com/feed' } });
  await open('cv-site', { agent: PHONE, place: pune });
  await open('cv-site', { place: { ip: '8.8.8.8', country: 'US' } });
  const seen = await boss.report();
  expect([seen.visits, seen.people, seen.returning, seen.robots]).toEqual([3, 2, 1, 0]);
  expect(seen.recent.find((v) => v.came_from)).toMatchObject({
    slug: 'cv-site', place: 'Resume', ip: '9.9.9.9', country: 'India', region: 'Maharashtra', city: 'Pune', network: 'Jio', device: 'Phone', system: 'iOS', came_from: 'linkedin.com', times: 2,
  });
  expect(seen.countries).toEqual([{ name: 'India', visits: 2, people: 1 }, { name: 'United States', visits: 1, people: 1 }]);
  expect(seen.days).toHaveLength(30);
  expect(seen.days.at(-1)!.visits).toBe(3);
  expect(seen.links[0]).toMatchObject({ slug: 'cv-site', visits: 3, people: 2 });
});

test('robots are noted apart, and the admin’s own clicks are not visits', async () => {
  const { signIn, open } = world();
  const boss = await signIn('boss@example.com');
  const link = await boss.make('https://mine.example/');
  expect((await open(link.slug, { agent: 'LinkedInBot/1.0' })).headers.get('location')).toBe('https://mine.example/');
  expect((await open(link.slug, { agent: 'WhatsApp/2.23' })).status).toBe(302);
  expect((await open(link.slug, { method: 'HEAD' })).status).toBe(302);
  await open(link.slug, { headers: { cookie: boss.headers.cookie } });
  const seen = await boss.report();
  expect([seen.visits, seen.robots, (await boss.list())[0].clicks]).toEqual([0, 2, 0]);
});

test('visits to the admin’s own sites say how long they lasted', async () => {
  const { signIn, open, send } = world();
  const boss = await signIn('boss@example.com');
  const [own, other] = [await boss.make('https://mine.example/?a=1'), await boss.make('https://example.com/')];
  expect((await open(other.slug)).headers.get('location')).toBe('https://example.com/');
  const to = new URL((await open(own.slug)).headers.get('location')!);
  const v = to.searchParams.get('av')!;
  expect([to.searchParams.get('a'), v.length]).toEqual(['1', 12]);
  const stay = (body: unknown) => send('POST', '/api/stay', { body, headers: { 'sec-fetch-site': 'cross-site', 'content-type': 'text/plain' } });
  expect((await stay({ v, stayed: 42_000, acts: 7 })).status).toBe(204);
  await stay({ v, stayed: 1000, acts: 1 });
  await stay({ v: 'x'.repeat(12), stayed: 5, acts: 1 });
  await stay({ v, stayed: 'long' });
  const seen = await boss.report(`&link=${own.id}`);
  expect([seen.visits, seen.measured, seen.acted, seen.stayed]).toEqual([1, 1, 1, 42_000]);
  expect(seen.recent[0]).toMatchObject({ stayed: 42_000, acts: 7 });
});

test('visitors of other people’s links are only counted, never listed', async () => {
  const { signIn, open, db } = world();
  const guest = await signIn('guest@example.com');
  await open((await guest.make('https://mine.example/')).slug);
  expect(db.prepare('SELECT count(*) n FROM visits').get()).toEqual({ n: 0 });
  for (const path of ['/admin/report?days=30', '/admin/guests']) expect((await guest.ask('GET', path)).status).toBe(404);
});

test('addresses are wiped after 90 days, and the visit stays', async () => {
  const { signIn, open, db } = world();
  const boss = await signIn('boss@example.com');
  await open((await boss.make()).slug);
  db.prepare('UPDATE visits SET at = at - ?').run(91 * 24 * HOUR);
  clearOld(db);
  expect(db.prepare('SELECT ip, city FROM visits').all()).toEqual([{ ip: null, city: null }]);
});

test('the admin can block someone, which stops their links and signs them out', async () => {
  const { signIn, status } = world();
  const [boss, guest] = [await signIn('boss@example.com'), await signIn('guest@example.com')];
  const link = await guest.make();
  const [listed] = (await (await boss.ask('GET', '/admin/guests')).json()) as { id: string; links: number }[];
  expect(listed.links).toBe(1);
  expect((await boss.ask('POST', `/admin/guests/${listed.id}`, { blocked: true })).status).toBe(204);
  expect(await status(link.slug)).toBe(404);
  expect((await guest.ask('POST', '/links', { url: 'example.com' })).status).toBe(401);
  expect((await signIn('guest@example.com')).landed).toBe('/?signin=blocked');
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
  expect(heard.map(([, click]) => click.link)).toEqual([sample.id]);
});

test('too many new links in a minute are turned away', async () => {
  const boss = await world().signIn('boss@example.com');
  const answers = await Promise.all(Array.from({ length: 25 }, () => boss.ask('POST', '/links', { url: 'example.com' })));
  expect(answers.filter((a) => a.status === 429)).toHaveLength(5);
});
