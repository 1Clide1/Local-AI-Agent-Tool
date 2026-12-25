import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Express } from 'express';
import { z } from 'zod';
import { isInUse, type PackId } from '../../shared/types.js';
import { MODELS_DIR, loadSettings, saveSettings } from '../config.js';
import type { Engines } from '../engines.js';
import { HttpError } from '../httpError.js';
import { modelDownloads } from '../hub/modelDownloads.js';
import type { Model } from '../llama/models.js';
import { MOVED_FOLDER } from '../modelFolders.js';
import { deleteFiles, listAllModels, planMove, storedModels, type StoredModel } from '../modelList.js';
import { openFolder } from '../openWith.js';
import { PACKS } from '../setup/packs.js';
import { installPacks, readComputer, recommendModels, setupInfo } from '../setup/setup.js';

interface Options {
  engines: Engines;
  listModels: () => Promise<Model[]>;
  /** Makes the next `listModels` look at the folders again. */
  forgetModels: () => void;
  startModel: (id: string) => Promise<void>;
}

const setupSchema = z.object({
  packs: z.array(z.enum(Object.keys(PACKS) as [PackId, ...PackId[]])),
  model: z.object({ repo: z.string(), file: z.string() }).optional(),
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
    const moves = await planMove(model, root).catch((error: Error) => {
      throw new HttpError(400, error.message);
    });
    void modelDownloads.move(model.name, moves, async () => {
      rememberDrive(moves[0]!.to);
      forgetModels();
      if (isLoaded(model)) throw new Error('The model was started during the move. It is on both drives now.');
      await deleteFiles(model.files);
      forgetModels();
    });
    res.status(202).end();
  });

  app.get('/api/setup', async (_req, res) => void res.json(await setupInfo((await listModels()).length > 0)));
  app.get('/api/setup/models', async (_req, res) => void res.json(await recommendModels(await readComputer())));
  /** The window shows the sizes and licences before it calls this. The new model starts by itself afterwards. */
  app.post('/api/setup', (req, res) => {
    const { packs, model } = setupSchema.parse(req.body);
    requireNoDownload();
    void installPacks(packs, model).then(async () => {
      forgetModels();
      if (!model || modelDownloads.status?.state !== 'done') return;
      const id = path.posix.basename(model.file).replace(/(-\d{5}-of-\d{5})?\.gguf$/i, '');
      await startModel(id).catch((error: Error) => console.error(`Could not start ${id}: ${error.message}`));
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
