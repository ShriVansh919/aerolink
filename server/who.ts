import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { Hono, type Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import type { Me } from '../shared/rules.ts';
import type { App, Config } from './config.ts';
import { ADMIN } from './links.ts';

/**
 * Two cookies. `visitor` is a random key for looking at the sample links without signing in.
 * `session` is a random key for someone signed in with Google. The database only sees hashes.
 */
const DAY = 24 * 3600;
export const hash = (key: string) => createHash('sha256').update(key).digest('base64url');
const newKey = () => randomBytes(32).toString('base64url');
const isKey = (key?: string): key is string => key?.length === 43;

const cookie = (config: Config, maxAge: number) =>
  ({ httpOnly: true, sameSite: 'Lax', secure: config.origin.startsWith('https:'), maxAge, path: '/' }) as const;

type User = { id: string; email: string; name: string; blocked: number };
export type Who = { owner: string; me: Me | null; user: string | null };

/** Who holds these cookies, or null for someone new. */
export function whoIs(db: DatabaseSync, config: Config, cookies: { session?: string; visitor?: string }): Who | null {
  if (isKey(cookies.session)) {
    const user = db
      .prepare('SELECT users.* FROM sessions JOIN users ON users.id = sessions.user WHERE sessions.id = ? AND sessions.expires_at > ? AND blocked = 0')
      .get(hash(cookies.session), Date.now()) as User | undefined;
    if (user) {
      const admin = user.email === config.adminEmail;
      return { owner: admin ? ADMIN : `u:${user.id}`, me: { name: user.name, email: user.email, admin }, user: user.id };
    }
  }
  return isKey(cookies.visitor) ? { owner: hash(cookies.visitor), me: null, user: null } : null;
}

export const asking = (c: Context<App>, db: DatabaseSync, config: Config) =>
  whoIs(db, config, { session: getCookie(c, 'session'), visitor: getCookie(c, 'visitor') });

export function welcome(c: Context<App>, config: Config): string {
  const key = newKey();
  setCookie(c, 'visitor', key, cookie(config, 400 * DAY));
  return hash(key);
}

type Claims = { aud: string; iss: string; exp: number; sub: string; email?: string; email_verified?: boolean; name?: string };

/** Sign-in with Google: the code flow with PKCE, asking for nothing but name and email. */
export function signIn(db: DatabaseSync, config: Config, askGoogle: typeof fetch) {
  const app = new Hono<App>();
  const back = `${config.origin}/api/auth/callback`;

  app.get('/google', (c) => {
    if (!config.google.id) return c.redirect('/?signin=off');
    const [state, verifier] = [newKey(), newKey()];
    setCookie(c, 'signin', `${state}.${verifier}`, cookie(config, 600));
    const query = new URLSearchParams({
      client_id: config.google.id,
      redirect_uri: back,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge: hash(verifier),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    return c.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${query}`);
  });

  app.get('/callback', async (c) => {
    const [state, verifier] = (getCookie(c, 'signin') ?? '').split('.');
    setCookie(c, 'signin', '', cookie(config, 0));
    const code = c.req.query('code');
    if (!code || !isKey(state) || state !== c.req.query('state')) return c.redirect('/?signin=failed');
    const answer = await askGoogle('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({
        code,
        client_id: config.google.id,
        client_secret: config.google.secret,
        redirect_uri: back,
        grant_type: 'authorization_code',
        code_verifier: verifier,
      }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    const claims = answer?.ok ? readClaims(((await answer.json()) as { id_token?: string }).id_token) : null;
    // The token came straight from Google over HTTPS, so what is left to check is that it is meant for us and still good.
    const good =
      claims?.aud === config.google.id && /^(https:\/\/)?accounts\.google\.com$/.test(claims.iss) && claims.exp * 1000 > Date.now() && claims.email && claims.email_verified === true;
    if (!good) return c.redirect('/?signin=failed');

    const now = Date.now();
    const email = claims.email!.toLowerCase();
    const user = db
      .prepare(
        `INSERT INTO users (id, email, name, created_at, seen_at) VALUES (?1, ?2, ?3, ?4, ?4)
         ON CONFLICT (id) DO UPDATE SET email = ?2, name = ?3, seen_at = ?4 RETURNING *`,
      )
      .get(claims.sub, email, (claims.name ?? email).slice(0, 80), now) as User;
    if (user.blocked) return c.redirect('/?signin=blocked');
    const key = newKey();
    db.prepare('INSERT INTO sessions (id, user, expires_at) VALUES (?, ?, ?)').run(hash(key), user.id, now + 30 * DAY * 1000);
    setCookie(c, 'session', key, cookie(config, 30 * DAY));
    return c.redirect(email === config.adminEmail ? '/visitors' : '/dashboard');
  });

  app.post('/out', (c) => {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(hash(getCookie(c, 'session') ?? ''));
    setCookie(c, 'session', '', cookie(config, 0));
    return c.body(null, 204);
  });
  return app;
}

function readClaims(token?: string): Claims | null {
  try {
    return JSON.parse(Buffer.from(token!.split('.')[1], 'base64url').toString());
  } catch {
    return null;
  }
}
