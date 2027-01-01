import { existsSync } from 'node:fs';
import { mkdir, realpath, rm, rmdir, stat, statfs } from 'node:fs/promises';
import path from 'node:path';
import type { ListedModel, ModelKind, ModelList } from '../shared/types.js';
import { MEDIA_FOLDER, type Model } from './llama/models.js';
import { writableDrives } from './library/drives.js';
import { SYSTEM } from './platform.js';
import type { MediaFamily, MediaModelId } from '../shared/media.js';
import { RECIPES, addedModels } from './media/addedModels.js';
import { MODEL_NAMES, kindOf, modelFiles, partsOf } from './media/mediaModels.js';
import { loadSettings } from './config.js';
import { isLowSpec } from '../shared/lowSpec.js';
import { modelDirs, modelsDirAt } from './modelFolders.js';
import { sourceOf } from './modelSources.js';
import { recycle, type Recycled } from './recycle.js';
import { SPEECH_FOLDER, findSpeechModel } from './speech/whisper.js';

const GB = 1024 ** 3;
/** Left free on a drive that a model moves to. */
const RESERVE_GB = 1;
const MEDIA: Record<MediaFamily, { use: string; kind: ModelKind }> = {
  image: { use: 'Pictures', kind: 'image' },
  reference: { use: 'Pictures from reference pictures', kind: 'image' },
  sdxl: { use: 'Pictures', kind: 'image' },
  silentVideo: { use: 'Video without sound', kind: 'video' },
  soundVideo: { use: 'Video with sound', kind: 'video' },
};

type ChatModel = Pick<Model, 'id' | 'parts' | 'vision' | 'isShared' | 'canUseTools'>;

/** A model with its files, as the app finds them. */
export interface StoredModel extends Pick<ListedModel, 'id' | 'name' | 'use' | 'kind' | 'isShared'> {
  files: string[];
  /** Its folder inside a models folder. */
  folder: string;
}

/** What is left of a model after some of its files were deleted outside the app. It cannot run, but it takes space and can still be deleted. */
const leftover = (model: MediaModelId, name: string) => (partsOf(model).every((file) => existsSync(file)) ? {} : { name: `Leftover files of ${name}`, use: 'Cannot be used until it is downloaded again' });

/** Every model of every kind with its files. */
export function storedModels(chatModels: ChatModel[]): StoredModel[] {
  const speech = findSpeechModel();
  // Agents work with tools, and weak computers have no agents.
  const isLight = isLowSpec(loadSettings());
  const hasAgents = !isLight;
  const unused = isLight ? { use: 'Not used in low-spec mode' } : {};
  return [
    ...chatModels.map((m): StoredModel => ({
      id: `chat:${m.id}`, name: m.id, use: m.canUseTools && hasAgents ? 'Chat and Agents' : 'Chat', kind: 'chat', isShared: m.isShared, folder: m.id, files: m.vision ? [...m.parts, m.vision] : m.parts,
    })),
    // Low-spec mode cannot use these, but they take a lot of space, so they can still be moved and deleted.
    ...(Object.keys(MEDIA) as MediaFamily[]).map((m): StoredModel => ({
      id: `media:${m}`, name: MODEL_NAMES[m], ...MEDIA[m], ...unused, ...leftover(m, MODEL_NAMES[m]), isShared: false, folder: MEDIA_FOLDER, files: modelFiles(m),
    })),
    ...addedModels().map(({ id, name, recipe }): StoredModel => {
      const kind = kindOf(RECIPES[recipe].family);
      return { id: `media:${id}`, name, kind, use: kind === 'image' ? 'Pictures' : 'Video without sound', ...unused, ...leftover(id, name), isShared: false, folder: MEDIA_FOLDER, files: modelFiles(id) };
    }),
    ...(speech ? [{ id: 'voice', name: path.parse(speech).name, use: 'Voice input', kind: 'voice' as const, isShared: false, folder: SPEECH_FOLDER, files: [speech] }] : []),
  ].filter((m) => m.files.length > 0);
}

/** Adds the size and drive of a model. Returns nothing if its files are gone. */
async function describe({ files, id, name, use, kind, isShared }: StoredModel): Promise<ListedModel | undefined> {
  // Hugging Face's folder holds links, and the data can be on another drive.
  const real = (await Promise.all(files.map((f) => realpath(f).catch(() => undefined)))).filter((f) => f !== undefined);
  if (!real[0]) return undefined;
  const sizes = await Promise.all(real.map((f) => stat(f).then((s) => s.size, () => 0)));
  const source = sourceOf(name)?.repo;
  return { id, name, use, kind, isShared, sizeGb: sizes.reduce((a, b) => a + b, 0) / GB, drive: path.parse(real[0]).root, folder: path.dirname(real[0]), ...(source ? { source } : {}) };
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
  return { models, drives, folders: loadSettings().modelFolders, targets: SYSTEM !== 'windows' ? [] : writable.map(({ root, freeGb }) => ({ root, freeGb: (freeGb * 1e9) / GB })) };
}

export interface FileMove {
  /** The file with the data. */
  from: string;
  to: string;
  bytes: number;
}

/** Folders of the system and of programs. A model there could be lost with an update, or needs the rights of an administrator. */
const BELONGS_TO_SYSTEM = /^[a-z]:\\(windows|program files( \(x86\))?|programdata|\$recycle\.bin|system volume information)(\\|$)|^\/(etc|usr|bin|sbin|lib\w*|boot|dev|proc|sys)(\/|$)/i;

/** The free space on the drive of a folder that may not exist yet. */
async function freeAt(dir: string): Promise<number> {
  for (let place = dir; ; place = path.dirname(place)) {
    const disk = await statfs(place).catch(() => undefined);
    if (disk) return (disk.bavail * disk.bsize) / GB;
    if (path.dirname(place) === place) throw new Error('That drive is not available');
  }
}

/** One folder can be written in several ways, such as through a link or with the short names of Windows. The last parts may not exist yet. */
async function realPlace(place: string): Promise<string> {
  const real = await realpath(place).catch(() => undefined);
  const above = path.dirname(place);
  return real ?? (above === place ? place : path.join(await realPlace(above), path.basename(place)));
}

/** Works out where the files of a model go: to a drive, or into any folder that the user names. Only makes the folder. */
export async function planMove(model: StoredModel, place: string): Promise<FileMove[]> {
  if (!/^[a-z]:$/i.test(place) && !path.isAbsolute(place)) throw new Error('Give a drive such as D:\\ or the whole path of a folder');
  const target = modelsDirAt(place);
  if (BELONGS_TO_SYSTEM.test(target) || target.startsWith('\\\\')) throw new Error('Models cannot go into a folder of the system or on another computer');
  const dir = path.join(target, model.folder);
  const isSame = (a: string, b: string) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
  const [realTarget, realDir] = await Promise.all([realPlace(target), realPlace(dir)]);
  const moves = await Promise.all(model.files.map(async (file): Promise<FileMove> => {
    const from = await realpath(file);
    const to = path.join(dir, path.basename(file));
    if (isSame(from, path.join(realDir, path.basename(file))) || isSame(path.dirname(from), realTarget)) throw new Error(`The model is already in ${target}`);
    return { from, to, bytes: (await stat(from)).size };
  }));
  const neededGb = moves.reduce((sum, m) => sum + m.bytes, 0) / GB + RESERVE_GB;
  if ((await freeAt(dir)) < neededGb) throw new Error(`${path.parse(dir).root} needs ${neededGb.toFixed(1)} GB of free space for this`);
  await mkdir(dir, { recursive: true }).catch(() => {
    throw new Error(`The app may not write to ${target}`);
  });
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
  await removeEmptyFolder(files);
}

async function removeEmptyFolder(files: string[]): Promise<void> {
  if (files[0] === undefined) return;
  const folder = path.resolve(path.dirname(files[0]));
  // Only succeeds if nothing else is in it.
  if (!modelDirs().some((dir) => path.resolve(dir) === folder)) await rmdir(folder).catch(() => undefined);
}

/** Moves a model to the recycle bin of the device. If the bin cannot take it, nothing changes, and the user has to decide. */
export async function recycleFiles(files: string[]): Promise<Recycled> {
  const data = await Promise.all(files.map((file) => realpath(file)));
  const result = await recycle(data);
  if (!result.isDone) return result;
  // Hugging Face's folder holds links, which lead nowhere now.
  await Promise.all(files.map((file) => rm(file, { force: true })));
  await removeEmptyFolder(files);
  return result;
}
