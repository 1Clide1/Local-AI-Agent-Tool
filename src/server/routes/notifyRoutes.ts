import type { Express } from 'express';
import { z } from 'zod';
import type { Bell } from '../notify/bell.js';
import type { Push } from '../notify/push.js';

const device = z.object({ endpoint: z.url().max(2000) });

/** Notifications for browsers and phones. */
export function addNotifyRoutes(app: Express, push: Push, bell: Bell): void {
  app.use('/api', (req, _res, next) => {
    const page = req.headers['x-page'];
    if (typeof page === 'string') bell.see(page);
    next();
  });
  app.get('/api/push/key', (_req, res) => void res.json({ key: push.publicKey }));
  app.post('/api/push', (req, res) => {
    push.add(device.parse(req.body).endpoint);
    res.status(204).end();
  });
  app.delete('/api/push', (req, res) => {
    push.remove(device.parse(req.body).endpoint);
    res.status(204).end();
  });
  /** What a woken device shows. */
  app.get('/api/notice', (_req, res) => void res.json(bell.latest));
}
