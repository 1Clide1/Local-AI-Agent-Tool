/** One place where the mouse was. */
export interface Spot {
  x: number;
  y: number;
  /** When it was there, in milliseconds. */
  at: number;
  /** A fixed random number from 0 to 1. */
  chance: number;
}

export interface Ring {
  x: number;
  y: number;
  at: number;
}

export type TrailKind = 'dark' | 'light' | 'terminal';

interface Trail {
  /** How long a spot stays visible. */
  lifeMs: number;
  /** A new spot comes after the mouse moved this many pixels. */
  step: number;
  draw: (pen: CanvasRenderingContext2D, spots: Spot[], now: number, colors: string[]) => void;
}

const TURN = Math.PI * 2;
const SIGNS = '01<>/_#+=$';
/** Width of a character, so that the signs stand in columns like in a real terminal. */
const CELL = 13;

/** From 1 for a new spot to 0 for one that is gone. */
const strength = (spot: Spot, now: number, lifeMs: number): number => Math.max(0, 1 - (now - spot.at) / lifeMs);

/** A band of light that gets thinner towards its end, with a soft glow around it. */
function light(pen: CanvasRenderingContext2D, spots: Spot[], now: number, [first = '#a884f3', second = '#ff9fd6']: string[]): void {
  pen.globalCompositeOperation = 'lighter';
  pen.lineCap = 'round';
  // The glow is the same line again, wider and fainter. Real blur would cost much more.
  for (const [width, alpha] of [[15, 0.05], [7, 0.13], [2.4, 0.6]] as const) {
    for (let i = 1; i < spots.length; i++) {
      const [a, b] = [spots[i - 1], spots[i]];
      if (!a || !b) continue;
      const s = strength(b, now, 480);
      if (s <= 0) continue;
      pen.globalAlpha = alpha * s;
      pen.strokeStyle = s > 0.55 ? first : second;
      pen.lineWidth = width * (0.25 + s * 0.75);
      pen.beginPath();
      pen.moveTo(a.x, a.y);
      pen.lineTo(b.x, b.y);
      pen.stroke();
    }
  }
}

/** Drops of watercolor that spread and dry. */
function ink(pen: CanvasRenderingContext2D, spots: Spot[], now: number, colors: string[]): void {
  pen.globalCompositeOperation = 'multiply';
  for (const spot of spots) {
    const s = strength(spot, now, 720);
    if (s <= 0) continue;
    pen.globalAlpha = 0.2 * s;
    pen.fillStyle = colors[Math.floor(spot.chance * colors.length)] ?? '#a58ae0';
    pen.beginPath();
    pen.arc(spot.x + (spot.chance - 0.5) * 9, spot.y + (1 - s) * 7 * (spot.chance - 0.3), 2.5 + (1 - s) * 9 + spot.chance * 3, 0, TURN);
    pen.fill();
  }
}

/** Characters that light up where the mouse was, and go out. */
function signs(pen: CanvasRenderingContext2D, spots: Spot[], now: number, [first = '#5fe08a', bright = '#eafff0']: string[]): void {
  pen.globalCompositeOperation = 'source-over';
  pen.font = "13px Consolas, Menlo, 'DejaVu Sans Mono', monospace";
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  const used = new Set<string>();
  for (const spot of spots.toReversed()) {
    const s = strength(spot, now, 620);
    const [column, row] = [Math.round(spot.x / CELL), Math.round(spot.y / (CELL * 1.3))];
    const cell = `${column} ${row}`;
    if (s <= 0 || used.has(cell)) continue;
    used.add(cell);
    pen.globalAlpha = 0.8 * s;
    pen.fillStyle = s > 0.85 ? bright : first;
    // Changes a few times while it fades, like a display that is being written.
    pen.fillText(SIGNS[Math.floor(spot.chance * SIGNS.length + (1 - s) * 4) % SIGNS.length] ?? '0', column * CELL, row * CELL * 1.3);
  }
}

export const TRAILS: Record<TrailKind, Trail> = {
  dark: { lifeMs: 480, step: 3, draw: light },
  light: { lifeMs: 720, step: 7, draw: ink },
  terminal: { lifeMs: 620, step: 9, draw: signs },
};

export const RING_MS = 420;

/** A ring where the mouse was clicked. In the terminal it is a square. */
export function drawRing(pen: CanvasRenderingContext2D, { x, y, at }: Ring, now: number, kind: TrailKind, color: string): void {
  const t = Math.min(1, (now - at) / RING_MS);
  const size = 5 + 19 * (1 - (1 - t) ** 3);
  pen.globalCompositeOperation = 'source-over';
  pen.globalAlpha = 0.55 * (1 - t);
  pen.strokeStyle = color;
  pen.lineWidth = 1.8;
  pen.beginPath();
  if (kind === 'terminal') pen.rect(x - size, y - size, size * 2, size * 2);
  else pen.arc(x, y, size, 0, TURN);
  pen.stroke();
}

/** Drops what has faded. Returns true while there is something to draw. */
export function keepVisible(spots: Spot[], rings: Ring[], now: number, lifeMs: number): boolean {
  while (spots[0] && now - spots[0].at > lifeMs) spots.shift();
  while (rings[0] && now - rings[0].at > RING_MS) rings.shift();
  return spots.length > 0 || rings.length > 0;
}
