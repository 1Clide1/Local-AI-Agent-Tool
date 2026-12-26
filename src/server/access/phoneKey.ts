import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const VALID_MS = 10 * 60_000;
/** The code on the screen changes before it gets too old to be scanned in peace. */
const FRESH_MS = 8 * 60_000;

const digest = (text: string): Buffer => createHash('sha256').update(text).digest();

/** The secret inside the QR code. Whoever can see the screen may scan it, once, and is signed in without a password. */
export class PhoneKey {
  private current?: { key: string; madeAt: number };

  constructor(private readonly now: () => number = Date.now) {}

  /** The same key until it was used or gets old. */
  show(): string {
    if (!this.current || this.now() - this.current.madeAt > FRESH_MS) this.current = { key: randomBytes(16).toString('base64url'), madeAt: this.now() };
    return this.current.key;
  }

  /** Whether this is the key. It works once. */
  use(key: string): boolean {
    const { current } = this;
    if (!current || this.now() - current.madeAt > VALID_MS || !timingSafeEqual(digest(key), digest(current.key))) return false;
    this.current = undefined;
    return true;
  }

  forget(): void {
    this.current = undefined;
  }
}
