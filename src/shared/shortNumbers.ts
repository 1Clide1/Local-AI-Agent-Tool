const TIMES = { k: 1e3, m: 1e6, mil: 1e6, mio: 1e6, b: 1e9, bn: 1e9 } as const;
const THOUSANDS = /(?<![\w.,-])[$€£]?\s?(\d{1,4}(?:\.\d{1,3})?)\s?(k)\b/gi;
/** With an m or b alone, metres or the size of a model could be meant. Money, or what is counted, makes it clear. */
const LARGER = /[$€£]\s?(\d{1,4}(?:\.\d{1,3})?)\s?(mil|mio|m|bn|b)\b|(?<![\w.,$€£-])(\d{1,4}(?:\.\d{1,3})?)\s?(mil|mio|bn)\b|(?<![\w.,$€£-])(\d{1,4}(?:\.\d{1,3})?)\s?(m|b)\b(?=\s+(?:dollars?|euros?|pounds?|usd|eur|people|users?|views|followers|subscribers|customers|downloads|visitors|rows|sales|revenue|tokens)\b)/gi;
/** Here a k is no thousand, or it is part of a name that must stay as it is. */
const NAMED_AFTER = /^[\s-]*(?:run|race|marathon|jog|walk|gold|resolution|screens?|monitors?|displays?|tvs?|videos?|footage|textures?|wallpapers?|ohms?|kelvin)\b/i;
const IS_PICTURE = /\b(?:resolution|screens?|monitors?|displays?|tvs?|videos?|footage|textures?|wallpapers?|upscale\w*|pixels?)\b/i;
const MOST = 8;

/** The short numbers in a text, such as "10k", with what they mean. */
export function shortNumbersIn(text: string): { short: string; full: string }[] {
  const found = new Map<string, string>();
  const add = (written: string, digits: string, sign: string) => {
    const value = Number(digits) * TIMES[sign.toLowerCase() as keyof typeof TIMES];
    if (Number.isFinite(value) && found.size < MOST) found.set(written.trim(), Math.round(value).toLocaleString('en-US'));
  };
  for (const match of text.matchAll(THOUSANDS)) {
    const [written, digits = '', sign = 'k'] = match;
    if (NAMED_AFTER.test(text.slice(match.index + written.length)) || (/^(?:2|4|5|8)$/.test(digits) && IS_PICTURE.test(text))) continue;
    add(written.replace(/^[$€£]\s?/, ''), digits, sign);
  }
  for (const [written, a, b, c, d, e, f] of text.matchAll(LARGER)) add(written.replace(/^[$€£]\s?/, ''), a ?? c ?? e ?? '', b ?? d ?? f ?? 'm');
  return [...found].map(([short, full]) => ({ short, full }));
}

/** What the model reads after the words of the user. Small models otherwise take "10k" for 10, or lose zeros while they calculate. */
export function numbersNote(text: string): string {
  const numbers = shortNumbersIn(text);
  return numbers.length === 0 ? '' : `\n\n(Numbers in this message: ${numbers.map(({ short, full }) => `${short} = ${full}`).join(', ')}.)`;
}
