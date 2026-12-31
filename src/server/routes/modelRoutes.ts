import { mkdirSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import type { Express } from 'express';
import { z } from 'zod';
import { isInUse, type PackId } from '../../shared/types.js';
import { MODELS_DIR } from '../config.js';
import type { Engines } from '../engines.js';
import { driveKinds } from '../driveKinds.js';
import { HttpError } from '../httpError.js';
import { downloadModel } from '../hub/downloadModel.js';
import { downloadMediaModel, findMedia, whyNoMedia } from '../hub/findMedia.js';
import { checkRepo } from '../hub/huggingFace.js';
import { modelDownloads, modelIdOf } from '../hub/modelDownloads.js';
import { searchAny } from '../hub/searchAny.js';
import { findModels, largestGb, whyNothing } from '../hub/suggest.js';
import type { Model } from '../llama/models.js';
import { forgetModelsDir, rememberModelsDir } from '../modelFolders.js';
import { moveModel } from '../moveModel.js';
import { deleteFiles, listAllModels, recycleFiles, storedModels, type StoredModel } from '../modelList.js';
import { openFolder } from '../openWith.js';
import { PACKS } from '../setup/packs.js';
import { installPacks, readMachine, recommendModels, setupInfo } from '../setup/setup.js';
import { errorText } from '../../shared/errors.js';
import type { ModelStatistics } from '../../shared/reliability.js';
import { sourceOf } from '../modelSources.js';
import { statistics } from '../statistics.js';
import { measuredSpeed } from '../llama/speeds.js';

interface Options {
  engines: Engines;
  listModels: () => Promise<Model[]>;
  /** Makes the next `listModels` look at the folders again. */
  forgetModels: () => void;
  startModel: (id: string) => Promise<void>;
}

const modelChoiceSchema = z.object({ repo: z.string(), file: z.string() });
const setupSchema = z.object({
  packs: z.array(z.enum(Object.keys(PACKS) as [PackId, ...PackId[]])),
  model: modelChoiceSchema.optional(),
});

/** The files of engines and models: list, move, delete, download, and set up a new computer. */
export function addModelRoutes(app: Express, { engines, listModels, forgetModels, startModel }: Options): void {
  const isLoaded = (model: StoredModel) => isInUse(model, { engine: engines.active, model: engines.status() });
  const findUnused = async (id: string): Promise<StoredModel> => {
    const model = storedModels(await listModels()).find((m) => m.id === id);
    if (!model) throw new HttpError(404, 'That model is no longer on this computer');
    if (isLoaded(model)) throw new HttpError(409, 'Stop the model first');
    return model;
  };
  const requireNoDownload = () => {
    if (modelDownloads.isBusy) throw new HttpError(409, 'Another model is still being downloaded or moved');
  };

  /** For Settings only, because it reads the size of many files. */
  app.get('/api/drives', async (_req, res) => void res.json(await driveKinds()));
  app.get('/api/models', async (_req, res) => void res.json(await listAllModels(await listModels())));
  /** How each model on this computer did. The results of deleted ones are kept, and are back when the model is downloaded again. */
  app.get('/api/models/statistics', async (_req, res) => {
    const installed = await listModels();
    const known = statistics.all().filter(({ id }) => installed.some((model) => model.id === id));
    const none = { right: 0, of: 0 };
    const untried = installed.filter(({ id }) => !known.some((model) => model.id === id)).map(({ id, sizeGb }) => ({ id, sizeGb, tests: none, coding: none, other: none }));
    res.json([...known, ...untried].map((model): ModelStatistics => {
      const speed = measuredSpeed(model.id);
      return { ...model, ...(speed === undefined ? {} : { tokensPerSecond: speed }) };
    }));
  });
  /** Quantized models on Hugging Face that run on this computer. Without words, the ones that the app recommends. */
  app.get('/api/models/search', async (req, res) => {
    const { q, kind } = z.object({ kind: z.enum(['any', 'chat', 'image', 'video']).default('chat'), q: z.string().max(200).default('') }).parse(req.query);
    const machine = await readMachine();
    const isNamed = q.trim() !== '';
    // Without words, the app shows what it recommends for chatting. With words, every kind of model is looked for.
    const wanted = (['image', 'video'] as const).filter((k) => kind === k || (kind === 'any' && isNamed));
    const [models, ...media] = await Promise.all([
      kind === 'image' || kind === 'video' ? [] : isNamed ? findModels(q, machine, undefined, kind === 'any' ? 'named' : 'similar') : recommendModels(machine),
      ...wanted.map((k) => findMedia(k, q, machine, undefined, kind === 'any')),
    ]);
    const made = media.flat();
    const others = isNamed ? await searchAny(q, [...models, ...made].map((m) => m.repo)).catch(() => []) : [];
    const isEmpty = models.length + made.length === 0;
    const reason = !isEmpty ? undefined : kind === 'chat' ? await whyNothing(q, machine) : (kind === 'any' ? undefined : whyNoMedia(machine)) ?? 'Nothing with that name runs in this app and fits on this computer, or it is here already.';
    res.json({ models, media: made, others, largestGb: Math.floor(largestGb(machine)), ...(reason ? { reason } : {}) });
  });
  app.post('/api/models/download', async (req, res) => {
    const { repo, file } = modelChoiceSchema.parse(req.body);
    requireNoDownload();
    await downloadModel(repo, file, await readMachine()).catch((error: unknown) => {
      throw new HttpError(409, errorText(error));
    });
    res.status(202).end();
  });
  app.post('/api/models/download-media', async (req, res) => {
    const { repo } = z.object({ repo: z.string().max(200) }).parse(req.body);
    requireNoDownload();
    await downloadMediaModel(checkRepo(repo), await readMachine()).catch((error: unknown) => {
      throw new HttpError(409, errorText(error));
    });
    res.status(202).end();
  });
  app.post('/api/models/cancel-download', (_req, res) => {
    modelDownloads.cancel();
    res.status(204).end();
  });
  app.post('/api/models/open-folder', (_req, res) => {
    mkdirSync(MODELS_DIR, { recursive: true });
    openFolder(MODELS_DIR);
    res.status(204).end();
  });
  /** From now on, every model in this folder is read, also those that the user puts there later. */
  app.post('/api/models/folders', async (req, res) => {
    const folder = z.object({ folder: z.string().trim().min(3).max(400) }).parse(req.body).folder;
    const isFolder = path.isAbsolute(folder) && (await stat(folder).then((s) => s.isDirectory(), () => false));
    if (!isFolder) throw new HttpError(400, 'That folder does not exist');
    rememberModelsDir(folder);
    forgetModels();
    res.status(204).end();
  });
  /** Only stops reading it. The files stay. */
  app.delete('/api/models/folders', (req, res) => {
    forgetModelsDir(z.object({ folder: z.string() }).parse(req.body).folder);
    forgetModels();
    res.status(204).end();
  });
  /** The window asks the user before it calls this. */
  app.delete('/api/models/:id', async (req, res) => {
    const isForGood = z.object({ forever: z.string().optional() }).parse(req.query).forever === 'yes';
    const { files } = await findUnused(req.params.id);
    // For good only if the user said so, after hearing that the recycle bin cannot take it.
    const result = isForGood ? await deleteFiles(files).then(() => ({ isDone: true as const })) : await recycleFiles(files);
    forgetModels();
    res.json(result);
  });
  /** Runs in the background. The status reports the progress, and the original goes last. */
  app.post('/api/models/:id/move', async (req, res) => {
    const { place } = z.object({ place: z.string().min(2).max(400) }).parse(req.body);
    const model = await findUnused(req.params.id);
    requireNoDownload();
    const folder = await moveModel(model, place, { onChange: forgetModels, isLoaded: () => isLoaded(model) }).catch((error: unknown) => {
      throw new HttpError(400, errorText(error));
    });
    res.status(202).json({ folder });
  });

  app.get('/api/setup', async (_req, res) => void res.json(await setupInfo((await listModels()).length > 0)));
  app.get('/api/setup/models', async (_req, res) => {
    // Models from before the app kept this list.
    const known = new Set(statistics.downloads().map(({ repo }) => repo));
    for (const { id, path: file, sizeGb } of await listModels()) {
      const source = sourceOf(id);
      if (source && !known.has(source.repo)) statistics.addDownload({ repo: source.repo, file: path.basename(file), bytes: Math.round(sizeGb * 1024 ** 3) });
    }
    res.json(await recommendModels(await readMachine()));
  });
  /** The window shows the sizes and licences before it calls this. The new model starts by itself afterwards. */
  app.post('/api/setup', (req, res) => {
    const { packs, model } = setupSchema.parse(req.body);
    requireNoDownload();
    void installPacks(packs, model).then(async () => {
      forgetModels();
      if (!model || modelDownloads.status?.state !== 'done') return;
      const id = modelIdOf(model.file);
      await startModel(id).catch((error: unknown) => console.error(`Could not start ${id}: ${errorText(error)}`));
    });
    res.status(202).end();
  });
}

