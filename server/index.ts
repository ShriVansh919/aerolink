import { Hono } from 'hono';
import { api } from './api.ts';
import type { App, Env } from './env.ts';
import { clearOld } from './links.ts';
import { redirect } from './redirect.ts';

export { Live } from './live.ts';

const app = new Hono<App>();
app.route('/api', api);
app.all('/api/*', (c) => c.body(null, 404));
app.get('/:slug', redirect);
/** Every other address gets the app, which draws the right page itself. */
app.get('*', (c) => c.env.ASSETS.fetch(new URL('/', c.req.url)));

app.onError((error, c) => {
  console.error(error);
  return c.json({ problem: 'Something went wrong. Try again' }, 500);
});

export default {
  fetch: app.fetch,
  scheduled: (_event, env) => clearOld(env.DB),
} satisfies ExportedHandler<Env>;
