import { readdir, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from '../config.js';

const DEPTH = 3;
const MOST_FOLDERS = 6_000;
const MOST_FOUND = 3;
const LONGEST_NAME = 8;
const LEAST_CHARS = 4;
const SKIPPED = /^(\.|node_modules$|dist$|build$|vendor$|target$|venv$|__pycache__$|appdata$)/i;
/** Words that say that a name next to them is a folder. */
const PLACES = new Set(['folder', 'folders', 'project', 'projects', 'directory', 'repo', 'repository', 'app']);
/** So near has a single word to be to one of them. */
const NEAR = 3;

const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const plain = (name: string): string => wordsOf(name).join('');

/** Where people keep their projects, and the folder in which this app is. */
const usualPlaces = (): string[] => [...['Documents', 'Desktop', 'Downloads', 'projects', 'code'].map((name) => path.join(os.homedir(), name)), path.dirname(ROOT)];

/** Whether a goal names a folder: "top 10 money" means "top-10-money". A single common word only counts next to a word such as "folder". */
export function isNamed(goal: string, name: string): boolean {
  const wanted = plain(name);
  if (wanted.length < LEAST_CHARS) return false;
  const words = wordsOf(goal);
  for (let start = 0; start < words.length; start++) {
    let joined = '';
    for (let length = 1; length <= LONGEST_NAME && start + length <= words.length; length++) {
      joined += words[start + length - 1] ?? '';
      if (joined.length > wanted.length) break;
      if (joined !== wanted) continue;
      if (length > 1 || /[-_ ]/.test(name)) return true;
      if (words.slice(Math.max(0, start - NEAR), start + NEAR + 1).some((word) => PLACES.has(word))) return true;
    }
  }
  return false;
}

export const WHOLE_PATH = /(?:[a-z]:[\\/]|~[\\/]|(?<![\w.:/\\])\/(?=\w))[^"'\n<>|?*]*/gi;

/** A path that is written out. Names can hold spaces, so words are taken away from the end until the folder exists. */
async function writtenFolder(goal: string): Promise<string | undefined> {
  for (const [written] of goal.matchAll(WHOLE_PATH)) {
    const words = written.replace(/^~(?=[\\/])/, () => os.homedir()).split(' ');
    for (let count = words.length; count > 0; count--) {
      const folder = words.slice(0, count).join(' ').replace(/[\s.,;:!)]+$/, '');
      if (folder.length > 3 && (await stat(folder).then((s) => s.isDirectory(), () => false))) return path.resolve(folder);
    }
  }
  return undefined;
}

/** The folders on this computer that a goal speaks of, the most exact name first. A whole path leaves no doubt. */
export async function namedFolders(goal: string, places = usualPlaces()): Promise<string[]> {
  const written = await writtenFolder(goal);
  if (written) return [written];
  if (new RegExp(WHOLE_PATH.source, 'i').test(goal)) return []; // it does not exist, and parts of it would only mislead
  const found = new Set<string>();
  const seen = new Set<string>();
  let waiting = places.map((folder) => ({ folder, depth: 0 }));
  while (waiting.length > 0 && seen.size < MOST_FOLDERS) {
    const next: typeof waiting = [];
    for (const { folder, depth } of waiting) {
      const key = path.resolve(folder).toLowerCase();
      if (seen.has(key) || seen.size >= MOST_FOLDERS) continue;
      seen.add(key);
      if (isNamed(goal, path.basename(folder))) found.add(path.resolve(folder));
      if (depth >= DEPTH) continue;
      for (const entry of await readdir(folder, { withFileTypes: true }).catch(() => [])) if (entry.isDirectory() && !SKIPPED.test(entry.name)) next.push({ folder: path.join(folder, entry.name), depth: depth + 1 });
    }
    waiting = next;
  }
  const all = [...found];
  // "The folder X in my coding folder" means X.
  return all.filter((folder) => !all.some((other) => other !== folder && other.startsWith(folder + path.sep)))
    .toSorted((a, b) => plain(path.basename(b)).length - plain(path.basename(a)).length)
    .slice(0, MOST_FOUND);
}
