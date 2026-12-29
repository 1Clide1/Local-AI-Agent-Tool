import { mkdir, statfs } from 'node:fs/promises';
import path from 'node:path';
import { MODELS_DIR } from '../config.js';
import { checkRepo } from './huggingFace.js';
import { rememberSource } from '../modelSources.js';
import { statistics } from '../statistics.js';
import { modelDownloads, modelIdOf } from './modelDownloads.js';
import { modelLinks } from './modelLinks.js';
import type { Machine } from './speed.js';
import { tooLarge } from './suggest.js';

const GB = 1e9;
/** Kept free on the drive. One GB is enough for small models, because laptops often have small drives. */
const spareBytes = (bytes: number) => (bytes < 3 * GB ? 1 * GB : 10 * GB);

/** Free space on the drive that new models go to. */
export async function freeBytes(): Promise<number> {
  await mkdir(MODELS_DIR, { recursive: true });
  const disk = await statfs(MODELS_DIR);
  return disk.bavail * disk.bsize;
}

export const hasRoom = (bytes: number, free: number): boolean => free - bytes >= spareBytes(bytes);

export const roomNeeded = (bytes: number): string => `This model needs ${((bytes + spareBytes(bytes)) / GB).toFixed(1)} GB of free space on the drive`;

/**
 * Checks the space and the link, and then downloads the model in the background. The file only stays if its fingerprint is
 * the one that Hugging Face gave. Returns when the download has begun. Its end is reported in `modelDownloads.status`.
 */
export async function downloadModel(repo: string, file: string, machine: Machine, signal?: AbortSignal): Promise<void> {
  const parts = await modelLinks.resolve(checkRepo(repo), file, { signal, isStrict: true });
  const bytes = parts.reduce((sum, p) => sum + p.bytes, 0);
  const problem = tooLarge(bytes, machine);
  if (problem) throw new Error(problem);
  const free = await freeBytes();
  if (!hasRoom(bytes, free)) throw new Error(`${roomNeeded(bytes)}, and ${(free / GB).toFixed(1)} GB is free.`);
  if (modelDownloads.isBusy) throw new Error('Another model is still being downloaded.');
  void modelDownloads.start(path.posix.basename(file), parts, path.join(MODELS_DIR, path.posix.basename(repo)), repo).then(() => {
    // Every file was compared with the fingerprint from this ID.
    if (modelDownloads.status?.state !== 'done') return;
    rememberSource(modelIdOf(file), repo);
    statistics.addDownload({ repo, file, bytes });
  });
}
