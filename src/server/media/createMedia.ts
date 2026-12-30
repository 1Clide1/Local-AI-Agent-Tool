import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { MEDIA_WORDS, type MediaKind, type MediaSettings } from '../../shared/media.js';
import type { ChatMessage, PromptOption, Settings } from '../../shared/types.js';
import type { Run } from '../agent/run.js';
import { UPLOADS_DIR } from '../config.js';
import type { Engines } from '../engines.js';
import { familyOf, firstPictureSize, isMature, isModelInstalled, kindOf, nameOf, startSeconds, usualModel, type MediaModel, type PictureModel } from './mediaModels.js';
import { addPreview, addSilentCopy } from './creations.js';
import { keepAlive } from './alive.js';
import { filesInText, isHelp, readHelp, withoutPaths } from './helpFiles.js';
import type { Interpreter } from './interpret.js';
import { isSexualPrompt, judgePrompt } from './mature.js';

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
  { value: 'sound', label: 'LTX-2.3, with sound', detail: 'Sound is made together with the picture. Slower. You can get a copy without sound afterwards.', model: 'soundVideo' },
  { value: 'both', label: 'LTX-2.3, with and without sound', detail: 'The same video twice.', model: 'soundVideo' },
  { value: 'silent', label: 'FastWan 2.2, without sound', detail: 'The quickest.', model: 'silentVideo' },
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
  /** The latest picture of this chat, if the next picture should go on from it. */
  last?: string;
  /** The words that made that picture, so the next wish can go on from them. */
  lastPrompt?: string;
  /** Ask for reference pictures first, and how to stop asking. */
  asksReference?: boolean;
  stopAsking?: () => void;
  /** The user's own message, which may name files. The wish can be written by the chat model. */
  said?: string;
  /** The model that the user picked in the menu. */
  picked?: MediaModel;
  /** The shape that videos get. */
  shape?: MediaSettings['video']['shape'];
  /** The installed picture models. With more than one, the user ticks the ones that work on the picture. */
  /** Video models that the user added. */
  films?: PictureModel[];
  models?: PictureModel[];
  /** The skill for pictures or videos that fits a wish. */
  guideFor?: (kind: MediaKind, wish: string) => { name: string; text: string } | undefined;
}

const DECIDE = 'You decide';

/** The next picture of a thread starts with the new wish, then keeps the words that made the one before. */
export const goesOnFrom = (before: string, wish: string): string => `${wish}. Keep the same person as before: ${before}`;

/** Reads the reference pictures: attached ones, or the ones that the user picks when asked. Undefined if the user cancelled. */
async function findReferences(kind: MediaKind, wish: string, chatId: string, run: Run, { attached = [], last, asksReference, stopAsking }: Assistant): Promise<Buffer[] | undefined> {
  let files = attached.filter(isHelp);
  const named = files.length === 0 ? await filesInText(wish) : undefined;
  if (named) {
    const names = named.files.map((file) => path.basename(file)).join(', ');
    const answer = await run.ask('Use these files as help?', `${named.folder}\n\n${names}`, [{ value: 'yes', label: 'Use them' }, { value: 'no', label: 'No, only my words' }]);
    if (answer === 'yes') return readHelp(named.files, kind, run.abort.signal);
  }
  // Every picture model can start from a picture the user adds.
  const isForReferences = kind === 'image';
  if (files.length === 0 && last) return [await readFile(last)];
  if (files.length === 0 && asksReference && isForReferences) {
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
  const safe = files.map((file) => path.resolve(file)).filter((file) => path.dirname(file) === own && isHelp(file));
  return readHelp(safe, kind, run.abort.signal);
}

interface Meaning {
  prompt: string;
  /** The picture that a video has to begin with, if the photo does not show the right place. */
  first?: string;
}

/** Works out what the user means. Without the reader, their own words are used. */
async function understand(kind: MediaKind, wish: string, references: Buffer[], run: Run, { interpreter, guideFor }: Assistant): Promise<Meaning> {
  if (!interpreter?.isAvailable) return { prompt: wish };
  // The small reader often refuses a sexual wish and writes a warning instead. The picture model then draws that warning.
  if (isSexualPrompt(wish)) return { prompt: wish };
  run.emit({ type: 'progress', text: 'Reading your description' });
  try {
    const ask = async (question: string, options: string[]) => {
      const answer = await run.ask(question, wish, [...options.map((option) => ({ value: option, label: option })), { value: DECIDE, label: 'You decide' }]);
      return answer === DECIDE ? undefined : answer;
    };
    let seen: string | undefined;
    if (references.length > 0) {
      run.emit({ type: 'progress', text: 'Looking at your photo' });
      // A picture can also be made without having seen it.
      seen = await interpreter.look(references, run.abort.signal).catch((error: unknown) => {
        run.abort.signal.throwIfAborted();
        console.warn('Could not look at the photo:', error);
        return undefined;
      });
      if (seen) run.emit({ type: 'notice', text: 'I looked at your photo.', details: seen });
    }
    const guide = guideFor?.(kind, wish);
    const { meaning, prompt } = await interpreter.describe(kind, wish, references.length, ask, run.abort.signal, guide?.text, seen);
    run.emit({ type: 'notice', text: `Understood: ${meaning}${guide ? ` (with the skill "${guide.name}")` : ''}`, details: prompt });
    if (kind !== 'video' || !seen) return { prompt };
    const { first, video } = await interpreter.firstPicture(seen, wish, references.length, run.abort.signal, guide?.text);
    if (video) run.emit({ type: 'notice', text: 'I planned the movement and its sounds.', details: video });
    return { prompt: video ?? prompt, ...(first && isModelInstalled('reference') ? { first } : {}) };
  } catch (error) {
    run.abort.signal.throwIfAborted();
    console.warn('Could not read the description:', error);
    return { prompt: wish };
  } finally {
    await interpreter.release();
  }
}
/** Which models make a picture, in the order in which they work. Empty if there is no choice, and undefined if the user cancelled. */
async function chooseModels(wish: string, references: number, run: Run, { models = [], picked }: Assistant): Promise<MediaModel[] | undefined> {
  // Sexual words never go with a photo the user adds. An ordinary wish may still use one picture. Only one model can put several photos together.
  const possible = references > 1 ? [] : models.filter(({ isMature: isForAdults }) => references === 0 || !isForAdults || !isSexualPrompt(wish));
  if (possible.length < 2) return [];
  const usual = references > 0 ? 'reference' : picked ?? usualModel('image');
  const first = possible.find(({ id }) => id === usual) ?? possible.find(({ isMature: isForAdults }) => !isForAdults) ?? possible[0];
  const chosen = await run.askMany('Which models should make this picture?', `${wish}\n\nTick one, or several to combine them. They work in the order in which you tick them, and each one goes on with the picture of the one before. You get a picture from every step. Each more model takes about half a minute longer.${leftOut(models, references, isSexualPrompt(wish))}`,
    possible.map(({ id, name, detail, isMature: isForAdults }) => ({ value: id, label: isForAdults ? `${name} (18+)` : name, detail })), { ...(first ? { ticked: [first.id] } : {}), isOrdered: true });
  if (!chosen || chosen.length === 0) return undefined;
  return chosen.flatMap((value) => possible.filter(({ id }) => id === value).map(({ id }) => id));
}

/** Which model makes a video. Undefined if the user cancelled, and no model if there is nothing to choose from. */
async function chooseFilm(wish: string, references: number, run: Run, { films = [], picked }: Assistant): Promise<{ value?: string; model?: MediaModel } | undefined> {
  const own = SOUND.filter(({ model }) => isModelInstalled(model));
  // The choice in the menu says it already.
  if (picked && kindOf(familyOf(picked)) === 'video') return { model: picked };
  const added = films.filter(({ isMature: isForAdults }) => references === 0 || !isForAdults || !isSexualPrompt(wish));
  const options = [...own, ...added.map(({ id, name, detail, isMature: isForAdults }) => ({ value: id, label: isForAdults ? `${name} (18+)` : name, detail, model: id }))];
  if (options.length < 2) return options[0] ? { model: options[0].model } : {};
  const answer = await run.ask('Which model should make this video?', `${wish}${leftOut(films, references, isSexualPrompt(wish))}`, [...options.map(({ value, label, detail }) => ({ value, label, ...(detail ? { detail } : {}) })), { value: 'cancel', label: 'Cancel' }]);
  const chosen = options.find(({ value }) => value === answer);
  return chosen && { value: chosen.value, model: chosen.model };
}

/** Says why a model is missing in the choice, instead of leaving it out in silence. */
export function leftOut(models: PictureModel[], references: number, sexual = false): string {
  const names = references === 0 || !sexual ? [] : models.filter(({ isMature: isForAdults }) => isForAdults).map(({ name }) => name);
  return names.length === 0 ? '' : `\n\nNot offered here: ${names.join(', ')}. ${names.length === 1 ? 'It was' : 'They were'} made for 18+ pictures, and such a model never gets a photo together with sexual words. Without the photo, you can choose ${names.length === 1 ? 'it' : 'them'}.`;
}

/** Makes a picture or video and adds it to the chat, switching engines first if needed. */
export async function createMedia(engines: Pick<Engines, 'create' | 'isLoaded'>, { kind, prompt: said }: MediaOrder, chatId: string, run: Run, saving: Blur, assistant: Assistant = {}): Promise<void> {
  const references = await findReferences(kind, assistant.said ?? said, chatId, run, assistant);
  const wish = withoutPaths(said) || said;
  if (!references) {
    run.emit({ type: 'notice', text: 'Nothing was made.' });
    return;
  }
  // A picture this chat already made is not a photo the user added. The next words-only prompt can go on from it.
  const fromThread = Boolean(assistant.last) && (assistant.attached ?? []).filter(isHelp).length === 0;
  const userPhotos = fromThread ? 0 : references.length;
  const chosen = kind === 'image' ? await chooseModels(wish, userPhotos, run, assistant) : [];
  const film = kind === 'video' && chosen ? await chooseFilm(wish, userPhotos, run, assistant) : {};
  if (!chosen || !film) {
    run.emit({ type: 'notice', text: 'Nothing was made.' });
    return;
  }
  const [starts, ...others] = chosen;
  // Looked at before anything reads the wish, and again once it was turned into a longer description.
  // A model from Hugging Face makes what its family can make, so there is nothing to ask.
  const named = film.model ?? assistant.picked;
  const own = named?.startsWith('hub:') && kindOf(familyOf(named)) === kind ? named : undefined;
  const usual = usualModel(kind);
  // A model that the user added and picked wins. Otherwise pictures go to the one that is made for changing them.
  // The others can only start from one picture.
  const isSpecial = userPhotos > 0 && (!own || userPhotos > 1) && isModelInstalled('reference');
  let model: MediaModel = starts ?? (kind === 'image' && isSpecial ? 'reference' : own ?? usual ?? 'image');
  if (!starts && kind === 'image' && isSpecial && own && familyOf(own) !== 'reference') run.emit({ type: 'notice', text: `${nameOf(own)} can only start from one photo, so ${nameOf('reference')} puts these together.` });
  const { shape } = assistant;
  const isForAdults = chosen.length > 0 ? chosen.some((one) => isMature(one)) : own !== undefined && isMature(own);
  const first = judgePrompt(wish, userPhotos > 0, isForAdults);
  // Later prompts in the same chat keep the user's words, so a reader cannot turn "woman" into a word that is refused.
  const { prompt: described, first: beginning } = first.kind === 'refused' || fromThread ? { prompt: wish } : await understand(kind, wish, references, run, assistant);
  // A thread goes on from the words that made the picture before, so a new wish still keeps that person.
  const continuesThread = fromThread && Boolean(assistant.lastPrompt);
  const continued = continuesThread ? goesOnFrom(assistant.lastPrompt ?? '', described) : described;
  const prompt = kind === 'video' ? keepAlive(continued, `${wish} ${beginning ?? ''}`) : continued;
  const second = judgePrompt(`${prompt} ${beginning ?? ''}`, userPhotos > 0, isForAdults);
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

  if (film.model) ({ model } = film);

  const started = Date.now();
  let sources = references;
  if (beginning && shape) {
    run.emit({ type: 'progress', text: 'Making the first picture of the video' });
    const picture = await engines.create('image', 'reference', beginning, (progress) => run.emit({ type: 'progress', ...progress }), () => undefined, run.abort.signal, references, firstPictureSize(model, shape));
    run.emit({ type: 'media', kind: 'image', name: await addPreview(chatId, 'image', beginning, picture, run.abort.signal), prompt: beginning, ...(isBlurred ? { isBlurred } : {}) });
    run.emit({ type: 'notice', text: 'The video begins with this picture, made from your photo.', details: beginning });
    sources = [picture];
  }
  const wasLoaded = engines.isLoaded(model);
  const data = await engines.create(
    kind,
    model,
    prompt,
    (progress) => run.emit({ type: 'progress', ...progress }),
    () => {
      if (!wasLoaded) run.emit({ type: 'notice', text: `${nameOf(model)} is loaded and ready.` });
    },
    run.abort.signal,
    sources,
    undefined,
    continuesThread ? 0.9 : undefined,
  );
  if (kind === 'video') run.emit({ type: 'progress', text: 'Writing the video file' });
  const cut = kind === 'video' && sources.length > 0 ? startSeconds(model) : 0;
  const name = await addPreview(chatId, kind, prompt, data, run.abort.signal, cut);
  const blur = isBlurred ? { isBlurred } : {};
  const madeBy = [nameOf(model)];
  run.emit({ type: 'media', kind, name, prompt, madeBy: [...madeBy], ...blur, ...(kind === 'video' ? { hasSound: familyOf(model) === 'soundVideo' } : {}) });
  // The first model decides on the pose and the composition. Each of the others adds what it does better, such as light, skin or what the words say.
  // 18+ models may work together only from words. A photo the user added never goes on to another model for that.
  const wordsOnly = userPhotos === 0;
  const sexual = isForAdults || judgePrompt(wish).kind === 'mature' || judgePrompt(prompt).kind === 'mature';
  if (others.length > 0 && sexual && !wordsOnly) {
    run.emit({ type: 'notice', text: `For this picture, only ${nameOf(model)} was used. Models for 18+ content work together only from words, without a photo.` });
  } else {
    let latest = data;
    for (const next of others) {
      run.emit({ type: 'progress', text: `${nameOf(next)} goes on with the picture` });
      latest = await engines.create('image', next, prompt, (progress) => run.emit({ type: 'progress', ...progress }), () => undefined, run.abort.signal, [latest]);
      madeBy.push(nameOf(next));
      run.emit({ type: 'media', kind, name: await addPreview(chatId, kind, prompt, latest, run.abort.signal), prompt, madeBy: [...madeBy], ...blur });
    }
    if (others.length > 0) run.emit({ type: 'notice', text: `The first picture is from ${nameOf(model)}. ${others.map((next, i) => `Number ${i + 2} is from ${nameOf(next)}, made from the one before.`).join(' ')}` });
  }
  if (film.value === 'both') {
    run.emit({ type: 'media', kind, name: await addSilentCopy(chatId, name), prompt, ...blur, hasSound: false });
  }
  run.emit({ type: 'notice', text: `Your ${MEDIA_WORDS[kind]} took ${Math.round((Date.now() - started) / 1000)} seconds.` });
}
