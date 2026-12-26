/**
 * The change between Chat and Agents: the new section glides in from its side. The browser runs this on the graphics card by
 * itself, which is smoother than a library that computes every step in JavaScript, and it works on iPhones too.
 */
interface Variant {
  /** Where the section comes from: sideways in the direction of the change, and up or down, in pixels. */
  side: number;
  rise: number;
  scale: number;
  /** A slight turn, in degrees. */
  turn: number;
  /** How strongly it swings past its place, from 0 to 1. */
  swing: number;
  ms: number;
}

/** All the same movement, with small differences, so that it never feels mechanical. */
export const VARIANTS: Variant[] = [
  { side: 56, rise: 0, scale: 1, turn: 0, swing: 0.25, ms: 420 },
  { side: 44, rise: 10, scale: 0.99, turn: 0, swing: 0.3, ms: 440 },
  { side: 44, rise: -10, scale: 0.99, turn: 0, swing: 0.2, ms: 440 },
  { side: 64, rise: 0, scale: 0.975, turn: 0, swing: 0.15, ms: 460 },
  { side: 36, rise: 6, scale: 0.965, turn: 0.4, swing: 0.3, ms: 480 },
  { side: 52, rise: 4, scale: 1.01, turn: 0, swing: 0.1, ms: 400 },
  { side: 70, rise: 0, scale: 1, turn: 0.5, swing: 0.2, ms: 460 },
  { side: 40, rise: -6, scale: 0.98, turn: -0.4, swing: 0.35, ms: 500 },
];

const STEPS = 24;

/** The curve of a spring as a list of points, which browsers understand as an easing. */
export function springEasing(swing: number): string {
  const damping = 1 - swing * 0.45;
  const speed = 9;
  const wave = speed * Math.sqrt(1 - damping ** 2);
  const at = (t: number) => 1 - Math.exp(-damping * speed * t) * (Math.cos(wave * t) + ((damping * speed) / (wave || 1)) * Math.sin(wave * t));
  const points = Array.from({ length: STEPS + 1 }, (_, i) => (i === STEPS ? 1 : Number(at(i / STEPS).toFixed(4))));
  return `linear(${points.join(', ')})`;
}

let last = -1;

/** A variant by chance, but never the same twice in a row. */
export function nextVariant(chance = Math.random()): Variant {
  const step = 1 + Math.floor(chance * (VARIANTS.length - 1));
  last = (last + step + VARIANTS.length) % VARIANTS.length;
  return VARIANTS[last] ?? { side: 56, rise: 0, scale: 1, turn: 0, swing: 0.25, ms: 420 };
}

/** Lets a section glide in. `direction` is 1 from the right and -1 from the left. */
export function glideIn(element: Element, direction: 1 | -1): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const { side, rise, scale, turn, swing, ms } = nextVariant();
  const easing = CSS.supports('transition-timing-function', 'linear(0, 1)') ? springEasing(swing) : 'cubic-bezier(0.22, 1, 0.36, 1)';
  element.animate([{ transform: `translate3d(${side * direction}px, ${rise}px, 0) scale(${scale}) rotate(${turn * direction}deg)` }, { transform: 'none' }], { duration: ms, easing });
  element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms * 0.6, easing: 'ease-out' });
}

/** Opens a page such as Settings like a sheet that comes up, and lets the chat come back from behind when it closes. Its parts follow one after another in styles.css. */
export function openPage(element: Element, isClosing: boolean): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const easing = CSS.supports('transition-timing-function', 'linear(0, 1)') ? springEasing(isClosing ? 0.1 : 0.2) : 'cubic-bezier(0.22, 1, 0.36, 1)';
  element.animate([{ transform: isClosing ? 'scale(0.97)' : 'translate3d(0, 34px, 0) scale(0.985)' }, { transform: 'none' }], { duration: isClosing ? 320 : 420, easing });
  element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
}
