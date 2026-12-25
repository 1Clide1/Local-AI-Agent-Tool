import { mkdirSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { wavSeconds } from '../shared/wav.js';
import { CONTEXT, contextFor } from '../shared/types.js';
import { applyEvent } from '../shared/transcript.js';
import type { Attachment, Chat, ChatMessage, RecycleBin, RunEvent, Settings, Status } from '../shared/types.js';
import { answer, promptText, timedPass } from './agent/agent.js';
import { Run } from './agent/run.js';
import type { ChatStore } from './chats/chatStore.js';
import { removeUploads, saveUpload, uploadedBytes } from './chats/uploads.js';
import { MODELS_DIR, ROOT, VOICE_LOG, WORKSPACE_DIR, loadSettings, saveSettings } from './config.js';
import { listFolder, pickFolder, previewFile } from './files.js';
import { modelDownloads } from './hub/modelDownloads.js';
import type { Library } from './library/library.js';
import { readCpu, readGpu, readRam } from './llama/hardware.js';
import { deleteModel, installedModels, markUsed, type Model } from './llama/models.js';
import type { LlamaServer } from './llama/llamaServer.js';
import { openFolder } from './openWith.js';
import { speechAvailable, transcribe } from './speech/whisper.js';
import { logVoice } from './speech/voiceLog.js';

export interface Services {
  chats: ChatStore;
  library: Library;
  llama: LlamaServer;
  /** Replaced in tests. */
  answer?: typeof answer;
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const MODEL_SCAN_MS = 5_000;
const LOCAL_HOST = /^(127\.0\.0\.1|localhost)(:\d+)?$/;

/** The API can run commands, so web pages must not reach it. This stops DNS rebinding. */
function requireLocalHost(req: Request, res: Response, next: NextFunction): void {
  if (LOCAL_HOST.test(req.headers.host ?? '')) next();
  else res.status(403).json({ error: 'Forbidden' });
}

/** Browsers do not let other websites send a custom header. */
function requireAppHeader(req: Request, res: Response, next: NextFunction): void {
  if (req.headers['x-harness'] === '1') next();
  else res.status(403).json({ error: 'Forbidden' });
}

const attachmentSchema = z.object({ name: z.string(), path: z.string(), size: z.number() });
const messageSchema = z.object({ text: z.string().trim().min(1), attachments: z.array(attachmentSchema).default([]) });
const settingsSchema = z.object({
  contexts: z.record(z.string(), z.number().min(CONTEXT.min).max(CONTEXT.max).multipleOf(CONTEXT.step)),
  lastModel: z.string().optional(),
  thinking: z.boolean(),
  voice: z.boolean(),
  allowMinutes: z.number().int().min(0).max(24 * 60),
  features: z.object({
    web: z.enum(['ask', 'on', 'off']),
    files: z.enum(['ask', 'off']),
    commands: z.enum(['ask', 'off']),
  }),
});

export function createApp({ chats, library, llama, answer: respond = answer }: Services) {
  const app = express();
  /** The GPU serves one answer at a time. */
  let active: { chatId: string; run: Run } | undefined;
  let switching = false;
  const requireIdle = () => {
    if (active) throw new HttpError(409, 'Wait for the current answer to finish first');
    if (switching) throw new HttpError(409, 'Another model change is still in progress');
  };
  const loadModel = async (model: Model, settings: Settings) => {
    requireIdle();
    switching = true;
    try {
      await llama.stop();
      llama.start(model, contextFor(model, settings));
    } finally {
      switching = false;
    }
  };

  const findChat = async (id: unknown): Promise<Chat> => {
    const chat = await chats.get(String(id));
    if (!chat) throw new HttpError(404, 'Chat not found');
    return chat;
  };
  /** The status is polled every 2 seconds; the folders only need a look now and then. */
  let modelScan: { at: number; models: Promise<Model[]> } | undefined;
  const listModels = (): Promise<Model[]> => {
    if (!modelScan || Date.now() - modelScan.at > MODEL_SCAN_MS) {
      modelScan = { at: Date.now(), models: installedModels() };
    }
    return modelScan.models;
  };
  const checkFolder = async (folder: string): Promise<string> => {
    const isFolder = path.isAbsolute(folder) && (await stat(folder).then((s) => s.isDirectory(), () => false));
    if (!isFolder) throw new HttpError(400, 'That folder does not exist');
    return path.normalize(folder);
  };

  app.disable('x-powered-by');
  app.use(requireLocalHost);
  // Mounted by Express, so it matches paths the same way the routes do.
  app.use('/api', requireAppHeader);
  app.use((_req, res, next) => {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
    );
    next();
  });
  app.use(express.static(path.join(ROOT, 'public')));
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/status', async (_req, res) => {
    const [gpu, models] = await Promise.all([readGpu(), listModels()]);
    const status: Status = {
      models: models.map(({ id, sizeGb, fitsGpu, maxContext, defaultContext, isShared }) => ({
        id,
        sizeGb,
        fitsGpu,
        maxContext,
        defaultContext,
        isShared,
      })),
      modelsFolder: MODELS_DIR,
      download: modelDownloads.status,
      model: {
        state: llama.state,
        id: llama.model?.id,
        contextTokens: llama.contextTokens,
        ...(llama.detail ? { detail: llama.detail } : {}),
      },
      settings: loadSettings(),
      defaultFolder: WORKSPACE_DIR,
      speech: speechAvailable(),
      ram: readRam(),
      cpu: readCpu(),
      gpu,
    };
    res.json(status);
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
    const model = (await listModels()).find((m) => m.id === req.params.id);
    if (!model) throw new HttpError(404, 'That model is no longer on this computer');
    if (llama.model?.id === model.id && llama.state !== 'stopped') throw new HttpError(409, 'Stop the model before deleting it');
    await deleteModel(model);
    modelScan = undefined;
    res.status(204).end();
  });

  /** Loads a model, replacing the current one. The outcome is reported through /api/status. */
  app.post('/api/model/start', async (req, res) => {
    const { id } = z.object({ id: z.string() }).parse(req.body);
    const model = (await listModels()).find((m) => m.id === id);
    if (!model) throw new HttpError(404, 'That model is no longer on this computer');
    const settings = loadSettings();
    await loadModel(model, settings);
    saveSettings({ ...settings, lastModel: id, recentModels: markUsed(settings.recentModels, id) });
    res.status(202).end();
  });
  app.post('/api/model/stop', async (_req, res) => {
    active?.run.abort.abort();
    await llama.stop();
    res.status(204).end();
  });

  app.put('/api/settings', async (req, res) => {
    const next: Settings = { ...loadSettings(), ...settingsSchema.partial().parse(req.body) };
    const { model } = llama;
    const running = llama.state === 'ready' || llama.state === 'starting';
    const restart = model && running && contextFor(model, next) !== llama.contextTokens;
    if (restart) requireIdle();
    saveSettings(next);
    if (next.allowMinutes === 0) timedPass.end();
    if (restart) await loadModel(model, next);
    res.json(next);
  });

  app.get('/api/chats', async (_req, res) => void res.json(await chats.list()));
  app.post('/api/chats', async (req, res) => {
    const { folder } = z.object({ folder: z.string().default(WORKSPACE_DIR) }).parse(req.body);
    res.status(201).json(await chats.create(await checkFolder(folder)));
  });
  app.get('/api/chats/:id', async (req, res) => void res.json(await findChat(req.params.id)));
  app.patch('/api/chats/:id', async (req, res) => {
    const { folder } = z.object({ folder: z.string() }).parse(req.body);
    const chat = await findChat(req.params.id);
    if (active?.chatId === chat.id) throw new HttpError(409, 'Wait for the current answer to finish first');
    const next = await checkFolder(folder);
    // Agent sessions belong to one folder, so changing it starts a new session.
    if (next !== chat.folder) {
      Object.assign(chat, { folder: next, sessionId: undefined, contextUsed: undefined });
      if (chat.messages.length > 0) {
        const text = `Folder changed to ${next}. The model starts fresh here and cannot see the messages above.`;
        chat.messages.push({ role: 'assistant', parts: [{ type: 'notice', text }] });
        chat.visibleFrom = chat.messages.length;
      }
    }
    await chats.save(chat);
    res.json(chat);
  });
  app.delete('/api/chats/:id', async (req, res) => {
    if (active?.chatId === req.params.id) throw new HttpError(409, 'Stop the current answer first');
    await chats.recycle(await findChat(req.params.id));
    res.status(204).end();
  });

  app.get('/api/recycle-bin', async (_req, res) => {
    const recycled = await chats.recycled();
    const uploads = await Promise.all(recycled.map((c) => uploadedBytes(c.id)));
    const bin: RecycleBin = { chats: recycled, bytes: uploads.reduce((a, b) => a + b, await chats.recycledBytes()) };
    res.json(bin);
  });
  const removeForGood = async (id: string) => {
    await chats.removeRecycled(id);
    await removeUploads(id);
  };
  app.delete('/api/recycle-bin', async (_req, res) => {
    await Promise.all((await chats.recycled()).map((c) => removeForGood(c.id)));
    res.status(204).end();
  });
  app.post('/api/recycle-bin/:id/restore', async (req, res) => {
    if (!(await chats.restore(req.params.id))) throw new HttpError(404, 'That chat is no longer in the recycle bin');
    res.status(204).end();
  });
  app.delete('/api/recycle-bin/:id', async (req, res) => {
    const { id } = req.params;
    if (!(await chats.recycled()).some((c) => c.id === id)) throw new HttpError(404, 'That chat is no longer in the recycle bin');
    await removeForGood(id);
    res.status(204).end();
  });

  app.post('/api/chats/:id/files', express.raw({ type: () => true, limit: '50mb' }), async (req, res) => {
    const chat = await findChat(req.params.id);
    if (!Buffer.isBuffer(req.body)) throw new HttpError(400, 'The file is empty');
    try {
      res.status(201).json(await saveUpload(chat.id, String(req.query.name ?? 'file'), req.body, !!llama.model?.vision));
    } catch (error) {
      throw new HttpError(422, error instanceof Error ? error.message : 'Could not read the file');
    }
  });

  /** Takes a WAV recording and returns what was said. */
  app.post('/api/transcribe', express.raw({ type: 'audio/wav', limit: '20mb' }), async (req, res) => {
    if (!loadSettings().voice) throw new HttpError(403, 'Voice input is turned off in Settings');
    if (!Buffer.isBuffer(req.body)) throw new HttpError(400, 'The recording is empty');
    const started = Date.now();
    const log = (result: { text: string; error?: string }) =>
      logVoice(VOICE_LOG, {
        time: new Date(started).toISOString(),
        ...result,
        recordingSeconds: Number(wavSeconds((req.body as Buffer).length).toFixed(1)),
        processingSeconds: Number(((Date.now() - started) / 1000).toFixed(1)),
      }).catch((error: Error) => console.error(`Could not write the voice log: ${error.message}`));
    try {
      const text = await transcribe(req.body);
      await log({ text });
      res.json({ text });
    } catch (error) {
      await log({ text: '', error: error instanceof Error ? error.message : String(error) });
      throw error;
    }
  });

  /** Streams the answer as one JSON event per line. */
  app.post('/api/chats/:id/messages', async (req, res) => {
    const { text, attachments } = messageSchema.parse(req.body) as { text: string; attachments: Attachment[] };
    const chat = await findChat(req.params.id);
    if (llama.state !== 'ready') throw new HttpError(409, 'The model is not running');
    if (active) throw new HttpError(409, 'The model is still answering another message');

    const reply: ChatMessage = { role: 'assistant', parts: [] };
    let finished = false;
    const run = new Run((event: RunEvent) => {
      if (finished) return; // a stopped agent may still be winding down
      applyEvent(reply, event);
      if (event.type === 'usage') chat.contextUsed = event.contextUsed;
      if (!res.destroyed) res.write(`${JSON.stringify(event)}\n`);
    });
    active = { chatId: chat.id, run };
    res.on('close', () => run.abort.abort());
    res.setHeader('Content-Type', 'application/x-ndjson');
    res.flushHeaders();

    try {
      if (chat.messages.length === 0) chat.title = text.replace(/\s+/g, ' ').slice(0, 60);
      chat.messages.push({ role: 'user', parts: [{ type: 'text', text }], ...(attachments.length ? { attachments } : {}) });
      chat.updatedAt = Date.now();
      await chats.save(chat);
      const dependencies = { llama, library, chats, settings: loadSettings() };
      await run.untilStopped(() => respond(chat, promptText(text, attachments), run, dependencies));
    } catch (error) {
      if (run.abort.signal.aborted) run.emit({ type: 'notice', text: 'Stopped.' });
      else run.emit({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    } finally {
      chat.messages.push(reply);
      chat.updatedAt = Date.now();
      try {
        await chats.save(chat);
      } finally {
        active = undefined;
        run.emit({ type: 'done' });
        finished = true;
        res.end();
      }
    }
  });
  app.post('/api/chats/:id/stop', (req, res) => {
    if (active?.chatId === req.params.id) active.run.abort.abort();
    res.status(204).end();
  });
  app.post('/api/prompts/:id', (req, res) => {
    const { values } = z.object({ values: z.array(z.string()).max(50) }).parse(req.body);
    if (!active?.run.answer(req.params.id, values)) throw new HttpError(404, 'That question is no longer open');
    res.status(204).end();
  });

  app.post('/api/pick-folder', async (_req, res) => void res.json({ folder: (await pickFolder()) ?? null }));
  app.get('/api/chats/:id/tree', async (req, res) => {
    res.json(await listFolder((await findChat(req.params.id)).folder, String(req.query.path ?? '.')));
  });
  app.get('/api/chats/:id/preview', async (req, res) => {
    res.json({ text: await previewFile((await findChat(req.params.id)).folder, String(req.query.path ?? '')) });
  });
  app.get('/api/library', async (req, res) => {
    res.json(await library.search(String(req.query.q ?? ''), 50));
  });

  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(error);
    if (error instanceof z.ZodError) return void res.status(400).json({ error: 'Invalid request' });
    const status = (error as { status?: number }).status ?? 500;
    res.status(status).json({ error: error instanceof Error ? error.message : 'Something went wrong' });
  });
  return app;
}
