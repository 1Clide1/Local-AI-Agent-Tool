import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { DATA_DIR } from './config.js';

const FILE = path.join(DATA_DIR, 'model-sources.json');
const schema = z.record(z.string(), z.object({ repo: z.string(), date: z.string() }));
export type ModelSource = z.infer<typeof schema>[string];

function readAll(file: string): z.infer<typeof schema> {
  try {
    return schema.parse(JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    return {}; // nothing was downloaded with the app yet
  }
}

/** Notes the ID on Hugging Face that a model came from. Only called after its fingerprint was found to be the one from there. */
export function rememberSource(modelId: string, repo: string, file = FILE): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ ...readAll(file), [modelId]: { repo, date: new Date().toISOString() } }));
}
export const sourceOf = (modelId: string, file = FILE): ModelSource | undefined => readAll(file)[modelId];
