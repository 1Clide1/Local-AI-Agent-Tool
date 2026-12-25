import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Express } from 'express';
import { z } from 'zod';
import { isInUse, type PackId } from '../../shared/types.js';
import { MODELS_DIR, loadSettings, saveSettings } from '../config.js';
import type { Engines } from '../engines.js';
import { HttpError } from '../httpError.js';
import { downloadModel } from '../hub/downloadModel.js';
import { modelDownloads, modelIdOf } from '../hub/modelDownloads.js';
import { findModels, whyNothing } from '../hub/suggest.js';
import type { Model } from '../llama/models.js';
import { MOVED_FOLDER } from '../modelFolders.js';
import { deleteFiles, listAllModels, planMove, storedModels, type StoredModel } from '../modelList.js';
import { openFolder } from '../openWith.js';
import { PACKS } from '../setup/packs.js';
import { installPacks, readMachine, recommendModels, setupInfo } from '../setup/setup.js';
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
    const { q } = z.object({ q: z.string().max(200).default('') }).parse(req.query);
    const machine = await readMachine();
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
  /** The window asks the user before it calls this. */
  app.delete('/api/models/:id', async (req, res) => {
    await deleteFiles((await findUnused(req.params.id)).files);
    forgetModels();
    res.status(204).end();
  });
  /** Runs in the background. The status reports the progress, and the original goes last. */
  app.post('/api/models/:id/move', async (req, res) => {
    const { root } = z.object({ root: z.string() }).parse(req.body);
    const model = await findUnused(req.params.id);
    requireNoDownload();
    const moves = await planMove(model, root).catch((error: unknown) => {
      throw new HttpError(400, errorText(error));
    });
    void modelDownloads.move(model.name, moves, async () => {
      if (moves[0]) rememberDrive(moves[0].to);
      forgetModels();
      if (isLoaded(model)) throw new Error('The model was started during the move. It is on both drives now.');
      await deleteFiles(model.files);
      forgetModels();
    });
    res.status(202).end();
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

/** Adds the drive of a moved file to the places where the app looks for models. */
function rememberDrive(file: string): void {
  const settings = loadSettings();
  const drive = path.parse(file).root;
  const isOutside = file.includes(`${path.sep}${MOVED_FOLDER}${path.sep}`);
  if (isOutside && !settings.modelDrives.includes(drive)) saveSettings({ ...settings, modelDrives: [...settings.modelDrives, drive] });
}
