import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP_MS = 30_000;

/** A new secret for an authenticator app, in the spelling those apps expect. */
export const newSecret = (): string => [...randomBytes(32)].map((byte) => ALPHABET.charAt(byte % 32)).join('');

function decode(secret: string): Buffer {
  let bits = '';
  for (const letter of secret) bits += ALPHABET.indexOf(letter).toString(2).padStart(5, '0');
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
}

/** The six digits that an authenticator app shows during one period of 30 seconds (RFC 6238). */
export function codeFor(secret: string, period: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(period));
  const hash = createHmac('sha1', decode(secret)).update(counter).digest();
  const start = hash.readUInt8(hash.length - 1) & 15;
  return String((hash.readUInt32BE(start) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

export const periodAt = (time: number): number => Math.floor(time / STEP_MS);

/** The period that a code belongs to, if it is right. The one before counts too, because typing takes time and clocks differ. */
export function matchCode(secret: string, code: string, time: number): number | undefined {
  if (!/^\d{6}$/.test(code)) return undefined;
  const now = periodAt(time);
  return [now, now - 1, now + 1].find((period) => timingSafeEqual(Buffer.from(codeFor(secret, period)), Buffer.from(code)));
}
