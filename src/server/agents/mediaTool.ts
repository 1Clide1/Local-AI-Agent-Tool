import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { MEDIA_WORDS } from '../../shared/media.js';
import type { Chat } from '../../shared/types.js';
import { isReallyInside } from '../agent/guardrails.js';
import type { Run } from '../agent/run.js';
import { define, ok, type Tool } from '../agent/tools.js';
import type { Engines } from '../engines.js';
import type { Model } from '../llama/models.js';
import { addPreview } from '../media/creations.js';
import { judgePrompt } from '../media/mature.js';
import { isModelInstalled, type MediaModel } from '../media/mediaModels.js';

const ENDINGS = { image: '.png', video: '.webm' } as const;
const LOOK_MS = 300;

interface Options {
  engines: Pick<Engines, 'create' | 'startChat' | 'status'>;
  /** The model that the agents run on, which comes back afterwards. */
  chatModel: () => Model | undefined;
  chat: Chat;
  run: Run;
}

/** The first of these models that is on this computer. */
export const modelFor = (kind: 'image' | 'video'): MediaModel | undefined =>
  (kind === 'image' ? (['image'] as const) : (['silentVideo', 'soundVideo'] as const)).find((model) => isModelInstalled(model));

/**
 * Lets the main agent make a picture or video. Both models do not fit on the graphics card, so the agents' own model is saved
 * and turned off meanwhile. The agent does not notice, because it waits for this tool.
 */
export function mediaTool({ engines, chatModel, chat, run }: Options): Tool {
  const bringBack = async (model: Model) => {
    run.emit({ type: 'progress', text: `Loading ${model.id} again` });
    await engines.startChat(model);
    while (engines.status().state === 'starting') await new Promise((resolve) => setTimeout(resolve, LOOK_MS));
    const { state, detail } = engines.status();
    if (state !== 'ready') throw new Error(`The model of the agents could not be loaded again: ${detail ?? state}`);
  };
  return define(
    'make_media',
    'Make a new picture (.png) or a video of a few seconds (.webm) from a description and save it in the chosen folder. Takes one to two minutes, in which everything else pauses, so only use it if the goal needs it. Describe the scene in one or two detailed English sentences.',
    { kind: z.enum(['image', 'video']), prompt: z.string().min(1).max(2_000), file: z.string().min(1).max(200).describe('Name of the new file') },
    async ({ kind, prompt, file }) => {
      const model = modelFor(kind);
      const own = chatModel();
      if (!model || !own) throw new Error(`The model for a ${MEDIA_WORDS[kind]} is not installed. The user can add it in Settings.`);
      if (chat.messages.at(-1)?.parts.some((p) => p.type === 'helper' && (p.helper.state === 'working' || p.helper.state === 'waiting'))) throw new Error('Wait until all sub-agents are done.');
      if (judgePrompt(prompt).kind !== 'normal') throw new Error('Agents do not make this. The user can do it in the Images or Video tab.');
      const target = path.resolve(chat.folder, file.toLowerCase().endsWith(ENDINGS[kind]) ? file : `${file}${ENDINGS[kind]}`);
      if (!(await isReallyInside(chat.folder, target)) || existsSync(target)) throw new Error('Use the name of a new file inside the chosen folder.');
      let data: Buffer;
      try {
        data = await engines.create(kind, model, prompt, (progress) => run.emit({ type: 'progress', ...progress }), () => undefined, run.abort.signal);
      } finally {
        await bringBack(own);
      }
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, data, { flag: 'wx' });
      run.emit({ type: 'media', kind, name: await addPreview(chat.id, kind, prompt, data, run.abort.signal), prompt });
      return ok(`Saved ${target}. The user sees it. You cannot see it yourself.`);
    },
  );
}
