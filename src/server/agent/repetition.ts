/** Only the end of a text is looked at, so that long answers cost nothing. */
const LOOK_BACK = 6_000;
const PIECE = 120;
const TIMES = 8;
/** Somebody may ask for the same line fifty times, and files hold repeated rows. A stuck model goes on for much longer. */
export const LONG_TEXT = 6_000;
export const LONG_INPUT = 12_000;

/** A row of the same few signs has no purpose at this length, neither in a text nor in a file. */
const LONG_ROW = 3_000;
const FEW_SIGNS = 40;

/** Whether the end of a text is nothing but one short piece, over and over. */
function isOneRow(text: string): boolean {
  if (text.length < LONG_ROW) return false;
  const end = text.slice(-LONG_ROW);
  for (let period = 1; period <= FEW_SIGNS; period++) if (end.startsWith(end.slice(period))) return true;
  return false;
}

/** Whether a model is stuck and writes the same thing again and again. Small models sometimes do, and never stop by themselves. */
export function repeatsItself(text: string, from = LONG_TEXT): boolean {
  if (isOneRow(text)) return true;
  if (text.length < from) return false;
  const end = text.slice(-LOOK_BACK);
  const piece = end.slice(-PIECE);
  const found = end.split(piece).length - 1;
  if (found < TIMES) return false;
  // Similar rows share pieces too, but then most of the text between them differs.
  const period = end.length - PIECE - end.lastIndexOf(piece, end.length - PIECE - 1);
  return found * Math.max(period, PIECE) >= LOOK_BACK / 2;
}

/** The model wrote the same again and again and was stopped. */
export class Repeating extends Error {
  constructor() {
    super('The model repeated itself and was stopped. Try again, or use a larger model.');
  }
}
