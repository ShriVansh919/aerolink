import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import express, { type Express } from 'express';
import { createApp, onError } from './app.ts';
import { connect } from './db.ts';
import { Link } from './links.ts';
import { watchClicks } from './live.ts';

if (existsSync('.env')) process.loadEnvFile();

/** Serves the built site. */
function builtPages(app: Express) {
  app.use('/assets', express.static('dist/assets', { maxAge: '1y', immutable: true }));
  app.use(express.static('dist', { index: false, maxAge: '1d' }));
  app.get('/{*path}', (_req, res) => res.set('Cache-Control', 'no-cache').sendFile('index.html', { root: 'dist' }));
}

/** Serves the source through Vite, on the same address, with instant updates. */
async function livePages(app: Express) {
  const { createServer } = await import('vite');
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom' });
  app.use(vite.middlewares);
  app.get('/{*path}', async (req, res) => {
    const page = await readFile('client/index.html', 'utf8');
    res.type('html').send(await vite.transformIndexHtml(req.originalUrl, page));
  });
}

await connect();
await Link.init();
watchClicks();

const app = createApp();
if (process.env.NODE_ENV === 'production') builtPages(app);
else await livePages(app);
app.use(onError);

const port = Number(process.env.PORT) || 5173;
app.listen(port, () => console.log(`AeroLink is on http://localhost:${port}`));
