import type { Express } from 'express';
import { z } from 'zod';
import type { Access } from '../../shared/types.js';
import { isLocal, setCookie, tokenOf } from '../access/door.js';
import type { Login } from '../access/login.js';
import type { PhoneKey } from '../access/phoneKey.js';
import type { Wifi } from '../access/wifi.js';
import { loadSettings, saveSettings } from '../config.js';
import { HttpError } from '../httpError.js';

const password = z.string().max(500);

/** Signing in and out. These answer without a login. */
export function addLoginRoutes(app: Express, login: Login, phoneKey: PhoneKey): void {
  app.get('/api/login', (req, res) => {
    res.json({ app: 'local-ai-agent', isSignedIn: login.isSignedIn(tokenOf(req), isLocal(req)), needsCode: login.needsCode, hasPassword: login.isOn });
  });
  /** A phone that scanned the QR code. */
  app.post('/api/login/key', (req, res) => {
    const { key } = z.object({ key: z.string().max(100) }).parse(req.body);
    if (!loadSettings().wifi || login.isOn || !phoneKey.use(key)) throw new HttpError(401, 'This QR code was used already or is too old. Scan the new one on your computer.');
    setCookie(req, res, login.newSession(true));
    res.status(204).end();
  });
  app.post('/api/login', async (req, res) => {
    const input = z.object({ password, code: z.string().max(10).default('') }).parse(req.body);
    setCookie(req, res, await login.signIn(input.password, input.code));
    res.status(204).end();
  });
  app.post('/api/logout', (req, res) => {
    login.signOut(tokenOf(req));
    setCookie(req, res, undefined);
    res.status(204).end();
  });
}

/** The settings for reaching the app from other devices. Every change needs the password again. */
export function addAccessRoutes(app: Express, login: Login, phoneKey: PhoneKey, wifi?: Wifi): void {
  const current = (): Access => ({
    isOn: login.isOn, needsCode: login.needsCode, hosts: login.hosts,
    wifi: { isOn: loadSettings().wifi, ...(wifi?.url ? { url: wifi.url } : {}), ...(wifi?.problem ? { problem: wifi.problem } : {}), ...(wifi?.asksFor ? { asksFor: wifi.asksFor } : {}) },
  });
  /** Opens or closes the link for phones. */
  app.post('/api/access/wifi', async (req, res) => {
    if (!isLocal(req)) throw new HttpError(403, 'This only works on the computer that runs the app');
    const { isOn, allowHere } = z.object({ isOn: z.boolean(), allowHere: z.boolean().default(false) }).parse(req.body);
    saveSettings({ ...loadSettings(), wifi: isOn });
    if (!isOn) {
      phoneKey.forget();
      login.signOutPhones();
    }
    await (allowHere ? wifi?.allowHere() : wifi?.refresh());
    res.json(current());
  });
  /** The secret for the QR code. It only appears on the screen of this computer. */
  app.post('/api/access/phone-key', (req, res) => {
    if (!isLocal(req)) throw new HttpError(403, 'This only works on the computer that runs the app');
    if (!loadSettings().wifi) throw new HttpError(400, 'Turn the link for phones on first');
    // Who chose a password wants to be asked for it on the phone.
    res.json(login.isOn ? {} : { key: phoneKey.show() });
  });
  app.get('/api/access', (_req, res) => void res.json(current()));
  app.post('/api/access/password', async (req, res) => {
    const input = z.object({ password, code: z.string().default(''), next: password }).parse(req.body);
    if (login.isOn) await login.verify(input.password, input.code);
    // Otherwise a phone could lock the owner out.
    else if (!isLocal(req)) throw new HttpError(403, 'The first password can only be set on the computer that runs the app');
    await login.setPassword(input.next);
    setCookie(req, res, login.newSession());
    res.json(current());
  });
  app.post('/api/access/hosts', async (req, res) => {
    const input = z.object({ password, code: z.string().default(''), hosts: z.array(z.string()).max(10) }).parse(req.body);
    await login.verify(input.password, input.code);
    login.setHosts(input.hosts);
    res.json(current());
  });
  app.post('/api/access/turn-off', async (req, res) => {
    if (!isLocal(req)) throw new HttpError(403, 'This only works on the computer that runs the app');
    const input = z.object({ password, code: z.string().default('') }).parse(req.body);
    await login.verify(input.password, input.code);
    login.turnOff();
    await wifi?.refresh();
    res.json(current());
  });
  app.post('/api/access/code', async (req, res) => {
    const input = z.object({ password, code: z.string().default('') }).parse(req.body);
    await login.verify(input.password, input.code);
    res.json({ secret: login.prepareCode() });
  });
  app.post('/api/access/code/confirm', (req, res) => {
    login.confirmCode(z.object({ code: z.string() }).parse(req.body).code);
    res.json(current());
  });
  app.post('/api/access/sign-out-everyone', (req, res) => {
    login.signOutEveryone();
    setCookie(req, res, undefined);
    res.status(204).end();
  });
}
