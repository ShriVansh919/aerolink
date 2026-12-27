import type { Context } from 'hono';
import { isSlug } from '../shared/rules.ts';
import type { App } from './env.ts';
import { countClick, findOpen } from './links.ts';

/** Apps that fetch a link to draw its preview. They get the redirect but are not counted. */
const ROBOT = /bot|crawl|spider|preview|facebookexternalhit|whatsapp|slack|discord|embed/i;
const countries = new Intl.DisplayNames('en', { type: 'region' });

const isPerson = (c: Context) =>
  c.req.method === 'GET' && !ROBOT.test(c.req.header('user-agent') ?? 'bot') && !/prefetch/.test(c.req.header('sec-purpose') ?? '');

/** Cloudflare says which country a visit came from. Without that, name the kind of device. */
function cameFrom(c: Context) {
  const code = c.req.header('cf-ipcountry');
  if (code && /^[A-Z]{2}$/.test(code) && code !== 'XX') return countries.of(code) ?? code;
  return /mobi/i.test(c.req.header('user-agent') ?? '') ? 'A phone' : 'A computer';
}

/** Sends /name on to its long address. Unknown and switched-off names get the app's own page. */
export async function redirect(c: Context<App, '/:slug'>) {
  const slug = c.req.param('slug').toLowerCase();
  const url = !isSlug(slug)
    ? null
    : isPerson(c)
      ? await countClick(c, { slug }, cameFrom(c))
      : await findOpen(c.env.DB, slug);
  if (url) {
    c.header('Cache-Control', 'no-store');
    c.header('Referrer-Policy', 'no-referrer-when-downgrade');
    return c.redirect(url, 302);
  }
  const page = await c.env.ASSETS.fetch(new URL('/', c.req.url));
  return isSlug(slug) ? new Response(page.body, { status: 404, headers: page.headers }) : page;
}
