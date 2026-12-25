import type { Express, RequestHandler } from 'express';
import { isLocal } from '../access/door.js';
import { addToDesktop, isOnDesktop, removeFromDesktop } from '../desktop.js';
import { HttpError } from '../httpError.js';
import { OpenPages } from '../openPages.js';
import { openAppWindow } from '../openWith.js';
import { hasScreen } from '../platform.js';

interface Options {
  /** Stops the whole app. Missing where the server is part of something else, such as a test. */
  turnOff?: () => void;
  /** Work that must finish before closing the window may stop the app. */
  isBusy: () => boolean;
}

/** Phones cannot start the app, so they must not turn it off either, or change the desktop of the computer. */
const onlyHere: RequestHandler = (req, _res, next) => {
  if (!isLocal(req)) throw new HttpError(403, 'This only works on the computer that runs the app');
  next();
};

/** The desktop shortcut, turning the app off, and noticing that its window was closed. */
export function addWindowRoutes(app: Express, { turnOff, isBusy }: Options): void {
  const pages = new OpenPages(() => turnOff?.(), isBusy);
  // Every request of a page shows that it is still open.
  app.use('/api', (req, _res, next) => {
    const page = req.headers['x-page'];
    // Closing the app on a phone must not stop it on the computer.
    if (typeof page === 'string' && isLocal(req) && req.path !== '/page-closed') pages.see(page);
    next();
  });
  /** Sent by a page as it closes. */
  app.post('/api/page-closed', (req, res) => {
    const page = req.headers['x-page'];
    res.status(202).end();
    if (typeof page === 'string' && isLocal(req)) void pages.closed(page);
  });
  app.post('/api/shut-down', onlyHere, (_req, res) => {
    if (!turnOff) throw new HttpError(501, 'This is not available here');
    res.status(202).end();
    turnOff();
  });

  app.use('/api/desktop', onlyHere);
  app.post('/api/app-window', onlyHere, (_req, res) => {
    if (!hasScreen()) throw new HttpError(501, 'This computer has no screen');
    openAppWindow();
    res.status(202).end();
  });
  app.get('/api/desktop', async (_req, res) => void res.json({ isSaved: await isOnDesktop() }));
  app.post('/api/desktop', async (_req, res) => {
    await addToDesktop();
    res.status(204).end();
  });
  app.delete('/api/desktop', async (_req, res) => {
    await removeFromDesktop();
    res.status(204).end();
  });
}
