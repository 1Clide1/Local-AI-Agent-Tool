import { mkdirSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import type { Express } from 'express';
import { z } from 'zod';
import { isInUse, type PackId } from '../../shared/types.js';
import { MODELS_DIR } from '../config.js';
import type { Engines } from '../engines.js';
import { HttpError } from '../httpError.js';
import { downloadModel } from '../hub/downloadModel.js';
import { modelDownloads, modelIdOf } from '../hub/modelDownloads.js';
import { findModels, whyNothing } from '../hub/suggest.js';
import type { Model } from '../llama/models.js';
import { forgetModelsDir, rememberModelsDir } from '../modelFolders.js';
import { moveModel } from '../moveModel.js';
import { deleteFiles, listAllModels, recycleFiles, storedModels, type StoredModel } from '../modelList.js';
import { openFolder } from '../openWith.js';
import { PACKS } from '../setup/packs.js';
import { installPacks, modelsWithSpeed, readMachine, recommendModels, setupInfo } from '../setup/setup.js';
import { errorText } from '../../shared/errors.js';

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
  app.get('/api/models', async (_req, res) => void res.json(await listAllModels(await listModels())));
  /** Quantized models on Hugging Face that run on this computer. Without words, the ones that the app recommends. */
  app.get('/api/models/search', async (req, res) => {
    const { q, atLeast } = z.object({ q: z.string().max(200).default(''), atLeast: z.coerce.number().min(0).max(1000).default(0) }).parse(req.query);
    const machine = await readMachine();
    if (atLeast > 0) {
      res.json({ models: await modelsWithSpeed(machine, atLeast) });
      return;
    }
    const models = q.trim() ? await findModels(q, machine) : await recommendModels(machine);
    res.json({ models, ...(models.length === 0 ? { reason: await whyNothing(q, machine) } : {}) });
  });
  app.post('/api/models/download', async (req, res) => {
    const { repo, file } = modelChoiceSchema.parse(req.body);
    requireNoDownload();
    await downloadModel(repo, file).catch((error: unknown) => {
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
  app.get('/api/setup/models', async (_req, res) => void res.json(await recommendModels(await readMachine())));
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

