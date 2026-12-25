export interface Point {
  x: number;
  y: number;
}
export interface Flight {
  x: number;
  y: number;
  z: number;
  spin: number;
}

/** Slowest speed of a cube that was hit, in cube sizes per second. Fast enough to leave the screen before the intro ends. */
const MIN_SPEED = 34;
const MAX_SPEED = 80;

/** Whether the mouse passed a point on its way. Checks the whole way, because a fast mouse skips many pixels. */
export function passes(at: Point, from: Point, to: Point, reach: number): boolean {
  const way = { x: to.x - from.x, y: to.y - from.y };
  const length = way.x ** 2 + way.y ** 2;
  const share = length === 0 ? 0 : Math.min(1, Math.max(0, ((at.x - from.x) * way.x + (at.y - from.y) * way.y) / length));
  return Math.hypot(from.x + way.x * share - at.x, from.y + way.y * share - at.y) <= reach;
}

/** The speed of a cube after the mouse hit it: mostly along with the mouse, and a little to its own side. `chance` is from 0 to 1. */
export function knock(from: Point, to: Point, seconds: number, chance: number): Flight {
  const way = { x: to.x - from.x, y: to.y - from.y };
  const length = Math.hypot(way.x, way.y);
  const angle = (length > 0 ? Math.atan2(way.y, way.x) : chance * Math.PI * 2) + (chance - 0.5) * 1.1;
  const speed = Math.min(MAX_SPEED, Math.max(MIN_SPEED, length / Math.max(seconds, 0.008))) * (0.85 + chance * 0.3);
  return { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed, z: (chance - 0.35) * 14, spin: 4 + chance * 12 };
}
