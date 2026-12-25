/** Where one dot is: across, up, towards the viewer. */
export type Place = [x: number, y: number, z: number];

export interface Motion {
  name: string;
  dots: number;
  /** The place of dot `i`. `chance` is a fixed random number from 0 to 1 for this dot, and `k` its share of the way through the list. */
  place: (i: number, k: number, chance: number, seconds: number) => Place;
}

const TURN = Math.PI * 2;
/** Moves a dot along a line and back to its start, from -reach to +reach. */
const loop = (start: number, seconds: number, speed: number, reach: number) => ((start * 2 * reach + seconds * speed) % (2 * reach)) - reach;

/** Quiet movements for the welcome screen on days without a holiday. All are slow and stay behind the text. */
export const MOTIONS: Motion[] = [
  { name: 'fireflies', dots: 60, place: (i, k, c, s) => [(c - 0.5) * 26 + Math.sin(s * 0.3 + i) * 1.6, Math.sin(k * 40) * 7 + Math.cos(s * 0.24 + i * 2) * 1.4, -c * 8] },
  { name: 'stars', dots: 160, place: (i, k, c, s) => [Math.sin(i * 12.9) * 14, Math.cos(i * 78.2) * 9, loop(c, s, 0.5, 12) - 6 - k] },
  { name: 'sea', dots: 220, place: (i, _k, _c, s) => { const x = (i % 22) - 10.5; const z = Math.floor(i / 22); return [x * 1.5, -5 + Math.sin(x * 0.5 + s * 0.6) * 0.6 + Math.cos(z * 0.7 + s * 0.45) * 0.6, -z * 1.4]; } },
  { name: 'rings', dots: 150, place: (i, k, _c, s) => { const ring = i % 3; const a = k * TURN * 3 + s * 0.08 * (ring + 1); return [Math.cos(a) * (6 + ring * 2.4), Math.sin(a) * (4 + ring * 1.4), Math.sin(a + ring) * 3 - 5]; } },
  { name: 'bubbles', dots: 70, place: (i, k, c, s) => [Math.sin(i * 7.3) * 14 + Math.sin(s * 0.5 + i) * 0.5, loop(k, s, 0.35 + c * 0.35, 9), -c * 9] },
  { name: 'snow', dots: 110, place: (i, k, c, s) => [Math.sin(i * 5.1) * 15 + Math.sin(s * 0.3 + i) * 0.8, -loop(k, s, 0.4 + c * 0.4, 9), -c * 10] },
  { name: 'galaxy', dots: 220, place: (i, k, c, s) => { const r = 1.5 + k * 10; const a = (i % 2) * Math.PI + k * 5 + s * 0.06; return [Math.cos(a) * r + c * 1.2, Math.sin(a) * r * 0.45 + c, Math.sin(a) * r * 0.4 - 6]; } },
  { name: 'helix', dots: 140, place: (i, k, _c, s) => { const a = k * TURN * 3 + s * 0.25 + (i % 2) * Math.PI; return [(k - 0.5) * 30, Math.sin(a) * 3.2, Math.cos(a) * 3.2 - 6]; } },
  { name: 'breath', dots: 200, place: (i, k, _c, s) => { const r = 6.5 + Math.sin(s * 0.4) * 0.9; const up = 1 - 2 * k; const flat = Math.sqrt(1 - up * up); const a = i * 2.4 + s * 0.06; return [Math.cos(a) * flat * r * 1.3, up * r, Math.sin(a) * flat * r - 6]; } },
  { name: 'ribbon', dots: 200, place: (i, k, _c, s) => { const x = (k - 0.5) * 32; const lane = (i % 4) * 0.5; return [x, 3 + lane + Math.sin(x * 0.25 + s * 0.3) * 2 + Math.sin(x * 0.11 - s * 0.2) * 1.5, -4 - lane * 2]; } },
];

const MINUTES_EACH = 10;

/** Which animation of a list to show. A new one comes after every ten minutes of using the app. */
export const motionAfter = (minutesUsed: number, count: number): number => Math.floor(minutesUsed / MINUTES_EACH) % count;
