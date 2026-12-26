import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { HttpError } from '../httpError.js';
import { matchCode, newSecret } from './oneTimeCode.js';

export const MIN_PASSWORD = 12;
const HOUR_MS = 60 * 60_000;
/** Signed out after this long without use, and after this long in any case. */
const IDLE_MS = 12 * HOUR_MS;
const LONGEST_MS = 7 * 24 * HOUR_MS;
/** Wrong passwords that are free. After that, every further one doubles the wait. */
const FREE_TRIES = 5;
const FIRST_WAIT_MS = 60_000;
const LONGEST_WAIT_MS = HOUR_MS;
/** Makes guessing slow and expensive, also for someone who stole the file: 32 MB of memory for every guess. */
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}$/;

const savedLogin = z.object({ salt: z.string(), hash: z.string(), hosts: z.array(z.string()), codeSecret: z.string().optional() });
type SavedLogin = z.infer<typeof savedLogin>;

const derive = (password: string, salt: string): Promise<Buffer> =>
  new Promise((resolve, reject) => scrypt(password.normalize('NFKC'), Buffer.from(salt, 'hex'), 32, COST, (error, key) => {
    if (error) reject(error);
    else resolve(key);
  }));

const fingerprint = (token: string) => createHash('sha256').update(token).digest('hex');

/**
 * The password of the app, who is signed in, and the addresses it may be reached at. Without a password, only this
 * computer and phones that scanned the QR code get in.
 */
export class Login {
  private saved?: SavedLogin;
  /** Only fingerprints of the tokens. Restarting the app signs everyone out. */
  private readonly sessions = new Map<string, { since: number; usedAt: number; isPhone: boolean }>();
  private wrong = 0;
  private lockedUntil = 0;
  private pendingSecret?: string;
  /** A code only works once. */
  private lastPeriod = 0;

  constructor(private readonly file: string, private readonly now: () => number = Date.now) {
    let text: string;
    try {
      text = readFileSync(file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    }
    // A damaged file must stop the app. Starting without a login would open the door.
    try {
      this.saved = savedLogin.parse(JSON.parse(text));
    } catch {
      throw new Error(`The login file is damaged: ${file}. Set a new password with: npm run password`);
    }
  }

  get isOn(): boolean {
    return this.saved !== undefined;
  }

  get hosts(): string[] {
    return this.saved?.hosts ?? [];
  }

  get needsCode(): boolean {
    return this.saved?.codeSecret !== undefined;
  }

  /** Sets a new password and signs everyone out. */
  async setPassword(password: string): Promise<void> {
    if (password.length < MIN_PASSWORD) throw new HttpError(400, `Use at least ${MIN_PASSWORD} characters`);
    if (new Set(password).size < 5) throw new HttpError(400, 'Use more different characters');
    const salt = randomBytes(16).toString('hex');
    const hash = (await derive(password, salt)).toString('hex');
    this.save({ hosts: [], ...this.saved, salt, hash });
    this.sessions.clear();
  }

  setHosts(hosts: string[]): void {
    if (!this.saved) throw new HttpError(400, 'Set a password first');
    const names = hosts.map((host) => host.trim().toLowerCase());
    const wrong = names.find((host) => !HOST.test(host));
    if (wrong !== undefined) throw new HttpError(400, `This is not an address such as my-pc.example.ts.net: ${wrong}`);
    this.save({ ...this.saved, hosts: [...new Set(names)] });
  }

  /** Removes the password. The app then only answers on its own computer again. */
  turnOff(): void {
    rmSync(this.file, { force: true });
    this.saved = undefined;
    this.sessions.clear();
  }

  /** The secret for an authenticator app. It counts from the first right code on, so that nobody locks themselves out. */
  prepareCode(): string {
    this.pendingSecret = newSecret();
    return this.pendingSecret;
  }

  confirmCode(code: string): void {
    if (!this.saved || !this.pendingSecret) throw new HttpError(400, 'Start again');
    const period = matchCode(this.pendingSecret, code, this.now());
    if (period === undefined) throw new HttpError(400, 'That code is not right. Check the clock of your phone.');
    this.lastPeriod = period;
    this.save({ ...this.saved, codeSecret: this.pendingSecret });
    this.pendingSecret = undefined;
  }

  removeCode(): void {
    if (this.saved) this.save({ ...this.saved, codeSecret: undefined });
  }

  /** Checks the password, and the code if there is one. Counts wrong tries, also for changes in Settings. */
  async verify(password: string, code = ''): Promise<void> {
    const { saved } = this;
    if (!saved) throw new HttpError(400, 'There is no password');
    const wait = this.lockedUntil - this.now();
    if (wait > 0) throw new HttpError(429, `Too many wrong tries. Try again in ${Math.ceil(wait / 60_000)} min.`);
    // Counted before the slow check, so that many tries at the same moment do not all go through.
    this.countWrong();
    const isRight = timingSafeEqual(await derive(password, saved.salt), Buffer.from(saved.hash, 'hex'));
    const period = saved.codeSecret === undefined ? undefined : matchCode(saved.codeSecret, code, this.now());
    const isCodeRight = saved.codeSecret === undefined || (period !== undefined && period > this.lastPeriod);
    // One answer for both, so that nobody learns that the password alone was right.
    if (!isRight || !isCodeRight) throw new HttpError(401, saved.codeSecret === undefined ? 'Wrong password' : 'Wrong password or code');
    if (period !== undefined) this.lastPeriod = period;
    this.wrong = 0;
    this.lockedUntil = 0;
  }

  /** Returns the token for the cookie. */
  async signIn(password: string, code?: string): Promise<string> {
    await this.verify(password, code);
    return this.newSession();
  }

  /** Phones that scanned the QR code need no password, so they are kept apart and leave when the link is closed. */
  newSession(isPhone = false): string {
    const token = randomBytes(32).toString('base64url');
    this.sessions.set(fingerprint(token), { since: this.now(), usedAt: this.now(), isPhone });
    return token;
  }

  /** Without a password, everybody at this computer is signed in, but nobody who comes from somewhere else. */
  isSignedIn(token: string | undefined, isLocal: boolean): boolean {
    if (!this.isOn && isLocal) return true;
    if (!token) return false;
    const key = fingerprint(token);
    const session = this.sessions.get(key);
    if (!session) return false;
    const now = this.now();
    if (now - session.usedAt > IDLE_MS || now - session.since > LONGEST_MS) {
      this.sessions.delete(key);
      return false;
    }
    session.usedAt = now;
    return true;
  }

  signOut(token: string | undefined): void {
    if (token) this.sessions.delete(fingerprint(token));
  }

  signOutPhones(): void {
    for (const [key, { isPhone }] of this.sessions) if (isPhone) this.sessions.delete(key);
  }

  signOutEveryone(): void {
    this.sessions.clear();
  }

  private countWrong(): void {
    this.wrong++;
    if (this.wrong >= FREE_TRIES) this.lockedUntil = this.now() + Math.min(FIRST_WAIT_MS * 2 ** (this.wrong - FREE_TRIES), LONGEST_WAIT_MS);
  }

  private save(next: SavedLogin): void {
    mkdirSync(path.dirname(this.file), { recursive: true });
    const temporary = `${this.file}.tmp`;
    writeFileSync(temporary, JSON.stringify(next), { mode: 0o600 });
    renameSync(temporary, this.file);
    this.saved = next;
  }
}
