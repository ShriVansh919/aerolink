import { existsSync, rmSync, statSync } from 'node:fs';
import { serve } from '@hono/node-server';
import { parse } from 'hono/utils/cookie';
import { WebSocketServer, type WebSocket } from 'ws';
import { HOUR, type News } from '../shared/rules.ts';
import { createApp, fromFront } from './app.ts';
import { openDatabase, readConfig } from './config.ts';
import { copyOf, health } from './health.ts';
import { clearOld } from './links.ts';
import { whoIs } from './who.ts';

const config = readConfig();
const file = process.env.DATA ?? '.data/aerolink.db';
const db = openDatabase(file);

/** The open pages of each owner, which hear about clicks as they happen. */
const pages = new Map<string, Set<WebSocket>>();
function tell(owner: string, news: News) {
  const text = JSON.stringify(news);
  for (const page of pages.get(owner) ?? []) page.send(text);
}

const app = createApp({ db, config, tell, health: () => health(file) });
const server = serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 8080), hostname: process.env.HOST ?? '0.0.0.0' }, ({ port }) => console.log(`AeroLink on ${port}`));

const sockets = new WebSocketServer({ noServer: true, maxPayload: 100 });
server.on('upgrade', (req, socket, head) => {
  const cookies = parse(req.headers.cookie ?? '');
  const sameSite = !req.headers.origin || req.headers.origin === config.origin;
  const who = req.url === '/api/live' && sameSite && fromFront(config, req.headers['x-front-key']) ? whoIs(db, config, cookies) : null;
  if (!who || (pages.get(who.owner)?.size ?? 0) >= 20) return void socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
  sockets.handleUpgrade(req, socket, head, (page) => {
    const open = pages.get(who.owner) ?? new Set();
    pages.set(who.owner, open.add(page));
    page.on('message', () => page.send('pong'));
    page.on('error', () => page.terminate());
    page.on('close', () => {
      open.delete(page);
      if (!open.size) pages.delete(who.owner);
    });
  });
});

/** Clears out, and keeps a copy of the database for each day of the week. */
function hourly() {
  clearOld(db);
  const copy = copyOf(file, new Date().getDay());
  if (existsSync(copy) && Date.now() - statSync(copy).mtimeMs < 23 * HOUR) return;
  rmSync(copy, { force: true });
  db.prepare('VACUUM INTO ?').run(copy);
}
hourly();
setInterval(hourly, HOUR).unref();
for (const signal of ['SIGTERM', 'SIGINT'])
  process.on(signal, () => {
    for (const page of sockets.clients) page.close(1001);
    server.close(() => {
      db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  });
