import { readdir, realpath, rm, rmdir, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { ModelInfo, Settings } from '../../shared/types.js';
import { CONTEXT } from '../../shared/types.js';
import { MODELS_DIR } from '../config.js';
import { readModelFacts } from './gguf.js';
import { readGpu } from './hardware.js';

export interface Model extends ModelInfo {
  path: string;
  /** All files of a split model. */
  parts: string[];
  /** Vision projector found next to the model. */
  vision?: string;
  predictsAhead: boolean;
}

const HUGGING_FACE = path.join(process.env.HF_HOME ?? path.join(os.homedir(), '.cache/huggingface'), 'hub');
const SHARD = /-(\d{5})-of-(\d{5})\.gguf$/i;
/** Left free on the graphics card for the conversation and for Windows. */
const GPU_RESERVE_GB = 2;
const MAX_RECENT = 10;
/** Parts of the picture and video models, which cannot chat. */
export const MEDIA_FOLDER = 'media';

async function findFiles(dir: string, depth: number): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(
    entries.map(async (e) => {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) return depth > 0 ? findFiles(full, depth - 1) : [];
      return /\.gguf$/i.test(e.name) ? [full] : [];
    }),
  );
  return nested.flat();
}

/** Default context: large when the model shares RAM anyway, small enough to stay on the GPU when it does not. */
function defaultContext(fitsGpu: boolean, maxContext: number): number {
  return Math.min(fitsGpu ? 65536 : 131072, maxContext);
}

/** Models in the project's folder and in the Hugging Face download cache, fastest first. */
export async function findModels(gpuGb: number, dirs = [MODELS_DIR, HUGGING_FACE]): Promise<Model[]> {
  const isMediaFile = (file: string) => dirs.some((d) => path.relative(d, file).split(path.sep)[0] === MEDIA_FOLDER);
  const files = (await Promise.all(dirs.map((d) => findFiles(d, 4)))).flat().filter((f) => !isMediaFile(f));
  const isModel = (file: string) => {
    const shard = SHARD.exec(file)?.[1];
    return !/^(mmproj|mtp|dflash)/i.test(path.basename(file)) && (!shard || shard === '00001');
  };
  const modelFiles = files.filter(isModel);
  /** A projector only fits its own model, so it is ignored in a folder with several models. */
  const findVision = (file: string) => {
    const dir = path.dirname(file);
    if (modelFiles.filter((f) => path.dirname(f) === dir).length > 1) return undefined;
    return files.find((f) => path.dirname(f) === dir && /^mmproj/i.test(path.basename(f)));
  };
  const models = await Promise.all(
    modelFiles.map(async (file): Promise<Model | undefined> => {
      const prefix = file.replace(SHARD, '');
      const parts = SHARD.test(file) ? files.filter((f) => f.replace(SHARD, '') === prefix) : [file];
      // Still being copied, or a part is missing.
      if (parts.length < Number(SHARD.exec(file)?.[2] ?? 1)) return undefined;
      const sizes = await Promise.all(parts.map(async (p) => (await stat(p).catch(() => ({ size: 0 }))).size));
      const sizeGb = sizes.reduce((a, b) => a + b, 0) / 1024 ** 3;
      const facts = await readModelFacts(file).catch(() => undefined);
      if (!facts) return undefined; // not a model, damaged, or not completely copied yet
      const trained = facts.trainedContext ?? CONTEXT.min;
      const maxContext = Math.max(CONTEXT.min, Math.min(CONTEXT.max, trained - (trained % CONTEXT.step)));
      const fitsGpu = sizeGb <= gpuGb - GPU_RESERVE_GB;
      return {
        id: path.basename(prefix, '.gguf'),
        path: file,
        parts,
        isShared: path.relative(MODELS_DIR, file).startsWith('..') || path.isAbsolute(path.relative(MODELS_DIR, file)),
        predictsAhead: facts.predictsAhead,
        vision: findVision(file),
        sizeGb,
        fitsGpu,
        maxContext,
        defaultContext: defaultContext(fitsGpu, maxContext),
      };
    }),
  );
  return models.filter((m) => m !== undefined).sort((a, b) => a.sizeGb - b.sizeGb);
}

/** Every model the user can run right now. */
export async function installedModels(): Promise<Model[]> {
  const gpu = await readGpu();
  return findModels((gpu?.totalMb ?? 0) / 1024);
}

/** Deletes a model's files for good. The caller must have asked the user. */
export async function deleteModel({ parts, vision }: Pick<Model, 'parts' | 'vision'>): Promise<void> {
  for (const file of vision ? [...parts, vision] : parts) {
    // Hugging Face's folder holds links, and the data is elsewhere.
    const data = await realpath(file);
    await rm(data);
    if (data !== file) await rm(file, { force: true });
  }
  const folder = path.dirname(parts[0]!);
  // Only succeeds if nothing else is in it.
  if (path.resolve(folder) !== path.resolve(MODELS_DIR)) await rmdir(folder).catch(() => undefined);
}

/** Moves a model to the front of the recently used ones. */
export function markUsed(recent: Settings['recentModels'], id: string, now = new Date()): Settings['recentModels'] {
  return [{ id, usedAt: now.toISOString() }, ...recent.filter((m) => m.id !== id)].slice(0, MAX_RECENT);
}
