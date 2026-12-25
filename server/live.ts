import { EventEmitter } from 'node:events';
import type { Response } from 'express';
import type { LiveClick } from '../shared/rules.ts';
import { Link, thisHour } from './links.ts';

/** Emits each click under its owner's name. */
const clicks = new EventEmitter().setMaxListeners(0);

/**
 * Listens to the database itself, so a click reaches the right page
 * even when another copy of the server handled it.
 */
export function watchClicks() {
  const stream = Link.watch([{ $match: { operationType: 'update', 'updateDescription.updatedFields.clicks': { $exists: true } } }], {
    fullDocument: 'updateLookup',
  });
  stream.on('change', ({ fullDocument: link }) => {
    if (link) clicks.emit(link.owner, { link: String(link._id), hour: thisHour(), from: link.lastFrom } satisfies LiveClick);
  });
  stream.on('error', (error) => {
    console.error('Lost the live click stream, starting it again.', error.message);
    void stream.close();
    setTimeout(watchClicks, 1000).unref();
  });
  return stream;
}

/** Keeps a page's connection open and sends it every click on its owner's links. */
export function follow(owner: string, res: Response) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
  res.write('retry: 2000\n\n');
  const send = (click: LiveClick) => res.write(`data: ${JSON.stringify(click)}\n\n`);
  const heartbeat = setInterval(() => res.write(':\n\n'), 25_000);
  clicks.on(owner, send);
  res.on('close', () => {
    clearInterval(heartbeat);
    clicks.off(owner, send);
  });
}
