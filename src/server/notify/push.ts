import { createPrivateKey, generateKeyPairSync, sign } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { HttpError } from '../httpError.js';

const HOUR_SECONDS = 60 * 60;
const TIMEOUT_MS = 10_000;
const MAX_DEVICES = 20;
/** The services of the browser makers. Anything else could make the app call an address of someone's choice. */
const SERVICES = /^https:\/\/([\w-]+\.)*(googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//;

const savedPush = z.object({ privateKey: z.string(), publicKey: z.string(), devices: z.array(z.string()) });
type SavedPush = z.infer<typeof savedPush>;
type Send = (url: string, headers: Record<string, string>) => Promise<number>;

const base64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

const post: Send = async (url, headers) =>
  (await fetch(url, { method: 'POST', headers, redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) })).status;

/**
 * Wakes up the user's devices, also when the app is closed there. The message goes through the maker of the browser, so it is
 * empty: the device asks this app itself what happened.
 */
export class Push {
  private saved?: SavedPush;

  constructor(private readonly file: string, private readonly send: Send = post, private readonly now: () => number = Date.now) {}

  /** Devices need it to accept messages from this app only. */
  get publicKey(): string {
    return this.load().publicKey;
  }

  add(address: string): void {
    if (!SERVICES.test(address)) throw new HttpError(400, 'This browser uses an unknown notification service');
    const { devices, ...keys } = this.load();
    this.save({ ...keys, devices: [address, ...devices.filter((d) => d !== address)].slice(0, MAX_DEVICES) });
  }

  remove(address: string): void {
    const saved = this.load();
    this.save({ ...saved, devices: saved.devices.filter((d) => d !== address) });
  }

  /** Returns how many devices were reached. Forgets devices that turned notifications off. */
  async wake(): Promise<number> {
    const { devices, publicKey } = this.load();
    const results = await Promise.all(devices.map(async (address) => {
      const headers = { TTL: String(HOUR_SECONDS), Urgency: 'high', 'Content-Length': '0', Authorization: `vapid t=${this.token(new URL(address).origin)}, k=${publicKey}` };
      const status = await this.send(address, headers).catch(() => 0);
      if (status === 404 || status === 410) this.remove(address);
      return status >= 200 && status < 300;
    }));
    return results.filter(Boolean).length;
  }

  /** Proves that a message comes from this app (RFC 8292). */
  private token(audience: string): string {
    const claims = { aud: audience, exp: Math.floor(this.now() / 1000) + 12 * HOUR_SECONDS, sub: 'https://example.com' };
    const text = `${base64({ typ: 'JWT', alg: 'ES256' })}.${base64(claims)}`;
    const signature = sign('sha256', Buffer.from(text), { key: createPrivateKey(this.load().privateKey), dsaEncoding: 'ieee-p1363' });
    return `${text}.${signature.toString('base64url')}`;
  }

  private load(): SavedPush {
    if (this.saved) return this.saved;
    try {
      this.saved = savedPush.parse(JSON.parse(readFileSync(this.file, 'utf8')));
      return this.saved;
    } catch {
      const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
      const { x = '', y = '' } = publicKey.export({ format: 'jwk' });
      const point = Buffer.concat([Buffer.from([4]), Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')]);
      const made = { privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(), publicKey: point.toString('base64url'), devices: [] };
      this.save(made);
      return made;
    }
  }

  private save(next: SavedPush): void {
    mkdirSync(path.dirname(this.file), { recursive: true });
    writeFileSync(`${this.file}.tmp`, JSON.stringify(next), { mode: 0o600 });
    renameSync(`${this.file}.tmp`, this.file);
    this.saved = next;
  }
}
