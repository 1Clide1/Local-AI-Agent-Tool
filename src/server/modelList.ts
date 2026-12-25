import { mkdir, realpath, rm, rmdir, stat, statfs } from 'node:fs/promises';
import path from 'node:path';
import type { ListedModel, ModelKind, ModelList } from '../shared/types.js';
import { MEDIA_FOLDER, type Model } from './llama/models.js';
import { writableDrives } from './library/drives.js';
import { SYSTEM } from './platform.js';
import { MODEL_NAMES, modelFiles, type MediaModel } from './media/mediaModels.js';
import { modelDirs, modelsDirOn } from './modelFolders.js';
import { SPEECH_FOLDER, findSpeechModel } from './speech/whisper.js';

const GB = 1024 ** 3;
/** Left free on a drive that a model moves to. */
const RESERVE_GB = 1;
const MEDIA: Record<MediaModel, { use: string; kind: ModelKind }> = {
  image: { use: 'Pictures', kind: 'image' },
  reference: { use: 'Pictures from reference pictures', kind: 'image' },
  silentVideo: { use: 'Video without sound', kind: 'video' },
  soundVideo: { use: 'Video with sound', kind: 'video' },
};

type ChatModel = Pick<Model, 'id' | 'parts' | 'vision' | 'isShared'>;

/** A model with its files, as the app finds them. */
export interface StoredModel extends Pick<ListedModel, 'id' | 'name' | 'use' | 'kind' | 'isShared'> {
  files: string[];
  /** Its folder inside a models folder. */
  folder: string;
}

/** Every model of every kind with its files. */
export function storedModels(chatModels: ChatModel[]): StoredModel[] {
  const speech = findSpeechModel();
  return [
    ...chatModels.map((m): StoredModel => ({
      id: `chat:${m.id}`, name: m.id, use: 'Chat', kind: 'chat', isShared: m.isShared, folder: m.id, files: m.vision ? [...m.parts, m.vision] : m.parts,
    })),
    ...(Object.keys(MEDIA) as MediaModel[]).map((m): StoredModel => ({
      id: `media:${m}`, name: MODEL_NAMES[m], ...MEDIA[m], isShared: false, folder: MEDIA_FOLDER, files: modelFiles(m),
    })),
    ...(speech ? [{ id: 'voice', name: path.parse(speech).name, use: 'Voice input', kind: 'voice' as const, isShared: false, folder: SPEECH_FOLDER, files: [speech] }] : []),
  ].filter((m) => m.files.length > 0);
}

/** Adds the size and drive of a model. Returns nothing if its files are gone. */
async function describe({ files, id, name, use, kind, isShared }: StoredModel): Promise<ListedModel | undefined> {
  // Hugging Face's folder holds links, and the data can be on another drive.
  const real = (await Promise.all(files.map((f) => realpath(f).catch(() => undefined)))).filter((f) => f !== undefined);
  if (!real[0]) return undefined;
  const sizes = await Promise.all(real.map((f) => stat(f).then((s) => s.size, () => 0)));
  return { id, name, use, kind, isShared, sizeGb: sizes.reduce((a, b) => a + b, 0) / GB, drive: path.parse(real[0]).root };
}

/** Every model on this computer that the app can use, with its size and drive. */
export async function listAllModels(chatModels: ChatModel[]): Promise<ModelList> {
  const [found, writable] = await Promise.all([Promise.all(storedModels(chatModels).map(describe)), writableDrives()]);
  const models = found.filter((m) => m !== undefined);
  const roots = [...new Set(models.map((m) => m.drive))];
  const drives = await Promise.all(roots.map(async (root) => {
    const disk = await statfs(root);
    return { root, freeGb: (disk.bavail * disk.bsize) / GB };
  }));
  // Only Windows has separate drives to choose from.
  return { models, drives, targets: SYSTEM !== 'windows' ? [] : writable.map(({ root, freeGb }) => ({ root, freeGb: (freeGb * 1e9) / GB })) };
}

export interface FileMove {
  /** The file with the data. */
  from: string;
  to: string;
  bytes: number;
}

/** Works out where the files of a model go on another drive. Changes nothing. */
export async function planMove(model: StoredModel, root: string): Promise<FileMove[]> {
  const drive = (await writableDrives()).find((d) => d.root.toLowerCase() === root.toLowerCase());
  if (!drive) throw new Error('That drive is not available');
  const dir = path.join(modelsDirOn(drive.root), model.folder);
  const moves = await Promise.all(model.files.map(async (file): Promise<FileMove> => {
    const from = await realpath(file);
    if (path.parse(from).root.toLowerCase() === drive.root.toLowerCase()) throw new Error(`The model is already on ${drive.root}`);
    return { from, to: path.join(dir, path.basename(file)), bytes: (await stat(from)).size };
  }));
  const neededGb = moves.reduce((sum, m) => sum + m.bytes, 0) / GB + RESERVE_GB;
  if ((drive.freeGb * 1e9) / GB < neededGb) throw new Error(`${drive.root} needs ${neededGb.toFixed(1)} GB of free space for this`);
  await mkdir(dir, { recursive: true });
  return moves;
}

/** Deletes a model's files for good. The caller must have asked the user, or have a checked copy. */
export async function deleteFiles(files: string[]): Promise<void> {
  for (const file of files) {
    // Hugging Face's folder holds links, and the data is elsewhere.
    const data = await realpath(file).catch(() => file);
    // A part that is already gone must not keep the others from being deleted.
    await rm(data, { force: true });
    if (data !== file) await rm(file, { force: true });
  }
  if (files[0] === undefined) return;
  const folder = path.resolve(path.dirname(files[0]));
  // Only succeeds if nothing else is in it.
  if (!modelDirs().some((dir) => path.resolve(dir) === folder)) await rmdir(folder).catch(() => undefined);
}
