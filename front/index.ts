/**
 * The front door. AeroLink runs on its own server; this keeps the public address, adds where each visit comes from,
 * and still opens the owner's links when the server is down.
 */
type Env = { SERVER: string; FRONT_KEY: string; SPARE: KVNamespace };

/** What the server believes only because it comes from here. */
const OURS = ['x-front-key', 'x-front-job', 'x-place'];
const spareKey = 'links';

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname, search } = new URL(request.url);
    const headers = new Headers(request.headers);
    for (const name of OURS) headers.delete(name);
    const cf = request.cf;
    const place = {
      ip: request.headers.get('cf-connecting-ip') ?? 'unknown',
      country: cf?.country,
      region: cf?.region,
      city: cf?.city,
      network: cf?.asOrganization,
      lat: cf?.latitude,
      lon: cf?.longitude,
      zone: cf?.timezone,
    };
    headers.set('x-front-key', env.FRONT_KEY);
    headers.set('x-place', encodeURIComponent(JSON.stringify(place)));

    const live = headers.get('upgrade') === 'websocket';
    const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer();
    try {
      const answer = await fetch(env.SERVER + pathname + search, {
        method: request.method,
        headers,
        body,
        redirect: 'manual',
        // Only files that get a new name with every change may be kept on the way.
        cache: /^\/(assets|fonts)\//.test(pathname) ? undefined : 'no-store',
        signal: live ? undefined : AbortSignal.timeout(8000),
      });
      if (![502, 503, 504, 521, 522, 523, 525, 526, 530].includes(answer.status)) return answer;
    } catch (error) {
      console.error('Server unreachable', String(error));
    }
    const spare = (await env.SPARE.get<Record<string, string>>(spareKey, 'json')) ?? {};
    const slug = pathname.slice(1).toLowerCase();
    if (Object.hasOwn(spare, slug)) return Response.redirect(spare[slug], 302);
    return new Response('AeroLink is resting. Try again in a few minutes.', { status: 503, headers: { 'retry-after': '300' } });
  },

  /** Keeps a copy of the owner's links for when the server is down. */
  async scheduled(_event, env) {
    const answer = await fetch(`${env.SERVER}/spare`, { headers: { 'x-front-key': env.FRONT_KEY, 'x-front-job': 'spare' }, signal: AbortSignal.timeout(8000) });
    if (!answer.ok) throw new Error(`No spare links: ${answer.status}`);
    const links = JSON.stringify(await answer.json());
    if (links !== (await env.SPARE.get(spareKey))) await env.SPARE.put(spareKey, links);
  },
} satisfies ExportedHandler<Env>;
