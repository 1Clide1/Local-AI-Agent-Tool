/** Only the end of a text is looked at, so that long answers cost nothing. */
const LOOK_BACK = 6_000;
const PIECE = 120;
const TIMES = 8;
/** Somebody may ask for the same line fifty times, and files hold repeated rows. A stuck model goes on for much longer. */
export const LONG_TEXT = 6_000;
export const LONG_INPUT = 12_000;

/** Whether a model is stuck and writes the same thing again and again. Small models sometimes do, and never stop by themselves. */
export function repeatsItself(text: string, from = LONG_TEXT): boolean {
  if (text.length < from) return false;
  const end = text.slice(-LOOK_BACK);
  const piece = end.slice(-PIECE);
  const found = end.split(piece).length - 1;
  if (found < TIMES) return false;
  // Similar rows share pieces too, but then most of the text between them differs.
  const period = end.length - PIECE - end.lastIndexOf(piece, end.length - PIECE - 1);
  return found * Math.max(period, PIECE) >= LOOK_BACK / 2;
}
