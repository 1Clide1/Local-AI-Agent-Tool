import type { ChatMessage } from '../../shared/types.js';

/**
 * A path in quotes may hold anything. Without them, it ends with the sentence or where the next instruction begins. A drive
 * alone counts too, but not the last letter of a word before a colon, such as in "a picture: a witch".
 */
const PATH = /"((?:[a-z]:[\\/]|\/)[^"]*)"|'((?:[a-z]:[\\/]|\/)[^']*)'|((?:(?<!\w)[a-z]:[\\/]|(?<![\w.:/\\])\/(?=\w))(?:(?!\s+(?:and|then|please|so|because|for)\b)[^"'\n<>|?*,;])*|(?<!\w)[a-z]:(?![^\s.,;!?)]))/gi;
const clean = (path: string): string => path.trim().replace(/[.!\s]+$/, '');
const same = (path: string): string => path.replaceAll('/', '\\').replace(/\\+$/, '').toLowerCase();

/** The paths that the user wrote in the latest message. */
export function pathsIn(text: string): string[] {
  return [...text.matchAll(PATH)].map(([, double, single, plain]) => clean(double ?? single ?? plain ?? '')).filter((path) => path.length > 1);
}

/** Small models mix up long paths. If the user wrote exactly one, that one counts, whatever the model made of it. */
export function meantPath(given: string, messages: ChatMessage[]): string {
  const last = messages.findLast(({ role }) => role === 'user');
  const said = pathsIn((last?.parts ?? []).map((part) => (part.type === 'text' ? part.text : '')).join('\n'));
  const [only] = said;
  return only !== undefined && said.length === 1 && same(only) !== same(given) ? only : given;
}
