/** Nearly square, and clearly rounded, in pixels. */
const SQUARE = [0, 2] as const;
const ROUND = [7, 12] as const;

/**
 * Corners by chance, so that no two buttons are quite the same: one to three of the four are a little rounded, and the others stay square.
 * They are written like border-radius: top left, top right, bottom right, bottom left.
 */
export function randomCorners(chance: () => number = Math.random): string {
  const pick = ([least, most]: readonly [number, number]) => Math.round(least + chance() * (most - least));
  const rounded = Array.from({ length: 4 }, () => chance() < 0.5);
  const count = rounded.filter(Boolean).length;
  const turned = Math.min(3, Math.floor(chance() * 4));
  if (count === 0 || count === 4) rounded[turned] = count === 0;
  return rounded.map((isRound) => `${pick(isRound ? ROUND : SQUARE)}px`).join(' ');
}
