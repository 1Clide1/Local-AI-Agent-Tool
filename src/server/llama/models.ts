import { readdir, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { ModelInfo, Settings } from '../../shared/types.js';
import { MOST_USED } from './hardware.js';
import { CONTEXT } from '../../shared/types.js';
import { modelDirs } from '../modelFolders.js';
import { knowsTools } from './chatTemplate.js';
import { readModelFacts } from './gguf.js';
import { readGraphics } from './hardware.js';

/** A model with everything that its files say. Its speed depends on the computer and is added for the page. */
export interface Model extends Omit<ModelInfo, 'tokensPerSecond' | 'isMeasured' | 'reliability' | 'speed'> {
  architecture?: string;
  hasExperts?: boolean;
  path: string;
  /** All files of a split model. */
  parts: string[];
  /** Vision projector found next to the model. */
  vision?: string;
  predictsAhead: boolean;
  hasGpu: boolean;
}

const HUGGING_FACE = path.join(process.env.HF_HOME ?? path.join(os.homedir(), '.cache/huggingface'), 'hub');
const SHARD = /-(\d{5})-of-(\d{5})\.gguf$/i;
/** Left free on the graphics card for the conversation and for Windows. */
const GPU_RESERVE_GB = 2;
const MAX_RECENT = 10;
/** Parts of the picture and video models, which cannot chat. */
export const MEDIA_FOLDER = 'media';

/** Lists the model files in a folder and its subfolders. */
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

/** Models that stayed fully on the graphics card with a large context when they were measured. */
const FAST_WHEN_LARGE = /gemma-4-E4B/i;

/**
 * Contexts that were measured on an RTX 3070 with 8 GB, because the estimate below is careful. Qwen 3.5 4B takes 75% of the card with 96K and
 * writes 104 tokens per second, as with 64K. With 128K it takes 84% and writes 74.
 */
const MEASURED: [name: RegExp, gpuGb: number, tokens: number][] = [[/^Qwen3\.5-4B-Q4_K_M/i, 8, 98_304]];

/** What the system and the engine take on the graphics card next to a model and its conversations. Measured on an RTX 3070. */
const GPU_OVERHEAD_GB = 2.35;
/** Tested well in long work. Larger ones cost more than half of the speed. */
const LARGE_CONTEXT = 131_072;
/** Qwen 4 on an 8 GB card: the user's wish for long work. The way args.ts stores the conversation makes it as fast as 64K was. */
const LONG_WORK: [name: RegExp, gpuGb: number, tokens: number][] = [[/^Qwen4-35B-A3B/i, 8, 114_688]];
/**
 * For models that share RAM, a larger conversation takes room on the card away from the model itself. Measured with Qwen 4: 64K instead
 * of 128K writes 9% faster and reads 31% faster, which counts most when agents browse. Older messages are summarised sooner.
 */
const SHARED_CONTEXT = 65_536;

/**
 * The largest context that costs no speed. As long as a model and the whole conversation fit on the graphics card, the size does not
 * matter. One step too much, and the model writes at a third of the speed: 44 instead of 121 tokens per second with Llama 3.2 3B.
 * A processor alone reads a long conversation too slowly.
 */
export function defaultContext(model: { id: string; sizeGb: number; fitsGpu: boolean; maxContext: number; bytesPerToken?: number }, gpuGb: number): number {
  const { id, sizeGb, fitsGpu, maxContext, bytesPerToken } = model;
  if (gpuGb === 0) return CONTEXT.min;
  if (!fitsGpu) return Math.min(LONG_WORK.find(([name, least]) => name.test(id) && gpuGb >= least)?.[2] ?? SHARED_CONTEXT, maxContext);
  const measured = MEASURED.find(([name, least]) => name.test(id) && gpuGb >= least)?.[2];
  if (measured) return Math.min(measured, maxContext);
  if (FAST_WHEN_LARGE.test(id)) return Math.min(LARGE_CONTEXT, maxContext);
  if (!bytesPerToken) return CONTEXT.min;
  const room = Math.max(0, gpuGb * MOST_USED - GPU_OVERHEAD_GB - sizeGb) * 1024 ** 3;
  const tokens = Math.floor(room / bytesPerToken / CONTEXT.step) * CONTEXT.step;
  return Math.min(Math.max(tokens, CONTEXT.min), LARGE_CONTEXT, maxContext);
}

/** Models in the project's folder and in the Hugging Face download cache, fastest first. */
export async function findModels(gpuGb: number, dirs = [...modelDirs(), HUGGING_FACE]): Promise<Model[]> {
  const own = modelDirs();
  const isMediaFile = (file: string) => dirs.some((d) => path.relative(d, file).split(path.sep)[0] === MEDIA_FOLDER);
  const files = (await Promise.all(dirs.map((d) => findFiles(d, 4)))).flat().filter((f) => !isMediaFile(f));
  const isModel = (file: string) => {
    const shard = SHARD.exec(file)?.[1];
    return !/^(mmproj|mtp|dflash|dspark)/i.test(path.basename(file)) && (!shard || shard === '00001');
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
        isShared: !own.some((dir) => !/^\.\.|:/.test(path.relative(dir, file))),
        predictsAhead: facts.predictsAhead,
        canUseTools: await knowsTools(file),
        ...(facts.architecture ? { architecture: facts.architecture } : {}),
        ...(facts.hasExperts ? { hasExperts: true } : {}),
        hasGpu: gpuGb > 0,
        vision: findVision(file),
        sizeGb,
        fitsGpu,
        maxContext,
        defaultContext: defaultContext({ id: path.basename(prefix), sizeGb, fitsGpu, maxContext, bytesPerToken: facts.bytesPerToken }, gpuGb),
      };
    }),
  );
  return models.filter((m) => m !== undefined).sort((a, b) => a.sizeGb - b.sizeGb);
}

/** Every model the user can run right now. */
export async function installedModels(): Promise<Model[]> {
  return findModels((await readGraphics())?.gb ?? 0);
}

/** Moves a model to the front of the recently used ones. */
export function markUsed(recent: Settings['recentModels'], id: string, now = new Date()): Settings['recentModels'] {
  return [{ id, usedAt: now.toISOString() }, ...recent.filter((m) => m.id !== id)].slice(0, MAX_RECENT);
}
