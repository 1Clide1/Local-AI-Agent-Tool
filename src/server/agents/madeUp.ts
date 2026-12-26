/** The goal needs facts from the world, and not only a program that looks right. */
const NEEDS_REAL = /\b(?:api|live|real[- ]?time|real data|current|right now|today'?s?|latest|prices?|weather|news|stocks?|crypto|coins?|exchange rates?)\b/i;
const ASKS_FOR_FAKE = /\b(?:mock|fake|dummy|sample|example|placeholder|demo|test) (?:data|values|prices|api|entries)\b|\bmock(?:ed|s)?\b/i;
/** Names that people and models give to data that they made up. Tests may do that. */
const FAKE_NAME = /\b(\w*(?:[mM]ock|[fF]ake|[dD]ummy|[pP]laceholder|[sS]imulated?|[gG]enerated?Random)\w*(?:Data|Prices?|Quotes?|Coins?|Crypto|Stocks?|History|Histories|Market|Values?|Response|Items?|Api|API)\w*)\b/;
/** Prices and changes that are written into the code. A few can be defaults, a whole list is made up. */
const WRITTEN_IN = /["']?\b\w*(?:price|change|percent|temperature|close)\w*["']?\s*:\s*-?\d+\.\d+/gi;
const MOST_WRITTEN_IN = 5;
/** Comments in which a model admits it, and prices from random numbers. */
const ADMITS = /\bsimulated? (?:\w+ )?(?:data|prices?|history|values)\b|\bin (?:production|a real app),? (?:this|we|it|you) would\b/i;
const RANDOM = /\b\w*(?:price|change|history|value)\w*\s*[+*-]?=[^;=\n][^;\n]*Math\.random\(/i;
const CODE = /\.(?:[cm]?[jt]sx?|py|go|rs|java|cs|php|rb|vue|svelte|html?)$/i;
const TEST = /(?:^|[\\/])(?:tests?|__tests__|fixtures?)[\\/]|\.(?:test|spec)\.|(?:^|[\\/])test-/i;

export const needsRealData = (goal: string): boolean => NEEDS_REAL.test(goal) && !ASKS_FOR_FAKE.test(goal);
/** What in a file makes up data, such as "generateMockPrices". */
export function madeUpIn(name: string, text: string): string | undefined {
  if (!CODE.test(name) || TEST.test(name)) return undefined;
  const written = text.match(WRITTEN_IN) ?? [];
  if (written.length > MOST_WRITTEN_IN) return `${written.length} numbers are written into the code, such as "${written[0]}"`;
  return FAKE_NAME.exec(text)?.[1] ?? ADMITS.exec(text)?.[0] ?? RANDOM.exec(text)?.[0].trim();
}
export const useRealData = (found: { file: string; what: string }[]): string =>
  `The goal needs real data, but ${found.map(({ file, what }) => `${file} makes it up (${what})`).join(', and ')}. Remove all made-up data. Get it from a real source, look first at what that source really answers, and if it does not answer, use another one. If a source fails while the program runs, the program shows that, and never invented numbers. Then check with curl that real values arrive.`;
