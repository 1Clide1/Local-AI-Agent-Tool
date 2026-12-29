import { open, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { isProtectedPlace } from '../agent/guardrails.js';
import { madeUpIn } from './madeUp.js';
import { hasTrialsLeft } from './tried.js';

const MOST_FILES = 6;
const FILE_CHARS = 1_800;
const MOST_LOOKED_AT = 40;
const LARGEST_CHARS = 200_000;

/** What is in a file now, or undefined if it is no text. Only the start is read, however large it is. */
async function startOf(file: string): Promise<string | undefined> {
  const handle = await open(file);
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(FILE_CHARS * 4), 0, FILE_CHARS * 4, 0);
    const data = buffer.subarray(0, bytesRead);
    return data.includes(0) ? undefined : data.toString('utf8');
  } finally {
    await handle.close();
  }
}

/**
 * The present content of files that the agents changed. The second look needs it, because a list of steps does not say how things are
 * now. Files that may hold passwords are only named.
 */
export async function filesNow(folder: string, names: string[]): Promise<string> {
  const texts = await Promise.all([...new Set(names)].slice(-MOST_FILES).map(async (name) => {
    const file = path.resolve(folder, name);
    if (isProtectedPlace(path.relative(folder, file))) return `${name}: (not shown)`;
    const size = await stat(file).then((s) => s.size, () => undefined);
    if (size === undefined) return `${name}: (is not there any more)`;
    const text = await startOf(file).catch(() => undefined);
    if (text === undefined) return `${name}: (no text, ${size} bytes)`;
    return `${name}:\n${text.length > FILE_CHARS ? `${text.slice(0, FILE_CHARS)} [shortened]` : text}`;
  }));
  return texts.length > 0 ? `\n\nHow the changed files look right now. This is the best proof:\n${texts.join('\n---\n')}` : '';
}

/** Changed files in which `find` finds something, and what. Usually made-up data, with the name that gives it away. */
export async function withMadeUp(folder: string, names: string[], find: (file: string, text: string) => string | undefined = madeUpIn): Promise<{ file: string; what: string }[]> {
  const found = await Promise.all(names.slice(-MOST_LOOKED_AT).map(async (file) => {
    const text = await readFile(path.resolve(folder, file), 'utf8').catch(() => '');
    const what = text.length < LARGEST_CHARS ? find(file, text) : undefined;
    return what ? [{ file, what }] : [];
  }));
  return found.flat().slice(0, 4);
}

/** Changed files that print something whenever another file loads them. */
export async function withTrialsLeft(folder: string, names: string[]): Promise<string[]> {
  const found = await Promise.all(names.slice(-MOST_LOOKED_AT).map(async (name) => {
    const text = await readFile(path.resolve(folder, name), 'utf8').catch(() => '');
    return text.length < LARGEST_CHARS && hasTrialsLeft(path.basename(name), text) ? [name] : [];
  }));
  return found.flat();
}
