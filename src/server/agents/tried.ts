import type { ChatMessage } from '../../shared/types.js';
import { textOf } from '../../shared/textOf.js';

const CODE = /\.(?:[cm]?[jt]sx?|py|sh|ps1|rb|php|go|rs|java|cs|c|cpp|lua|pl)$/i;

/** Program files that were written or changed, and that nobody has run since. */
export function untriedCode(messages: ChatMessage[]): string[] {
  const calls = messages.flatMap(({ parts }) => parts).flatMap((part) => (part.type === 'tool' ? [part.call] : []));
  let open = new Set<string>();
  for (const { name, input, result, isError } of calls) {
    if (result === undefined || isError) continue;
    if (name === 'Bash') open = new Set();
    const file = textOf((input as { file_path?: unknown }).file_path);
    if ((name === 'Write' || name === 'Edit') && CODE.test(file)) open.add(file.split(/[\\/]/).at(-1) ?? file);
  }
  return [...open];
}

/** Small models say that code works without having run it. This sends them back once, with what they usually forget. */
export const tryItFirst = (files: string[]): string =>
  `nobody has run ${files.join(', ')} yet, so you cannot know whether it is right. Run it now with one command that prints the results: with every example from the goal, and with unusual input such as an empty text, spaces at the beginning and the end, zero, one and a large value. Then read the goal again word by word, compare every result with it, and correct the code if one is not right. Do not leave test code in a file that others load.`;
