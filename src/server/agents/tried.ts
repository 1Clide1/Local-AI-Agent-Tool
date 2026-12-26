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

/** An empty or padded text, an empty list, zero or nothing at all, written in a trial or a test. */
const UNUSUAL = /(['"`])\s*\1|(['"`])\s+[^'"`\s]|\[\s*\]|\(\s*\)\s*[;,)]|\b(?:null|undefined|None)\b|\(\s*0\s*[,)]/;
const TEST_FILE = /test|spec|check/i;

/** New program files that were only tried with easy input. Most mistakes of small models are in the cases that they do not think of. */
export function hardlyTried(messages: ChatMessage[]): string[] {
  const calls = messages.flatMap(({ parts }) => parts).flatMap((part) => (part.type === 'tool' && part.call.result !== undefined && !part.call.isError ? [part.call] : []));
  const files = new Set<string>();
  let trials = '';
  for (const { name, input } of calls) {
    const { file_path: file, content, command } = input as Record<string, unknown>;
    const own = textOf(file).split(/[\\/]/).at(-1) ?? '';
    if (name === 'Bash') trials += ` ${textOf(command)}`;
    if (name !== 'Write' || !CODE.test(own)) continue;
    if (TEST_FILE.test(own)) trials += ` ${textOf(content)}`;
    else files.add(own);
  }
  return UNUSUAL.test(trials.replace(/\\(?=['"])/g, '')) ? [] : [...files];
}

/** Small models say that code works without having run it. This sends them back once, with what they usually forget. */
export const tryItFirst = (files: string[]): string =>
  `nobody has tried ${files.join(', ')} well enough yet, so you cannot know whether it is right. Run it now with one command that prints the results: with every example from the goal, and with unusual input such as an empty text, spaces at the beginning and the end, zero, one and a large value. Then read the goal again word by word, compare every result with it, and correct the code if one is not right. Do not leave test code in a file that others load.`;

const LOADED_BY_OTHERS = /^\s*(?:module\.exports|exports\.\w+\s*=|export\s+(?:default|const|function|class|async|\{))/m;
/** At the start of a line, so not inside a function. */
const RUNS_ON_LOAD = /^(?:console\.\w+|assert(?:\.\w+)?)\s*\(/m;
/** A file that others load, with trial lines that run every time it is loaded. Test files and programs may print. */
export const hasTrialsLeft = (name: string, text: string): boolean =>
  /\.(?:[cm]?[jt]sx?)$/i.test(name) && !TEST_FILE.test(name) && LOADED_BY_OTHERS.test(text) && RUNS_ON_LOAD.test(text) && !/require\.main\s*===?\s*module|import\.meta\.main/.test(text);
export const tidyFirst = (files: string[]): string =>
  `${files.join(', ')} still ${files.length === 1 ? 'has' : 'have'} trial lines outside of any function, such as console.log or assert. They run every time another file loads it. Remove these lines and nothing else, load the file once to check that it prints nothing, and report again.`;
