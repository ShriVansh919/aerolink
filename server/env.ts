import type { Live } from './live.ts';

/** What wrangler.jsonc connects to the Worker. */
export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  LIVE: DurableObjectNamespace<Live>;
  READS: RateLimit;
  CREATES: RateLimit;
  CHANGES: RateLimit;
  DEMOS: RateLimit;
}

/** For Hono: the bindings, and who is asking once visitorsOnly has let them in. */
export type App = { Bindings: Env; Variables: { owner: string } };
