import type { Request, Response, NextFunction } from 'express';
import { isSlug } from '../shared/rules.ts';
import { countClick, Link } from './links.ts';

/** Apps that fetch a link to draw its preview. They get the redirect but are not counted. */
const ROBOT = /bot|crawl|spider|preview|facebookexternalhit|whatsapp|slack|discord|embed/i;
const countries = new Intl.DisplayNames('en', { type: 'region' });

const isPerson = (req: Request) =>
  req.method === 'GET' && !ROBOT.test(req.get('user-agent') ?? 'bot') && !/prefetch/.test(req.get('sec-purpose') ?? '');

/** Hosts such as Vercel and Cloudflare say which country a visit came from. Without that, name the kind of device. */
function cameFrom(req: Request) {
  const code = req.get('x-vercel-ip-country') ?? req.get('cf-ipcountry');
  if (code && /^[A-Z]{2}$/.test(code)) return countries.of(code) ?? code;
  return /mobi/i.test(req.get('user-agent') ?? '') ? 'A phone' : 'A computer';
}

/** Sends /name on to its long address. Unknown and switched-off names fall through to the app's own page. */
export async function redirect(req: Request<{ slug: string }>, res: Response, next: NextFunction) {
  const slug = req.params.slug.toLowerCase();
  if (!isSlug(slug)) return next();
  const link = isPerson(req)
    ? await countClick({ slug }, cameFrom(req))
    : await Link.findOne({ slug, on: true, deletedAt: null }).lean();
  if (!link) {
    res.status(404);
    return next();
  }
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer-when-downgrade' }).redirect(302, link.url);
}
