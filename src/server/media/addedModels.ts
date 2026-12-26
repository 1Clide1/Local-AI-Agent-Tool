import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { MODELS_DIR } from '../config.js';
import { MEDIA_FOLDER } from '../llama/models.js';

/** How a model wants to be used. A wrong number of steps gives noise or burnt colours. */
export const RECIPES = {
  zTurbo: { family: 'image', steps: 8, guidance: 1, detail: 'Pictures in about 15 seconds.' },
  zBase: { family: 'image', steps: 28, guidance: 4, detail: 'Pictures with more variety, in about 2 minutes.' },
  klein: { family: 'reference', steps: 4, guidance: 1, detail: 'Pictures in about 15 seconds.' },
  sdxl: { family: 'sdxl', steps: 28, guidance: 6, detail: 'Stable Diffusion XL. Pictures in many styles, in under a minute.' },
  fastWan: { family: 'silentVideo', steps: 3, guidance: 1, detail: 'Videos of a few seconds without sound, in about 2 minutes.' },
  wanTurbo: { family: 'silentVideo', steps: 4, guidance: 1, detail: 'Videos of a few seconds without sound, in about 2 minutes.' },
} as const;
export type Recipe = keyof typeof RECIPES;

const addedSchema = z.object({ id: z.templateLiteral(['hub:', z.string()]), name: z.string(), recipe: z.enum(Object.keys(RECIPES) as [Recipe, ...Recipe[]]), file: z.string(), repo: z.string(), isMature: z.boolean().optional() });
export type AddedModel = z.infer<typeof addedSchema>;

/** Next to the models, so that they are still known if the app's own data is lost. */
const FILE = path.join(MODELS_DIR, MEDIA_FOLDER, 'added-models.json');

/** The picture and video models that the user downloaded from Hugging Face, also those whose files are gone. */
export function addedModels(file = FILE): AddedModel[] {
  if (!existsSync(file)) return [];
  try {
    return z.array(addedSchema).parse(JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    return []; // damaged: the models can be downloaded again without loading anything, because their files are still there
  }
}

export function rememberModel(model: AddedModel, file = FILE): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify([...addedModels(file).filter(({ id }) => id !== model.id), model], undefined, 2));
}
