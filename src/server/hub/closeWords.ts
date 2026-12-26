/** How many letters have to change to turn one word into the other. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min((next[j - 1] ?? 0) + 1, (row[j] ?? 0) + 1, (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length] ?? 0;
}

/** Longer words may have more mistakes. */
const mistakesFor = (word: string): number => (word.length < 4 ? 0 : word.length < 7 ? 1 : 2);

/**
 * Corrects words that nearly are the names of models that exist, such as "quen" for Qwen. Numbers stay as they are, because another size or
 * version is another model. Returns undefined if there is nothing to correct.
 */
export function correctWords(words: string[], names: string[]): string[] | undefined {
  const known = new Set(names.flatMap((name) => name.toLowerCase().split(/[^a-z]+/)).filter((part) => part.length > 3));
  const fixed = words.map((word) => {
    const [, letters = '', rest = ''] = /^([a-z]+)(.*)$/i.exec(word) ?? [];
    if (!letters || known.has(letters)) return word;
    const best = [...known].map((name) => ({ name, far: distance(letters, name) })).sort((a, b) => a.far - b.far)[0];
    return best && best.far <= mistakesFor(letters) ? `${best.name}${rest}` : word;
  });
  return fixed.some((word, i) => word !== words[i]) ? fixed : undefined;
}
