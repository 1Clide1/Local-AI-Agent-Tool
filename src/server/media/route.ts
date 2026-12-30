import path from 'node:path';
import { existsSync } from 'node:fs';
import type { MediaKind } from '../../shared/media.js';
import type { Attachment, Chat } from '../../shared/types.js';
import { isLowSpec } from '../../shared/lowSpec.js';
import type { Run } from '../agent/run.js';
import { PREVIEWS_DIR, loadSettings } from '../config.js';
import type { Engines } from '../engines.js';
import type { Interpreter, Route } from './interpret.js';
import { familyOf, isInstalled, kindOf } from './mediaModels.js';

export interface Decision {
  kind: 'chat' | MediaKind;
  /** The picture that should be changed. */
  last?: string;
}

const NAMES = { image: 'A picture', video: 'A video' } as const;

/** Asks what the user wants. Undefined if they cancelled. */
export async function askForKind(run: Run, text: string): Promise<'text' | MediaKind | undefined> {
  const kinds = (['image', 'video'] as const).filter((kind) => isInstalled(kind));
  const answer = await run.ask('What do you want?', text, [{ value: 'text', label: 'A text' }, ...kinds.map((kind) => ({ value: kind, label: NAMES[kind] })), { value: 'cancel', label: 'Cancel' }]);
  return answer === 'text' || answer === 'image' || answer === 'video' ? answer : undefined;
}

/** The latest thing that the app made or said in a chat. The message of the user is the last one. */
function whatCameBefore(chat: Chat): { before: 'nothing' | 'text' | 'picture' | 'video'; picture?: string } {
  const last = chat.messages.findLast((m) => m.role === 'assistant' && m.parts.some((p) => p.type === 'media' || p.type === 'text'));
  const part = last?.parts.findLast((p) => p.type === 'media' || p.type === 'text');
  if (part?.type !== 'media') return { before: part ? 'text' : 'nothing' };
  if (part.kind === 'video') return { before: 'video' };
  const file = path.join(PREVIEWS_DIR, chat.id, path.basename(part.name));
  return { before: 'picture', ...(existsSync(file) ? { picture: file } : {}) };
}

/** The latest picture that this chat made, if the file is still there. */
export function lastPictureOf(chat: Chat): string | undefined {
  return lastMadeOf(chat)?.picture;
}

/** The latest picture of this chat, with the words that made it. */
export function lastMadeOf(chat: Chat): { picture: string; prompt: string } | undefined {
  const last = chat.messages.findLast((m) => m.role === 'assistant' && m.parts.some((p) => p.type === 'media' || p.type === 'text'));
  const part = last?.parts.findLast((p) => p.type === 'media' || p.type === 'text');
  if (part?.type !== 'media' || part.kind !== 'image') return undefined;
  const picture = path.join(PREVIEWS_DIR, chat.id, path.basename(part.name));
  return existsSync(picture) ? { picture, prompt: part.prompt } : undefined;
}

interface Options {
  text: string;
  chat: Chat;
  attachments: Attachment[];
  run: Run;
  engines: Pick<Engines, 'active' | 'status' | 'picked'>;
  interpreter?: Interpreter;
}

/**
 * For a picture or video, the reader goes on with the description, unless the user turned that off. If it stayed then, it would share the
 * graphics card with the picture model, which became several times slower.
 */
export const isReadOn = (decision: Decision | undefined, describes: boolean): boolean => describes && (decision?.kind === 'image' || decision?.kind === 'video');

const SAYS_VIDEO = /\b(?:make|create|generate|render|film|animate|show|give|want|need)\b[^.!?\n]{0,40}\b(?:video|clip|movie|animation)\b/i;
const SAYS_PICTURE = /\b(?:make|create|generate|draw|paint|show|give|want|need)\b[^.!?\n]{0,40}\b(?:picture|image|photo|drawing|painting|portrait|logo|icon)\b/i;
/** What the user asks for in plain words, such as "Make a video of waves". Undefined if they name both or neither. */
export function kindInWords(text: string): MediaKind | undefined {
  const [video, picture] = [SAYS_VIDEO.test(text), SAYS_PICTURE.test(text)];
  return video === picture ? undefined : video ? 'video' : 'image';
}

const WANTS_WORDS = /^\s*(?:please\s+)?(?:what|why|how|who|when|where|which|explain|summari[sz]e|translate|tell me|write|(?:can|could) you (?:explain|tell|write|translate))\b/i;
/**
 * What a message gets when the small reader has read it. A model that the user picked in the menu keeps every message, except a plain
 * question or a wish for words. The reader took a description without "make a picture" for a wish for a text, and the app left the picked model.
 */
export const settle = (picked: MediaKind | undefined, read: Route['kind'], text: string): MediaKind | Route['kind'] => (picked && !(read === 'text' && WANTS_WORDS.test(text)) ? picked : read);

/**
 * Decides whether a message gets a text, a picture or a video. A running chat model decides that itself, because it knows the
 * conversation. Otherwise the small reader does, before anything large is loaded. Undefined if the user cancelled.
 */
export async function decideKind({ text, chat, attachments, run, engines, interpreter }: Options): Promise<Decision | undefined> {
  // A model from the menu is a clear wish. Only a message that plainly wants words goes to the chat.
  const named = kindInWords(text);
  const picked = engines.picked && kindOf(familyOf(engines.picked));
  // Clear words count more than a choice from before.
  const own = picked && named && named !== picked && isInstalled(named) ? named : picked;
  if (own && (!interpreter?.isAvailable || isLowSpec(loadSettings()))) return { kind: own };
  const isChatOn = engines.active === 'chat' && engines.status().state === 'ready';
  if (isChatOn || !interpreter?.isAvailable || isLowSpec(loadSettings()) || !(isInstalled('image') || isInstalled('video'))) return { kind: 'chat' };
  const { before, picture } = whatCameBefore(chat);
  run.emit({ type: 'progress', text: 'Reading your message' });
  const files = attachments.length > 0 ? `\n(Attached: ${attachments.map((a) => a.name).join(', ')})` : '';
  let decision: Decision | undefined;
  try {
    const { kind, changesLast } = await interpreter.route(text + files, before, run.abort.signal);
    const settled = settle(own, kind, text);
    const wanted = settled === 'unclear' ? await askForKind(run, text) : settled;
    if (wanted === undefined) decision = undefined;
    else if (wanted === 'text') decision = { kind: 'chat' };
    else {
      const media = wanted === 'picture' ? 'image' : wanted;
      decision = isInstalled(media) ? { kind: media, ...(changesLast && picture && media === 'image' ? { last: picture } : {}) } : { kind: 'chat' };
    }
  } catch (error) {
    run.abort.signal.throwIfAborted();
    console.warn('Could not read the message:', error);
    // The user knows best when the app does not.
    const wanted = own ?? (await askForKind(run, text));
    decision = wanted && { kind: wanted === 'text' ? 'chat' : wanted };
  } finally {
    if (!isReadOn(decision, loadSettings().pictures.interpret)) await interpreter.release();
  }
  return decision;
}
