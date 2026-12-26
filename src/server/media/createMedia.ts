import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { MEDIA_WORDS, type MediaKind } from '../../shared/media.js';
import type { ChatMessage, PromptOption, Settings } from '../../shared/types.js';
import { MAX_PICTURES, type Run } from '../agent/run.js';
import { UPLOADS_DIR } from '../config.js';
import type { Engines } from '../engines.js';
import { MODEL_NAMES, isModelInstalled, type MediaModel } from './mediaModels.js';
import { addPreview, addSilentCopy } from './creations.js';
import type { Interpreter } from './interpret.js';
import { judgePrompt } from './mature.js';

export interface MediaOrder {
  kind: MediaKind;
  prompt: string;
}

/** What was made since the chat model last answered. It was off then, so it does not know. */
export function madeMeanwhile(messages: ChatMessage[]): string {
  const made: string[] = [];
  for (const message of messages.toReversed()) {
    if (message.role === 'user') continue;
    const media = message.parts.filter((p) => p.type === 'media');
    made.unshift(...media.map((p) => `- ${MEDIA_WORDS[p.kind]} "${p.name}": ${p.prompt}`));
    if (message.parts.some((p) => p.type === 'text')) break; // the chat model wrote this one
  }
  return made.length ? `\n\n(Since your last answer, the app made these at the user's request:\n${made.join('\n')})` : '';
}

const SOUND: (PromptOption & { model: MediaModel })[] = [
  { value: 'sound', label: 'With sound', detail: 'Sound is made together with the picture. Slower. You can get a copy without sound afterwards.', model: 'soundVideo' },
  { value: 'both', label: 'Both', detail: 'The same video twice, once with and once without sound.', model: 'soundVideo' },
  { value: 'silent', label: 'Without sound', detail: 'The quickest.', model: 'silentVideo' },
];

/** The user's one answer about mature content, and how to keep it. */
export interface Blur {
  saved: Settings['blurMature'];
  save: (choice: 'on' | 'off') => void;
}

/** What helps to get the picture that the user has in mind. */
export interface Assistant {
  interpreter?: Interpreter;
  /** Pictures that the user attached to the message. */
  attached?: string[];
  /** The latest picture of this chat, if the user wants to change it. */
  last?: string;
  /** Ask for reference pictures first, and how to stop asking. */
  asksReference?: boolean;
  stopAsking?: () => void;
  /** The model that the user picked in the menu. */
  picked?: MediaModel;
  /** The skill for pictures or videos that fits a wish. */
  guideFor?: (kind: MediaKind, wish: string) => { name: string; text: string } | undefined;
}

const DECIDE = 'You decide';
const PICTURE = /\.(png|jpe?g|webp)$/i;

/** Reads the reference pictures: attached ones, or the ones that the user picks when asked. Undefined if the user cancelled. */
async function findReferences(chatId: string, run: Run, { attached = [], last, asksReference, stopAsking }: Assistant): Promise<Buffer[] | undefined> {
  let files = attached.filter((file) => PICTURE.test(file));
  if (!isModelInstalled('reference')) {
    if (files.length > 0) run.emit({ type: 'notice', text: 'Reference pictures need FLUX.2 klein. Download it in Settings, under Models, in the features. This picture is made from your words only.' });
    return [];
  }
  if (files.length === 0 && last) return [await readFile(last)];
  if (files.length === 0 && asksReference) {
    const { answer, files: picked } = await run.askWithPictures('Do you have a reference picture?', 'The new picture can keep a person, a thing or a style from it, or change something on it.', [
      { value: 'add', label: 'Add pictures', detail: 'Up to 4.', picksPictures: true },
      { value: 'none', label: 'No, use my words' },
      { value: 'never', label: 'No, and do not ask again', detail: 'You can still attach pictures.' },
      { value: 'cancel', label: 'Cancel' },
    ]);
    if (answer === undefined || answer === 'cancel') return undefined;
    if (answer === 'never') stopAsking?.();
    files = picked;
  }
  // Only files that were added to this chat. The page names them, so they are checked.
  const own = path.join(UPLOADS_DIR, chatId);
  const safe = files.map((file) => path.resolve(file)).filter((file) => path.dirname(file) === own && PICTURE.test(file));
  return Promise.all(safe.slice(0, MAX_PICTURES).map((file) => readFile(file)));
}

/** Works out what the user means. Without the reader, their own words are used. */
async function understand(kind: MediaKind, wish: string, references: number, run: Run, { interpreter, guideFor }: Assistant): Promise<string> {
  if (!interpreter?.isAvailable) return wish;
  run.emit({ type: 'progress', text: 'Reading your description' });
  try {
    const ask = async (question: string, options: string[]) => {
      const answer = await run.ask(question, wish, [...options.map((option) => ({ value: option, label: option })), { value: DECIDE, label: 'You decide' }]);
      return answer === DECIDE ? undefined : answer;
    };
    const guide = references === 0 ? guideFor?.(kind, wish) : undefined;
    const { meaning, prompt } = await interpreter.describe(kind, wish, references, ask, run.abort.signal, guide?.text);
    run.emit({ type: 'notice', text: `Understood: ${meaning}${guide ? ` (with the skill "${guide.name}")` : ''}`, details: prompt });
    return prompt;
  } catch (error) {
    run.abort.signal.throwIfAborted();
    console.warn('Could not read the description:', error);
    return wish;
  } finally {
    await interpreter.release();
  }
}
/** Makes a picture or video and adds it to the chat, switching engines first if needed. */
export async function createMedia(engines: Pick<Engines, 'create' | 'isLoaded'>, { kind, prompt: wish }: MediaOrder, chatId: string, run: Run, saving: Blur, assistant: Assistant = {}): Promise<void> {
  const references = kind === 'image' ? await findReferences(chatId, run, assistant) : [];
  if (!references) {
    run.emit({ type: 'notice', text: 'Nothing was made.' });
    return;
  }
  // Looked at before anything reads the wish, and again once it was turned into a longer description.
  const first = judgePrompt(wish, references.length > 0);
  const prompt = first.kind === 'refused' ? wish : await understand(kind, wish, references.length, run, assistant);
  const second = judgePrompt(prompt, references.length > 0);
  const verdict = second.kind === 'refused' || first.kind === 'normal' ? second : first;
  if (verdict.kind === 'refused') {
    run.emit({ type: 'notice', text: `${verdict.reason} Nothing was made.` });
    return;
  }
  let isBlurred = verdict.kind === 'mature' && saving.saved === 'on';
  if (verdict.kind === 'mature' && saving.saved === 'ask') {
    const look = await run.ask('This looks like 18+ or suggestive content. Blur such pictures?', `${prompt}\n\nThe app asks this once and remembers it. You can change it in Settings, under Chat.`, [
      { value: 'blur', label: 'Always blur', detail: 'A click on a picture shows it.' },
      { value: 'show', label: 'Never blur' },
      { value: 'cancel', label: 'Cancel' },
    ]);
    if (look !== 'blur' && look !== 'show') {
      run.emit({ type: 'notice', text: 'Nothing was made.' });
      return;
    }
    isBlurred = look === 'blur';
    saving.save(isBlurred ? 'on' : 'off');
  }

  let model: MediaModel = references.length > 0 ? 'reference' : 'image';
  let choice: string | undefined;
  if (kind === 'video') {
    const options = SOUND.filter((o) => isModelInstalled(o.model));
    // The choice in the menu says it already.
    const chosen = options.find((o) => o.model === assistant.picked && o.value !== 'both');
    choice = chosen?.value ?? (await run.ask('Do you want sound in this video?', prompt, [...options, { value: 'cancel', label: 'Cancel' }]));
    const picked = options.find((o) => o.value === choice);
    if (!picked) {
      run.emit({ type: 'notice', text: 'No video was made.' });
      return;
    }
    ({ model } = picked);
  }

  const wasLoaded = engines.isLoaded(model);
  const started = Date.now();
  const data = await engines.create(
    kind,
    model,
    prompt,
    (progress) => run.emit({ type: 'progress', ...progress }),
    () => {
      if (!wasLoaded) run.emit({ type: 'notice', text: `${MODEL_NAMES[model]} is loaded and ready.` });
    },
    run.abort.signal,
    references,
  );
  if (kind === 'video') run.emit({ type: 'progress', text: 'Writing the video file' });
  const name = await addPreview(chatId, kind, prompt, data, run.abort.signal);
  const blur = isBlurred ? { isBlurred } : {};
  run.emit({ type: 'media', kind, name, prompt, ...blur, ...(kind === 'video' ? { hasSound: model === 'soundVideo' } : {}) });
  if (choice === 'both') {
    run.emit({ type: 'media', kind, name: await addSilentCopy(chatId, name), prompt, ...blur, hasSound: false });
  }
  run.emit({ type: 'notice', text: `Your ${MEDIA_WORDS[kind]} took ${Math.round((Date.now() - started) / 1000)} seconds.` });
}
