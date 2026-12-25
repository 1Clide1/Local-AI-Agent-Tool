import { MEDIA_WORDS, type MediaKind } from '../../shared/media.js';
import type { ChatMessage, PromptOption } from '../../shared/types.js';
import type { Run } from '../agent/run.js';
import type { Engines } from '../engines.js';
import { MODEL_NAMES, isModelInstalled, type MediaModel } from './mediaModels.js';
import { addPreview, addSilentCopy } from './creations.js';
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

/** Makes a picture or video and adds it to the chat, switching engines first if needed. */
export async function createMedia(engines: Pick<Engines, 'create' | 'isLoaded'>, { kind, prompt }: MediaOrder, chatId: string, run: Run): Promise<void> {
  const verdict = judgePrompt(prompt);
  if (verdict.kind === 'refused') {
    run.emit({ type: 'notice', text: `${verdict.reason} Nothing was made.` });
    return;
  }
  let isBlurred = false;
  if (verdict.kind === 'mature') {
    const look = await run.ask('This looks like 18+ or mature content. Blur the preview?', prompt, [
      { value: 'blur', label: 'Blur it', detail: 'A click on it shows it.' },
      { value: 'show', label: 'Do not blur' },
      { value: 'cancel', label: 'Cancel' },
    ]);
    if (look !== 'blur' && look !== 'show') {
      run.emit({ type: 'notice', text: 'Nothing was made.' });
      return;
    }
    isBlurred = look === 'blur';
  }

  let model: MediaModel = 'image';
  let choice: string | undefined;
  if (kind === 'video') {
    const options = SOUND.filter((o) => isModelInstalled(o.model));
    choice = await run.ask('Do you want sound in this video?', prompt, [...options, { value: 'cancel', label: 'Cancel' }]);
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
      if (!wasLoaded) run.emit({ type: 'notice', text: `${MODEL_NAMES[model]} is loaded and ready. The chat model is off until you switch back.` });
    },
    run.abort.signal,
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
