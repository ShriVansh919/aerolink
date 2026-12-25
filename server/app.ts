import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { api } from './api.ts';
import { redirect } from './redirect.ts';

/** The whole server except the pages themselves, which index.ts adds. */
export function createApp() {
  const live = process.env.NODE_ENV === 'production';
  const app = express();
  app.set('trust proxy', 1);
  app.use(
    helmet({
      // The development server needs inline scripts, so the strict policy is for the built site.
      contentSecurityPolicy: live && { directives: { upgradeInsecureRequests: null } },
      strictTransportSecurity: live,
    }),
  );
  app.use(cookieParser());
  app.use('/api', api, (_req: Request, res: Response) => void res.sendStatus(404));
  app.get('/:slug', redirect);
  return app;
}

/** Goes last. Express recognises it by its four arguments. */
export function onError(error: Error & { status?: number }, _req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(error);
  const status = error.status ?? 500;
  if (status >= 500) console.error(error);
  res.status(status).json({ problem: 'Something went wrong. Try again' });
}
