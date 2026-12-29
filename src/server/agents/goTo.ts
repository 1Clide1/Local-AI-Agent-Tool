import { readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { isInside, isProtectedPlace } from '../agent/guardrails.js';
import { START_FOLDER } from '../startFolder.js';
import { WHOLE_PATH, namedFolders } from './namedFolders.js';

const MOST_NAMES = 30;

/** The user wants to be in another folder, and does not just mention one. "Move a file to the folder x" is no such wish. */
const GOES = /\b(?:(?:go|navigate|move|switch|change|head|get|take me)\s+(?:over\s+|back\s+)?(?:in)?to|cd|(?:work|look|start)\s+(?:in(?:to|side)?|on)|(?:open|enter|use)\s+(?:the\s+|my\s+)?(?:\S+\s+){0,5}?(?:folder|directory|project))\b/i;
/** Only the first sentence says where to work like this. Further on, "in the data folder" describes the program. */
const WORKS_IN = /^[^.\n]*?\bin(?:side)?\s+(?:the|my)\s+(?:\S+\s+){0,5}?(?:folder|directory|project)\b/i;
/** "Build it in this folder" is clear already. */
const STAYS = /\b(?:in|inside|into)\s+this\s+(?:\w+\s+)?(?:folder|directory|project)\b/i;
const NAMES_A_PLACE = /\b(folder|directory)\b/i;
const POLITE = /^(?:\W*\b(?:please|now|then|ok|okay|hey|can you|could you|i want you to|you should)\b)*\W*/i;
/** What belongs to going there anyway: saying what is there, and proving it. */
const LOOKS = /^\W*(?:(?:and|then)\W+)*(?:(?:tell|show) me|say|list|see|check|prove|confirm)\b[^.;]*$/i;

export type Place =
  | { kind: 'go'; folder: string; /** There is nothing else to do. */ isAll: boolean }
  | { kind: 'choose'; folders: string[]; isAll: boolean }
  | { kind: 'missing'; isAll: true }
  | { kind: 'forbidden'; folder: string; isAll: boolean };

/** Not a folder of the system, of programs, or one that holds everything of the user. */
export const isWorkplace = (folder: string): boolean => !isProtectedPlace(folder) && !isInside(folder, os.homedir()) && path.parse(folder).root !== folder;

/** The text holds no other task than going somewhere and saying what is there. */
function isOnlyGoing(text: string, folder?: string): boolean {
  // A written path ends where the folder does. What comes after it is more to do.
  const plain = (written: string) => written.replaceAll('/', '\\').toLowerCase();
  const at = folder === undefined ? -1 : plain(text).indexOf(plain(folder));
  const named = at < 0 || folder === undefined ? text.replace(WHOLE_PATH, 'there ') : `${text.slice(0, at)}there${text.slice(at + folder.length)}`;
  const rest = named.replace(POLITE, '');
  if (rest.trim() === 'there') return true;
  if (rest.search(GOES) !== 0 && !/^in(?:side)?\s+(?:the|my)\s/i.test(rest)) return false;
  const [, more = ''] = /^[^,;.]*?(?:[,;.]\s*|\s(?=and\b|then\b))([\s\S]*)$/i.exec(rest) ?? [];
  return more.trim() === '' || LOOKS.test(more.replace(/[.!?\s]+$/, ''));
}

/**
 * Where a request wants to be, worked out without a model, because small ones get this wrong. Undefined if it stays where it is. A new
 * goal may just name its folder, and later messages have to say that they go there.
 */
export async function placeFor(text: string, current: string, isFirst: boolean, places?: string[], mayWorkIn = isWorkplace): Promise<Place | undefined> {
  // Just a path is an answer to "which folder?".
  if (STAYS.test(text) && !new RegExp(WHOLE_PATH.source, 'i').test(text)) return undefined;
  const isGoing = GOES.test(text) || WORKS_IN.test(text.trim()) || text.trim().replace(WHOLE_PATH, '') === '';
  if (!isGoing && !isFirst) return undefined;
  const found = await namedFolders(text, places);
  const [folder] = found;
  const isAll = isOnlyGoing(text, folder);
  if (!folder) return isAll && (NAMES_A_PLACE.test(text) || new RegExp(WHOLE_PATH.source, 'i').test(text)) && !/https?:/i.test(text) ? { kind: 'missing', isAll } : undefined;
  if (found.length > 1) return { kind: 'choose', folders: found, isAll };
  if (!mayWorkIn(folder)) return { kind: 'forbidden', folder, isAll };
  return !isAll && path.resolve(folder) === path.resolve(current) ? undefined : { kind: 'go', folder, isAll };
}

const counted = (names: string[], one: string, many: string): string =>
  names.length === 0 ? '' : ` ${names.length} ${names.length === 1 ? one : many}: ${names.slice(0, MOST_NAMES).join(', ')}${names.length > MOST_NAMES ? ` and ${names.length - MOST_NAMES} more` : ''}.`;

/** Says where the agents are, and proves it with what is there. Read from the disk, so no model can make it up. */
export async function proofOf(folder: string): Promise<string> {
  const entries = (await readdir(folder, { withFileTypes: true })).filter(({ name }) => !name.startsWith('.'));
  const folders = entries.filter((entry) => entry.isDirectory()).map(({ name }) => name);
  const files = entries.filter((entry) => !entry.isDirectory()).map(({ name }) => name);
  return `I am in ${folder} now.${entries.length === 0 ? ' It is empty.' : `${counted(folders, 'folder', 'folders')}${counted(files, 'file', 'files')}`}`;
}

/** A question that fits what is in the folder. */
async function askAbout(folder: string): Promise<string> {
  const names = await readdir(folder).catch(() => [] as string[]);
  const has = (pattern: RegExp) => names.some((name) => pattern.test(name));
  if (names.length === 0) return 'Nothing is here yet. What shall we start with?';
  if (has(/^(package\.json|pyproject\.toml|requirements\.txt|cargo\.toml|go\.mod|.*\.sln)$/i)) return 'This looks like a program. Shall I explain it, run its tests, or build something into it?';
  if (has(/\.(csv|xlsx|json)$/i)) return 'There is data here. Shall I sum it up, or do you have something else in mind?';
  if (has(/\.(md|txt|docx|pdf)$/i)) return 'Shall I read something here for you, or write something new?';
  return 'Which of these shall we work on, or should I start something new?';
}

/** What the user reads when the request ends right here, and what to click next. */
export async function answerFor(place: Place, text: string): Promise<{ answer: string; followUp?: string; next?: string[] }> {
  switch (place.kind) {
    case 'go':
      return { answer: await proofOf(place.folder), followUp: await askAbout(place.folder) };
    case 'choose':
      return { answer: `I found ${place.folders.length} folders with this name:\n${place.folders.map((folder) => `- ${folder}`).join('\n')}`, followUp: 'Which one do you mean?', next: place.folders.map((folder) => (place.isAll ? `Go to ${folder}` : `Go to "${folder}" and do this: ${text}`)) };
    case 'forbidden':
      return { answer: `${place.folder} belongs to the system or holds everything of yours, so I do not work there.`, followUp: 'Which folder further inside do you mean?' };
    case 'missing':
      return { answer: 'I did not find this folder in Documents, Desktop, Downloads or next to this app.', followUp: 'What is its whole path, such as C:\\projects\\shop?' };
  }
}

export const isDefaultPlace = (folder: string): boolean => path.resolve(folder) === path.resolve(START_FOLDER);
