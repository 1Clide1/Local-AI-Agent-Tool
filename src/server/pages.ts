import express, { type Express } from 'express';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const FOR_GOOD = 'public, max-age=31536000, immutable';
const A_DAY = 'public, max-age=86400';
/** Kept, but the browser asks each time whether there is a newer one. */
const ASK_FIRST = 'no-cache';
const TYPES: Record<string, string> = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

/** Sends the app's own files. Names with a fingerprint never change, so they are kept for good, and packed ones load faster on phones. */
export function servePages(app: Express, folder: string): void {
  const built = path.join(folder, 'build');
  let packed = new Set<string>();
  try {
    packed = new Set(readdirSync(built).filter((name) => name.endsWith('.br')));
  } catch {
    // Not built, as in tests.
  }
  let page: string | undefined;
  app.get(['/', '/index.html'], (_req, res, next) => {
    try {
      page ??= readFileSync(path.join(built, 'index.html'), 'utf8');
    } catch {
      next();
      return;
    }
    res.setHeader('Cache-Control', ASK_FIRST);
    res.type('html').send(page);
  });
  app.get('/build/:name', (req, res, next) => {
    const { name } = req.params;
    const type = TYPES[path.extname(name)];
    if (!type || !packed.has(`${name}.br`)) {
      next();
      return;
    }
    res.setHeader('Vary', 'Accept-Encoding');
    if (!req.acceptsEncodings('br')) {
      next();
      return;
    }
    res.setHeader('Content-Encoding', 'br');
    res.setHeader('Content-Type', type);
    res.setHeader('Cache-Control', FOR_GOOD);
    res.sendFile(`${name}.br`, { root: built, cacheControl: false });
  });
  app.use(express.static(folder, {
    index: 'index.html',
    setHeaders: (res, file) => {
      const isFingerprinted = path.dirname(file) === built && /-[A-Z0-9]{8}\.(js|css)$/.test(file);
      res.setHeader('Cache-Control', isFingerprinted ? FOR_GOOD : path.basename(path.dirname(file)) === 'icons' ? A_DAY : ASK_FIRST);
    },
  }));
}
