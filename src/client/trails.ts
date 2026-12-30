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

export type TrailKind = 'neo' | 'y2k' | 'terminal';

interface Trail {
  /** How long a spot stays visible. */
  lifeMs: number;
  /** A new spot comes after the mouse moved this many pixels. */
  step: number;
  draw: (pen: CanvasRenderingContext2D, spots: Spot[], now: number, colors: string[]) => void;
}

const SIGNS = '01<>/_#+=$';
/** Width of a character, so that the signs stand in columns like in a real terminal. */
const CELL = 13;

/** From 1 for a new spot to 0 for one that is gone. */
const strength = (spot: Spot, now: number, lifeMs: number): number => Math.max(0, 1 - (now - spot.at) / lifeMs);

/** Hard squares with a second square behind them, like the shadows of neobrutalism. */
function blocks(pen: CanvasRenderingContext2D, spots: Spot[], now: number, colors: string[]): void {
  const [first = '#a884f3', second = '#c9b3ff', , ink = '#140d20'] = colors;
  pen.globalCompositeOperation = 'source-over';
  for (const spot of spots) {
    const s = strength(spot, now, 520);
    if (s <= 0) continue;
    const size = 5 + spot.chance * 5;
    pen.globalAlpha = 0.85 * s;
    pen.fillStyle = ink;
    pen.fillRect(spot.x - size / 2 + 3, spot.y - size / 2 + 3, size, size);
    pen.fillStyle = spot.chance > 0.5 ? first : second;
    pen.fillRect(spot.x - size / 2, spot.y - size / 2, size, size);
  }
}

/** Stars that twinkle and fade, like the shine of Y2K. */
function stars(pen: CanvasRenderingContext2D, spots: Spot[], now: number, [first = '#ff86dc', second = '#8ce8ff', shine = '#ffffff']: string[]): void {
  pen.globalCompositeOperation = 'lighter';
  for (const spot of spots) {
    const s = strength(spot, now, 640);
    if (s <= 0) continue;
    const size = 3 + spot.chance * 5 * s;
    pen.globalAlpha = 0.8 * s;
    pen.fillStyle = s > 0.7 ? shine : spot.chance > 0.5 ? first : second;
    pen.beginPath();
    pen.moveTo(spot.x, spot.y - size);
    pen.lineTo(spot.x + size * 0.28, spot.y - size * 0.28);
    pen.lineTo(spot.x + size, spot.y);
    pen.lineTo(spot.x + size * 0.28, spot.y + size * 0.28);
    pen.lineTo(spot.x, spot.y + size);
    pen.lineTo(spot.x - size * 0.28, spot.y + size * 0.28);
    pen.lineTo(spot.x - size, spot.y);
    pen.lineTo(spot.x - size * 0.28, spot.y - size * 0.28);
    pen.closePath();
    pen.fill();
  }
}

/** Characters that light up where the mouse was, and go out. */
function signs(pen: CanvasRenderingContext2D, spots: Spot[], now: number, colors: string[]): void {
  const [first = '#5fe08a', , bright = '#eafff0'] = colors;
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
  neo: { lifeMs: 520, step: 6, draw: blocks },
  y2k: { lifeMs: 640, step: 5, draw: stars },
  terminal: { lifeMs: 620, step: 9, draw: signs },
};

export const RING_MS = 420;

/** The trail of the present look. Terminal wins over the others. */
export function trailKind(classList: { contains: (name: string) => boolean }): TrailKind {
  return classList.contains('terminal') ? 'terminal' : classList.contains('y2k') ? 'y2k' : 'neo';
}

/** A mark where the mouse was clicked. Neobrutalism and the terminal use a square, Y2K a star. */
export function drawRing(pen: CanvasRenderingContext2D, { x, y, at }: Ring, now: number, kind: TrailKind, color: string): void {
  const t = Math.min(1, (now - at) / RING_MS);
  const size = 5 + 19 * (1 - (1 - t) ** 3);
  pen.globalCompositeOperation = 'source-over';
  pen.globalAlpha = 0.55 * (1 - t);
  pen.strokeStyle = color;
  pen.lineWidth = 1.8;
  pen.beginPath();
  if (kind === 'y2k') {
    pen.moveTo(x, y - size);
    pen.lineTo(x + size * 0.28, y - size * 0.28);
    pen.lineTo(x + size, y);
    pen.lineTo(x + size * 0.28, y + size * 0.28);
    pen.lineTo(x, y + size);
    pen.lineTo(x - size * 0.28, y + size * 0.28);
    pen.lineTo(x - size, y);
    pen.lineTo(x - size * 0.28, y - size * 0.28);
    pen.closePath();
  } else pen.rect(x - size, y - size, size * 2, size * 2);
  pen.stroke();
}

/** Drops what has faded. Returns true while there is something to draw. */
export function keepVisible(spots: Spot[], rings: Ring[], now: number, lifeMs: number): boolean {
  while (spots[0] && now - spots[0].at > lifeMs) spots.shift();
  while (rings[0] && now - rings[0].at > RING_MS) rings.shift();
  return spots.length > 0 || rings.length > 0;
}
