import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { MediaKind } from '../../shared/media.js';
import { PICTURE_FILE, VIDEO_FILE } from '../../shared/media.js';
import type { Attachment } from '../../shared/types.js';
import { isProtectedPlace } from '../agent/guardrails.js';
import { pathsIn } from '../agent/namedPath.js';
import { MAX_PICTURES } from '../agent/run.js';
import { frameOf, onWhite } from './video.js';

const MOST_LOOKED_AT = 2_000;
/** Larger ones take too long to read, and the engine makes them small anyway. */
const LARGEST_PICTURE = 40 * 1024 ** 2;

export interface NamedFolder { folder: string; files: string[] }

const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\d]{3,}/gu) ?? [];

/** The ones that fit best: first those whose names have words of the wish, then the newest. */
export function bestFirst(files: { path: string; changedAt: number }[], wish: string): string[] {
  const words = new Set(wordsOf(wish));
  const matches = (file: string) => wordsOf(path.parse(file).name).filter((word) => words.has(word)).length;
  return [...files].sort((a, b) => matches(b.path) - matches(a.path) || b.changedAt - a.changedAt).map((f) => f.path);
}

/** Pictures and videos that the user names in the text, alone or as a folder. The user still has to agree before they are read. */
export async function filesInText(text: string): Promise<NamedFolder | undefined> {
  for (const place of pathsIn(text)) {
    const full = path.resolve(place);
    if (!path.isAbsolute(place) || isProtectedPlace(place) || isProtectedPlace(full)) continue;
    const found = await stat(full).catch(() => undefined);
    if (found?.isFile() && isHelp(full)) return { folder: full, files: [full] };
    if (!found?.isDirectory()) continue;
    const names = (await readdir(full).catch(() => [])).filter(isHelp).slice(0, MOST_LOOKED_AT);
    const files = await Promise.all(names.map(async (name) => ({ path: path.join(full, name), changedAt: (await stat(path.join(full, name)).catch(() => undefined))?.mtimeMs ?? 0 })));
    if (files.length > 0) return { folder: full, files: bestFirst(files, text.replaceAll(place, ' ')).slice(0, MAX_PICTURES) };
  }
  return undefined;
}

export const isHelp = (file: string): boolean => PICTURE_FILE.test(file) || VIDEO_FILE.test(file);
/** The wish without the paths, which say nothing about the picture. */
export const withoutPaths = (text: string): string => pathsIn(text).reduce((rest, place) => rest.replaceAll(place, ' '), text).replace(/["']\s*["']/g, ' ').replace(/\s+/g, ' ').trim();

/** For the chat, whose model can look at pictures but not at videos: puts a typical picture of each video next to it. */
export async function framesFor(files: Attachment[], signal: AbortSignal): Promise<Attachment[]> {
  return Promise.all(files.map(async (file) => {
    if (!VIDEO_FILE.test(file.name)) return file;
    const picture = await frameOf(file.path, 'typical', signal);
    const place = `${file.path}.png`;
    await writeFile(place, picture);
    return { name: `${file.name} (one picture of the video)`, path: place, size: picture.length };
  }));
}

/** Reads pictures as they are, and takes one frame out of each video. A new video goes on where the old one ends. */
export async function readHelp(files: string[], kind: MediaKind, signal: AbortSignal): Promise<Buffer[]> {
  const read = await Promise.all(files.slice(0, MAX_PICTURES).map(async (file) => {
    if (VIDEO_FILE.test(file)) return frameOf(file, kind === 'video' ? 'last' : 'typical', signal);
    if ((await stat(file)).size > LARGEST_PICTURE) throw new Error(`${path.basename(file)} is too large. Pictures can have up to 40 MB.`);
    return onWhite(file, await readFile(file), signal);
  }));
  return read;
}
