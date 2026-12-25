import type { Express } from 'express';
import { z } from 'zod';
import type { Access } from '../../shared/types.js';
import { isLocal, setCookie, tokenOf } from '../access/door.js';
import type { Login } from '../access/login.js';
import type { Wifi } from '../access/wifi.js';
import { loadSettings, saveSettings } from '../config.js';
import { HttpError } from '../httpError.js';

const password = z.string().max(500);

/** Signing in and out. These answer without a login. */
export function addLoginRoutes(app: Express, login: Login): void {
  app.get('/api/login', (req, res) => {
    res.json({ app: 'local-ai-agent', isSignedIn: login.isSignedIn(tokenOf(req)), needsCode: login.needsCode });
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
export function addAccessRoutes(app: Express, login: Login, wifi?: Wifi): void {
  const current = (): Access => ({
    isOn: login.isOn, needsCode: login.needsCode, hosts: login.hosts,
    wifi: { isOn: loadSettings().wifi && login.isOn, ...(wifi?.url ? { url: wifi.url } : {}), ...(wifi?.problem ? { problem: wifi.problem } : {}), ...(wifi?.asksFor ? { asksFor: wifi.asksFor } : {}) },
  });
  /** Opens or closes the link for phones. */
  app.post('/api/access/wifi', async (req, res) => {
    if (!isLocal(req)) throw new HttpError(403, 'This only works on the computer that runs the app');
    const { isOn, allowHere } = z.object({ isOn: z.boolean(), allowHere: z.boolean().default(false) }).parse(req.body);
    if (isOn && !login.isOn) throw new HttpError(400, 'Set a password first');
    saveSettings({ ...loadSettings(), wifi: isOn });
    await (allowHere ? wifi?.allowHere() : wifi?.refresh());
    res.json(current());
  });
  app.get('/api/access', (_req, res) => void res.json(current()));
  app.post('/api/access/password', async (req, res) => {
    const input = z.object({ password, code: z.string().default(''), next: password }).parse(req.body);
    if (login.isOn) await login.verify(input.password, input.code);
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
