import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { MediaKind } from '../../shared/media.js';
import { DATA_DIR } from '../config.js';
import { judgePrompt } from './mature.js';

const FILE = path.join(DATA_DIR, 'good-results.json');
const MOST_KEPT = 60;
const MOST_USED = 2;
const goodSchema = z.object({ kind: z.enum(['image', 'video']), name: z.string(), wish: z.string().max(2_000), prompt: z.string().max(4_000), correction: z.string().max(1_000).optional() });
export type GoodOne = z.infer<typeof goodSchema>;

function readAll(file: string): GoodOne[] {
  if (!existsSync(file)) return [];
  try {
    return z.array(goodSchema).parse(JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    return []; // damaged: it fills up again
  }
}

/** Keeps what the user wanted to have different, so that the same thing goes right by itself the next time. */
export function rememberCorrection(one: GoodOne & { correction: string }, file = FILE): void {
  rememberGood(one, true, file);
}

/** Keeps or forgets how a picture or video was described that the user likes. */
export function rememberGood(one: GoodOne, isGood: boolean, file = FILE): void {
  const others = readAll(file).filter(({ name }) => name !== one.name);
  // What somebody wants to see only with a warning must not find its way into other pictures.
  const keeps = isGood && judgePrompt(`${one.wish} ${one.prompt} ${one.correction ?? ''}`).kind === 'normal';
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify([...(keeps ? [one] : []), ...others].slice(0, MOST_KEPT), undefined, 2));
}

const COMMON = new Set(['the', 'and', 'with', 'for', 'that', 'this', 'into', 'from', 'one', 'two', 'both', 'make', 'create', 'picture', 'image', 'photo', 'video', 'character', 'characters']);
/** The words that say what happens. "Walks" and "walking" are the same. */
const wordsOf = (text: string): Set<string> => new Set((text.toLowerCase().match(/[\p{L}]{3,}/gu) ?? []).filter((word) => !COMMON.has(word)).map((word) => word.replace(/(?:ing|es|s|ed)$/, '')));

/** How liked pictures or videos with a similar wish were described, as a guide for a new one. Empty if there are none. */
export function likedBefore(kind: MediaKind, wish: string, file = FILE): string {
  const words = wordsOf(wish);
  const similar = readAll(file).filter((one) => one.kind === kind).map((one) => ({ one, shared: [...wordsOf(one.wish)].filter((word) => words.has(word)).length })).filter(({ shared }) => shared > 0);
  similar.sort((a, b) => b.shared - a.shared);
  const corrected = similar.filter(({ one }) => one.correction).slice(0, MOST_USED);
  const best = similar.filter(({ one }) => !one.correction).slice(0, MOST_USED);
  const lessons = corrected.length === 0 ? '' : `\n\nEarlier the person was not happy and said what was wrong. Avoid the same mistakes, if they matter here:\n${corrected.map(({ one }) => `- Wish: ${one.wish}\n  Correction: ${one.correction ?? ''}`).join('\n')}`;
  if (best.length === 0) return lessons;
  return `${lessons}\n\nThe person liked these earlier results. Describe movement, view, light and sounds in the same way, but never take over who or what is in them:\n${best.map(({ one }) => `- Wish: ${one.wish}\n  Description: ${one.prompt}`).join('\n')}`;
}
