import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { isPrivateAddress } from '../web/guard.js';
import type { Login } from './login.js';
import type { Wifi } from './wifi.js';

const LOCAL_NAMES = new Set(['127.0.0.1', 'localhost']);
/** Tunnels and proxies add these. Such a request comes from somewhere else, whatever address it names. */
const FORWARDED = ['forwarded', 'via', 'x-forwarded-for', 'x-forwarded-host', 'x-real-ip', 'cf-connecting-ip', 'tailscale-user-login'];
const COOKIE = 'local-ai-agent';
const WEEK_SECONDS = 7 * 24 * 60 * 60;

const nameOf = (req: Request) => (req.headers.host ?? '').replace(/:\d+$/, '').toLowerCase();
const wasForwarded = (req: Request) => FORWARDED.some((name) => req.headers[name] !== undefined);

/** Where a request came in. A phone on the Wi-Fi could name itself localhost, but it cannot come in through this address. */
const cameInLocally = (req: Request) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.localAddress ?? '');

/** Whether a request was made on the app's own computer, as far as it shows. */
export const isLocal = (req: Request): boolean => cameInLocally(req) && LOCAL_NAMES.has(nameOf(req)) && !wasForwarded(req);

/** Whether a request came through the link for phones: to exactly this address, from the same network, and not passed on by a router. */
function isOnWifi(req: Request, login: Login, wifi?: Pick<Wifi, 'address'>): boolean {
  const { localAddress, remoteAddress = '' } = req.socket;
  return login.isOn && wifi?.address !== undefined && localAddress === wifi.address && nameOf(req) === wifi.address && isPrivateAddress(remoteAddress) && !wasForwarded(req);
}

/**
 * The API can run commands, so other websites and computers must not reach it. Answers on this computer, and at the addresses
 * from Settings, which only exist together with a password. Naming the allowed addresses also stops DNS rebinding.
 */
export const requireKnownAddress = (login: Login, wifi?: Pick<Wifi, 'address'>): RequestHandler => (req, res, next) => {
  if (isLocal(req) || (cameInLocally(req) && login.hosts.includes(nameOf(req))) || isOnWifi(req, login, wifi)) next();
  else res.status(403).json({ error: 'This address is not allowed. Add it in Settings, under Remote access, on the computer that runs the app.' });
};

/** Browsers do not let other websites send a custom header, and they name the website that a request comes from. */
export function requireOwnPage(req: Request, res: Response, next: NextFunction): void {
  const { origin } = req.headers;
  const isOwn = origin === undefined || (URL.canParse(origin) && new URL(origin).host === req.headers.host);
  if (req.headers['x-harness'] === '1' && isOwn) next();
  else res.status(403).json({ error: 'Forbidden' });
}

export function tokenOf(req: Request): string | undefined {
  const cookies = (req.headers.cookie ?? '').split(';').map((c) => c.trim());
  return cookies.find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
}

export const requireLogin = (login: Login): RequestHandler => (req, res, next) => {
  if (login.isSignedIn(tokenOf(req))) next();
  else res.status(401).json({ error: 'Sign in first' });
};

/** Scripts cannot read this cookie, and other websites cannot make the browser send it. */
export function setCookie(req: Request, res: Response, token: string | undefined): void {
  const isSecure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [`${COOKIE}=${token ?? ''}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${token ? WEEK_SECONDS : 0}`, ...(isSecure ? ['Secure'] : [])];
  res.setHeader('Set-Cookie', parts.join('; '));
}
