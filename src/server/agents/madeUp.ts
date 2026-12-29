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

/** The goal wants the best of all of something, as it is now. */
const WANTS_THE_MOST = /\b(?:rising|falling|trending|gaining|winning|losing|growing|gainers?|losers?|movers?|top|most|best|highest|lowest|biggest)\b[\s\S]{0,80}\b(?:right now|now|today|currently|live|this week|at the moment|the most)\b/i;
/** A list of short names or signs that stands in the code, such as ['AAPL', 'MSFT', 'GOOGL', 'AMZN', 'NVDA']. */
const SIGNS = /\b(\w+)\s*(?::[^=\n]{0,40})?=\s*\[\s*((?:['"`][A-Za-z][\w.-]{0,24}['"`]\s*,\s*){4,}['"`][A-Za-z][\w.-]{0,24}['"`])\s*,?\s*\]/g;
const MUST_BE_OF = /stock|coin|crypto|symbol|ticker|asset|top|compan|team|movie|song|game|repo|cit(?:y|ies)|countr/i;
const LEAVES_OUT = /stable|exclud|ignor|block|skip|deny|except/i;

/**
 * The list in the code from which a program picks "the ones that rise the most right now". It then shows the same ones for ever. A second look at such a
 * page found nothing wrong, because every name and price on it is real.
 */
export function fixedListIn(goal: string, name: string, text: string): string | undefined {
  if (!WANTS_THE_MOST.test(goal) || !CODE.test(name) || TEST.test(name)) return undefined;
  for (const [, list = '', entries = ''] of text.matchAll(SIGNS)) if (MUST_BE_OF.test(list) && !LEAVES_OUT.test(list)) return `${list} = ${entries.replace(/\s+/g, ' ').slice(0, 60)}…`;
  return undefined;
}
export const pickFromAll = (found: { file: string; what: string }[]): string =>
  `${found.map(({ file, what }) => `${file} only looks at a fixed list (${what})`).join(', and ')}. So the page always shows the same ones, and not those that the goal asks for. Ask a source for all of them, or for its own list of the ones that move the most, such as the screener or the market list of the same site. Look at its answer with curl first. Then sort by the value that the goal names, the largest first, and take as many as the goal wants. Add a test with more entries than are shown and in a wrong order. Only if the goal itself names exactly these entries, keep the list and say so in the report.`;
