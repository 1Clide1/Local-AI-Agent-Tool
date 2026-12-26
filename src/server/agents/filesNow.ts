import { open, stat } from 'node:fs/promises';
import path from 'node:path';
import { isProtectedPlace } from '../agent/guardrails.js';

const MOST_FILES = 6;
const FILE_CHARS = 1_800;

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
