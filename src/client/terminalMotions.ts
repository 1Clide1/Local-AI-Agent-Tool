import { must } from '../shared/must.js';

/** What one character does: across, up, towards the viewer, its number in `GLYPHS`, and how bright it is from 0 to 1. */
export type Sign = [x: number, y: number, z: number, glyph: number, light: number];

export interface TerminalMotion {
  name: string;
  signs: number;
  place: (i: number, chance: number, seconds: number) => Sign;
}

/** From empty to full, as old programs drew light and shadow with text. */
const SHADES = ' .:-=+*#%@';
const CODE = '0123456789ABCDEF<>/\\|$&{}[]();_!?~^';
export const GLYPHS = SHADES + CODE;

const TURN = Math.PI * 2;
/** The screen is a grid of characters, as in a real terminal. */
const CELL_X = 0.5;
const CELL_Y = 0.46;
const snap = (value: number, cell: number) => Math.round(value / cell) * cell;
const shade = (light: number) => Math.round(Math.min(1, Math.max(0, light)) * (SHADES.length - 1));
/** A fixed random number from 0 to 1. */
const random = (seed: number) => { const n = Math.sin(seed * 127.1 + 11.7) * 43758.5; return n - Math.floor(n); };

const RAIN = { columns: 56, rows: 28, tail: 15 };
const WAVES = { columns: 58, rows: 27 };
const DONUT = { around: 74, tube: 20, radius: 7, thickness: 1.6 };
const SIGNAL = { columns: 60, traces: 3 };
const EDGES = [[0, 1], [1, 3], [3, 2], [2, 0], [4, 5], [5, 7], [7, 6], [6, 4], [0, 4], [1, 5], [2, 6], [3, 7]] as const;
const PER_EDGE = 26;

function rain(i: number, chance: number, seconds: number): Sign {
  const column = i % RAIN.columns;
  const row = Math.floor(i / RAIN.columns);
  const speed = 2.5 + random(column) * 4;
  const head = (random(column + 99) * 80 + seconds * speed) % (RAIN.rows + RAIN.tail + random(column + 7) * 25);
  const behind = head - row;
  const light = behind < 0 || behind > RAIN.tail ? 0 : behind < 1 ? 1 : 0.75 * (1 - behind / RAIN.tail);
  const letter = Math.floor(random(i + Math.floor(seconds * 0.4 + chance * 10)) * CODE.length);
  return [(column - (RAIN.columns - 1) / 2) * CELL_X, ((RAIN.rows - 1) / 2 - row) * CELL_Y, 0, SHADES.length + letter, light];
}

function stars(i: number, chance: number, seconds: number): Sign {
  const near = (chance + seconds * 0.035) % 1;
  return [(random(i) - 0.5) * 34, (random(i + 500) - 0.5) * 20, near * 28 - 22, GLYPHS.indexOf(near < 0.6 ? '.' : near < 0.85 ? '+' : '*'), Math.min(1, near * 1.6)];
}

function donut(i: number, seconds: number): Sign {
  const a = (Math.floor(i / DONUT.tube) / DONUT.around) * TURN + seconds * 0.12;
  const b = ((i % DONUT.tube) / DONUT.tube) * TURN + seconds * 0.35;
  const tilt = 1.02 + Math.sin(seconds * 0.17) * 0.16;
  const out = DONUT.radius + DONUT.thickness * Math.cos(b);
  const turn = (x: number, y: number, z: number) => [x, y * Math.cos(tilt) - z * Math.sin(tilt), y * Math.sin(tilt) + z * Math.cos(tilt)] as const;
  const [x, y, z] = turn(Math.cos(a) * out, Math.sin(a) * out, Math.sin(b) * DONUT.thickness);
  const [, up, front] = turn(Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b));
  // The far side of the ring is hidden, as on a solid object.
  const light = front <= 0 ? 0 : 0.25 + 0.75 * Math.max(0, up * 0.7 + front * 0.5);
  // Lower and further back, because the near half looks larger.
  return [x, y - 1.5, z - 6.5, shade(light), light];
}

function waves(i: number, seconds: number): Sign {
  const x = (i % WAVES.columns) - (WAVES.columns - 1) / 2;
  const y = (WAVES.rows - 1) / 2 - Math.floor(i / WAVES.columns);
  const height = Math.sin(x * 0.17 + seconds * 0.4) + Math.sin(y * 0.31 - seconds * 0.3) + Math.sin(Math.hypot(x * 0.6, y) * 0.32 - seconds * 0.5);
  const light = Math.max(0, height / 3);
  return [x * CELL_X, y * CELL_Y, 0, shade(light), light];
}

const TRACES = [{ middle: 3.7, thickness: 0.7, light: 0.95 }, { middle: -3.7, thickness: 0.55, light: 0.75 }, { middle: 0, thickness: 0.2, light: 0.35 }];

function signal(i: number, seconds: number): Sign {
  const trace = i % SIGNAL.traces;
  const x = (Math.floor(i / SIGNAL.traces) - (SIGNAL.columns - 1) / 2) * CELL_X;
  const swing = Math.sin(x * 0.55 + seconds * (0.7 + trace * 0.2)) * 1.1 + Math.sin(x * (1.1 + trace * 0.35) - seconds * 0.5) * 0.5;
  // One line above, one below and a faint one behind the greeting.
  const { middle, thickness, light } = must(TRACES[trace], 'line');
  return [x, snap(middle + swing, CELL_Y), 0, shade(thickness), light];
}

function cube(i: number, seconds: number): Sign {
  const isInner = i >= EDGES.length * PER_EDGE;
  const edge = must(EDGES[Math.floor(i / PER_EDGE) % EDGES.length], 'edge of the cube');
  const share = (i % PER_EDGE) / PER_EDGE;
  const half = isInner ? 2.2 : 4.6;
  const corner = (n: number, axis: number) => ((n >> axis) & 1 ? half : -half);
  const [x0, y0, z0] = [0, 1, 2].map((axis) => corner(edge[0], axis) * (1 - share) + corner(edge[1], axis) * share) as [number, number, number];
  const a = seconds * (isInner ? -0.16 : 0.12);
  const b = 0.5 + Math.sin(seconds * 0.11) * 0.3;
  const x = x0 * Math.cos(a) + z0 * Math.sin(a);
  const z1 = z0 * Math.cos(a) - x0 * Math.sin(a);
  const y = y0 * Math.cos(b) - z1 * Math.sin(b);
  const z = y0 * Math.sin(b) + z1 * Math.cos(b);
  const light = 0.3 + 0.7 * ((z + 8) / 16);
  return [x * 1.5, y, z - 6, shade(light), light];
}

/** Moving text for the welcome screen in terminal style. Quiet, and darker in the middle, so that the greeting stays readable. */
export const TERMINAL_MOTIONS: TerminalMotion[] = [
  { name: 'rain', signs: RAIN.columns * RAIN.rows, place: (i, chance, seconds) => rain(i, chance, seconds) },
  { name: 'donut', signs: DONUT.around * DONUT.tube, place: (i, _chance, seconds) => donut(i, seconds) },
  { name: 'stars', signs: 320, place: (i, chance, seconds) => stars(i, chance, seconds) },
  { name: 'waves', signs: WAVES.columns * WAVES.rows, place: (i, _chance, seconds) => waves(i, seconds) },
  { name: 'cube', signs: EDGES.length * PER_EDGE * 2, place: (i, _chance, seconds) => cube(i, seconds) },
  { name: 'signal', signs: SIGNAL.columns * SIGNAL.traces, place: (i, _chance, seconds) => signal(i, seconds) },
];
