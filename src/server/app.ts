import { stat } from 'node:fs/promises';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { applyEvent } from '../shared/transcript.js';
import type { Attachment, Chat, ChatMessage, RunEvent, Settings, Status } from '../shared/types.js';
import { answer, promptText } from './agent/agent.js';
import { Run } from './agent/run.js';
import type { ChatStore } from './chats/chatStore.js';
import { saveUpload } from './chats/uploads.js';
import { CONTEXT_CHOICES, ROOT, WORKSPACE_DIR, loadSettings, modelPath, saveSettings } from './config.js';
import { listFolder, pickFolder, previewFile } from './files.js';
import type { Library } from './library/library.js';
import { readGpu, readRam } from './llama/hardware.js';
import type { LlamaServer } from './llama/llamaServer.js';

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

const LOCAL_HOST = /^(127\.0\.0\.1|localhost)(:\d+)?$/;

/**
 * The API can run commands, so web pages must not reach it. The Host check stops
 * DNS rebinding, and browsers cannot send the custom header cross-origin.
 */
function localOnly(req: Request, res: Response, next: NextFunction): void {
  if (!LOCAL_HOST.test(req.headers.host ?? '')) {
    res.status(403).json({ error: 'Forbidden' });
  } else if (req.path.startsWith('/api/') && req.headers['x-harness'] !== '1') {
    res.status(403).json({ error: 'Forbidden' });
  } else next();
}

const attachmentSchema = z.object({ name: z.string(), path: z.string(), size: z.number() });
const messageSchema = z.object({ text: z.string().trim().min(1), attachments: z.array(attachmentSchema).default([]) });
const settingsSchema = z.object({
  contextTokens: z.number().refine((n) => CONTEXT_CHOICES.includes(n)),
  thinking: z.boolean(),
});

export function createApp({ chats, library, llama, answer: respond = answer }: Services) {
  const app = express();
  /** The GPU serves one answer at a time. */
  let active: { chatId: string; run: Run } | undefined;

  const findChat = async (id: unknown): Promise<Chat> => {
    const chat = await chats.get(String(id));
    if (!chat) throw new HttpError(404, 'Chat not found');
    return chat;
  };
  const checkFolder = async (folder: string): Promise<string> => {
    const isFolder = path.isAbsolute(folder) && (await stat(folder).then((s) => s.isDirectory(), () => false));
    if (!isFolder) throw new HttpError(400, 'That folder does not exist');
    return path.normalize(folder);
  };

  app.disable('x-powered-by');
  app.use(localOnly);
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
    const status: Status = {
      model: {
        state: llama.state,
        name: path.basename(modelPath() ?? 'No model file').replace(/-00001-of-\d+\.gguf$/, ''),
        ...(llama.detail ? { detail: llama.detail } : {}),
      },
      settings: loadSettings(),
      ram: readRam(),
      gpu: await readGpu(),
    };
    res.json(status);
  });

  app.post('/api/model/start', (_req, res) => {
    llama.start().catch(() => undefined); // reported through /api/status
    res.status(202).end();
  });
  app.post('/api/model/stop', async (_req, res) => {
    active?.run.abort.abort();
    await llama.stop();
    res.status(204).end();
  });

  app.put('/api/settings', async (req, res) => {
    const next: Settings = settingsSchema.parse(req.body);
    const restart = next.contextTokens !== loadSettings().contextTokens && llama.state !== 'stopped';
    if (restart && active) throw new HttpError(409, 'Wait for the current answer to finish first');
    saveSettings(next);
    if (restart) {
      await llama.stop();
      llama.start().catch(() => undefined);
    }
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
    if (next !== chat.folder) Object.assign(chat, { folder: next, sessionId: undefined, contextUsed: undefined });
    await chats.save(chat);
    res.json(chat);
  });
  app.delete('/api/chats/:id', async (req, res) => {
    if (active?.chatId === req.params.id) throw new HttpError(409, 'Stop the current answer first');
    await chats.remove(req.params.id);
    res.status(204).end();
  });

  app.post('/api/chats/:id/files', express.raw({ type: () => true, limit: '50mb' }), async (req, res) => {
    const chat = await findChat(req.params.id);
    if (!Buffer.isBuffer(req.body)) throw new HttpError(400, 'The file is empty');
    try {
      res.status(201).json(await saveUpload(chat.id, String(req.query.name ?? 'file'), req.body));
    } catch (error) {
      throw new HttpError(422, error instanceof Error ? error.message : 'Could not read the file');
    }
  });

  /** Streams the answer as one JSON event per line. */
  app.post('/api/chats/:id/messages', async (req, res) => {
    const { text, attachments } = messageSchema.parse(req.body) as { text: string; attachments: Attachment[] };
    const chat = await findChat(req.params.id);
    if (llama.state !== 'ready') throw new HttpError(409, 'The model is not running');
    if (active) throw new HttpError(409, 'The model is still answering another message');

    const reply: ChatMessage = { role: 'assistant', parts: [] };
    const run = new Run((event: RunEvent) => {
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
      chat.sessionId = await respond(chat, promptText(text, attachments), run, {
        llama,
        library,
        settings: loadSettings(),
      });
    } catch (error) {
      if (run.abort.signal.aborted) run.emit({ type: 'notice', text: 'Stopped.' });
      else run.emit({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    } finally {
      active = undefined;
      chat.messages.push(reply);
      chat.updatedAt = Date.now();
      await chats.save(chat);
      run.emit({ type: 'done' });
      res.end();
    }
  });
  app.post('/api/chats/:id/stop', (req, res) => {
    if (active?.chatId === req.params.id) active.run.abort.abort();
    res.status(204).end();
  });
  app.post('/api/prompts/:id', (req, res) => {
    const { value } = z.object({ value: z.string() }).parse(req.body);
    if (!active?.run.answer(req.params.id, value)) throw new HttpError(404, 'That question is no longer open');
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
