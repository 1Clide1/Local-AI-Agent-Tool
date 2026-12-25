import { realpath, stat, statfs } from 'node:fs/promises';
import path from 'node:path';
import type { ListedModel, ModelList } from '../shared/types.js';
import type { Model } from './llama/models.js';
import { MODEL_NAMES, modelFiles, type MediaModel } from './media/mediaModels.js';
import { findSpeechModel } from './speech/whisper.js';

const GB = 1024 ** 3;
const MEDIA_USES: Record<MediaModel, string> = { image: 'Pictures', silentVideo: 'Video without sound', soundVideo: 'Video with sound' };

async function describe(name: string, use: string, files: string[]): Promise<ListedModel[]> {
  // Hugging Face's folder holds links, and the data can be on another drive.
  const real = await Promise.all(files.map((f) => realpath(f).catch(() => undefined)));
  const found = real.filter((f) => f !== undefined);
  if (!found[0]) return [];
  const sizes = await Promise.all(found.map((f) => stat(f).then((s) => s.size, () => 0)));
  return [{ name, use, sizeGb: sizes.reduce((a, b) => a + b, 0) / GB, drive: path.parse(found[0]).root }];
}

/** Every model on this computer that the app can use, with its size and drive. */
export async function listAllModels(chatModels: Pick<Model, 'id' | 'parts' | 'vision'>[]): Promise<ModelList> {
  const speech = findSpeechModel();
  const models = (
    await Promise.all([
      ...chatModels.map((m) => describe(m.id, 'Chat', m.vision ? [...m.parts, m.vision] : m.parts)),
      ...(Object.keys(MEDIA_USES) as MediaModel[]).map((m) => describe(MODEL_NAMES[m], MEDIA_USES[m], modelFiles(m))),
      ...(speech ? [describe(path.parse(speech).name, 'Voice input', [speech])] : []),
    ])
  ).flat();
  const roots = [...new Set(models.map((m) => m.drive))];
  const drives = await Promise.all(roots.map(async (root) => {
    const disk = await statfs(root);
    return { root, freeGb: (disk.bavail * disk.bsize) / GB };
  }));
  return { models, drives };
}
