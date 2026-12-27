import { DurableObject } from 'cloudflare:workers';
import type { LiveClick } from '../shared/rules.ts';
import type { Env } from './env.ts';

/**
 * One per visitor. It holds the connections of their open pages, so a click
 * reaches the right page no matter where in the world it was counted.
 * Between clicks it sleeps, and the connections stay open.
 */
export class Live extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  /** A page opens its connection. */
  fetch() {
    const { 0: theirs, 1: ours } = new WebSocketPair();
    this.ctx.acceptWebSocket(ours);
    return new Response(null, { status: 101, webSocket: theirs });
  }

  /** Sends a click to every open page. */
  tell(click: LiveClick) {
    const text = JSON.stringify(click);
    for (const page of this.ctx.getWebSockets()) {
      try {
        page.send(text);
      } catch {
        // That page has just closed.
      }
    }
  }
}
