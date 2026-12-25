import { existsSync, mkdirSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { VIDEO_SECONDS } from '../shared/media.js';
import { wavSeconds } from '../shared/wav.js';
import { CONTEXT, contextFor } from '../shared/types.js';
import { newsSince } from '../shared/news.js';
import { applyEvent } from '../shared/transcript.js';
import type { Chat, ChatMessage, MessagePart, RunEvent, Settings, Status } from '../shared/types.js';
import { answer, promptText, timedPass } from './agent/agent.js';
import { Run } from './agent/run.js';
import type { ChatStore } from './chats/chatStore.js';
import { saveUpload } from './chats/uploads.js';
import { ActionLog } from './actionLog.js';
import { Missions } from './agents/missions.js';
import { mediaTool, modelFor } from './agents/mediaTool.js';
import { isLowSpec } from '../shared/lowSpec.js';
import { addAgentRoutes } from './routes/agentRoutes.js';
import { Bell } from './notify/bell.js';
import { Push } from './notify/push.js';
import { addNotifyRoutes } from './routes/notifyRoutes.js';
import { ACTION_LOG, PUSH_FILE, CREATIONS_DIR, MODELS_DIR, PREVIEWS_DIR, ROOT, VERSION, VOICE_LOG, WORKSPACE_DIR, llamaServerPath, loadSettings, saveSettings } from './config.js';
import { listFolder, pickFolder, previewFile } from './files.js';
import { modelDownloads } from './hub/modelDownloads.js';
import type { Library } from './library/library.js';
import { readCpu, readGpu, readRam } from './llama/hardware.js';
import { createMedia, madeMeanwhile, type MediaOrder } from './media/createMedia.js';
import { installedModels, markUsed, type Model } from './llama/models.js';
import type { Engines } from './engines.js';
import type { LlamaServer } from './llama/llamaServer.js';
import { addSilentCopy, saveCreation, silentName } from './media/creations.js';
import { isInstalled } from './media/mediaModels.js';
import type { Wifi } from './access/wifi.js';
import { describeModel } from './llama/describe.js';
import { hasBrowser, hasScreen } from './platform.js';
import { openFolder } from './openWith.js';
import { decideKind } from './media/route.js';
import { Interpreter, readerModel } from './media/interpret.js';
import { servePages } from './pages.js';
import { HttpError } from './httpError.js';
import { isLocal, requireKnownAddress, requireLogin, requireOwnPage } from './access/door.js';
import type { Login } from './access/login.js';
import { addAccessRoutes, addLoginRoutes } from './routes/accessRoutes.js';
import { addModelRoutes } from './routes/modelRoutes.js';
import { addRecycleBinRoutes } from './routes/recycleBinRoutes.js';
import { addSkillRoutes } from './routes/skillRoutes.js';
import { addWindowRoutes } from './routes/windowRoutes.js';
import type { Memory } from './memory/memory.js';
import { MAX_SPOKEN_CHARS, Speaker } from './speech/speaker.js';
import { speechAvailable, transcribe } from './speech/whisper.js';
import { logVoice } from './speech/voiceLog.js';
import { errorText } from '../shared/errors.js';
import { textOf } from '../shared/textOf.js';

export interface Services {
  chats: ChatStore;
  library: Library;
  engines: Engines;
  llama: LlamaServer;
  login: Login;
  memory: Memory;
  /** Runs the model of the sub-agents, if they have their own. */
  helperLlama?: LlamaServer;
  /** The link for phones on the same Wi-Fi. */
  wifi?: Wifi;
  /** Keys and devices for notifications. */
  pushFile?: string;
  /** File that says what the agents did. */
  actionLog?: string;
  /** Stops the whole app. */
  shutDown?: () => void;
  /** Replaced in tests. */
  answer?: typeof answer;
}

const MODEL_SCAN_MS = 5_000;

const attachmentSchema = z.object({ name: z.string(), path: z.string(), size: z.number() });
const messageSchema = z.object({ text: z.string().trim().min(1), attachments: z.array(attachmentSchema).default([]) });
const agentPermission = z.enum(['ask', 'allow', 'off']);
const settingsSchema = z.object({
  contexts: z.record(z.string(), z.number().min(CONTEXT.min).max(CONTEXT.max).multipleOf(CONTEXT.step)),
  lastModel: z.string().optional(),
  theme: z.enum(['dark', 'light']),
  terminalStyle: z.boolean(),
  desktopAsked: z.boolean(),
  seenVersion: z.string().max(20),
  holidayAnimations: z.boolean(),
  animationFps: z.union([z.literal(0), z.literal(30), z.literal(60)]),
  lowSpec: z.enum(['auto', 'on', 'off']),
  browserLinks: z.enum(['ask', 'on', 'off']),
  phoneAsked: z.boolean(),
  blurMature: z.enum(['ask', 'on', 'off']),
  pictures: z.object({ interpret: z.boolean(), askReference: z.boolean() }),
  media: z.object({
    image: z.object({ shape: z.enum(['square', 'wide', 'tall']) }),
    video: z.object({ shape: z.enum(['wide', 'tall']), seconds: z.number().refine((s) => VIDEO_SECONDS.includes(s)) }),
  }),
  thinking: z.boolean(),
  voice: z.boolean(),
  speaker: z.object({ isOn: z.boolean(), voice: z.enum(['female', 'male', 'sam']), isAsked: z.boolean() }),
  memory: z.boolean(),
  skills: z.object({ isOn: z.boolean(), off: z.array(z.string()) }),
  allowMinutes: z.number().int().min(0).max(24 * 60),
  agents: z.object({
    permissions: z.object({ read: agentPermission, files: agentPermission, commands: agentPermission, web: agentPermission, browser: agentPermission, media: agentPermission }),
    maxRounds: z.number().int().min(1).max(1000),
    helperModel: z.string().max(200).optional(),
    isSetUp: z.boolean(),
  }),
  features: z.object({
    web: z.enum(['ask', 'off']),
    files: z.enum(['ask', 'off']),
    commands: z.enum(['ask', 'off']),
  }),
});

/** The app's web server. Everything under /api only answers the app's own pages. */
export function createApp({ chats, library, llama, helperLlama, wifi, engines, login, memory, actionLog = ACTION_LOG, pushFile = PUSH_FILE, shutDown, answer: respond = answer }: Services) {
  const app = express();
  /** The GPU serves one answer at a time. */
  let active: { chat: Chat; run: Run } | undefined;
  let switching = false;
  const interpreter = helperLlama && new Interpreter(helperLlama, readerModel);
  const speaker = new Speaker();
  const push = new Push(pushFile);
  const bell = new Bell(() => push.wake());
  const log = new ActionLog(actionLog);
  const missions = new Missions({
    deps: () => ({ llama, ...(helperLlama?.state === 'ready' ? { helperLlama } : {}), library, chats, memory, settings: loadSettings() }),
    save: (chat) => chats.save(chat),
    log,
    onStart: (chat, run) => (active = { chat, run }),
    onEnd: () => (active = undefined),
    onCall: (reason, isStillOpen) => bell.ring(reason, isStillOpen),
    extraTools: (run, chat) => (isLowSpec(loadSettings()) ? [] : [
      ...(modelFor('image') ?? modelFor('video') ? [mediaTool({ engines, chatModel: () => llama.model, chat, run })] : []),
    ]),
  });
  const requireIdle = () => {
    if (active) throw new HttpError(409, 'Wait for the current answer to finish first');
    if (switching) throw new HttpError(409, 'Another model change is still in progress');
  };
  /** Changes what is on the graphics card, one change at a time. */
  const changeEngine = async (task: () => Promise<void>) => {
    requireIdle();
    switching = true;
    try {
      await task();
    } finally {
      switching = false;
    }
  };

  const startModel = async (id: string) => {
    const model = (await listModels()).find((m) => m.id === id);
    if (!model) throw new HttpError(404, 'That model is no longer on this computer');
    await changeEngine(() => engines.startChat(model));
    const settings = loadSettings();
    saveSettings({ ...settings, lastModel: id, recentModels: markUsed(settings.recentModels, id) });
  };

  const findChat = async (id: unknown): Promise<Chat> => {
    const chat = await chats.get(String(id));
    if (!chat) throw new HttpError(404, 'Chat not found');
    // The app was closed while the agents worked.
    if (chat.mission?.state === 'working' && missions.activeId !== chat.id) Object.assign(chat.mission, { state: 'paused', note: 'The app was closed. Continue to go on.' });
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
  app.use(requireKnownAddress(login, wifi));
  // Mounted by Express, so it matches paths the same way the routes do.
  app.use('/api', requireOwnPage);
  app.use((_req, res, next) => {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=(), payment=(), usb=()');
    next();
  });
  // The page itself holds nothing private, and it has to show the login.
  servePages(app, path.join(ROOT, 'public'));
  // Outside /api, because picture elements cannot send the app's header. Other websites may not show these files.
  app.use('/previews', requireLogin(login), (_req, res, next) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    next();
  }, express.static(PREVIEWS_DIR, { index: false }));
  app.use(express.json({ limit: '2mb' }));
  addLoginRoutes(app, login);
  app.use('/api', requireLogin(login));
  addAccessRoutes(app, login, wifi);
  addNotifyRoutes(app, push, bell);

  const turnOff = shutDown && (() => {
    active?.run.abort.abort();
    shutDown();
  });
  addWindowRoutes(app, { turnOff, isBusy: () => modelDownloads.isBusy || missions.activeId !== undefined });
  addModelRoutes(app, { engines, listModels, forgetModels: () => (modelScan = undefined), startModel });
  addSkillRoutes(app);
  addRecycleBinRoutes(app, chats, (chat) => {
    if (loadSettings().memory) memory.keepChat(chat);
  });
  app.get('/api/memory', (_req, res) => void res.json(memory.info()));
  app.delete('/api/memory/:id', (req, res) => {
    memory.forget(req.params.id);
    res.json(memory.info());
  });
  app.delete('/api/memory', (_req, res) => {
    memory.forgetEverything();
    res.json(memory.info());
  });
  const requireFreeModel = () => {
    if (engines.active !== 'chat' || engines.status().state !== 'ready') throw new HttpError(409, 'Start a chat model first');
    requireIdle();
  };
  addAgentRoutes(app, { chats, missions, log, findChat, checkFolder, requireFreeModel });

  app.get('/api/status', async (_req, res) => {
    const [gpu, models] = await Promise.all([readGpu(), listModels()]);
    const status: Status = {
      models: models.map((model) => describeModel(model, loadSettings())),
      version: VERSION,
      modelsFolder: MODELS_DIR,
      download: modelDownloads.status,
      engine: engines.active,
      chatInstalled: existsSync(llamaServerPath()),
      mediaInstalled: { image: isInstalled('image'), video: isInstalled('video') },
      model: engines.status(),
      settings: loadSettings(),
      defaultFolder: WORKSPACE_DIR,
      mission: missions.activeId,
      missionAsks: missions.asks,
      answering: active && active.chat.id !== missions.activeId ? active.chat.id : undefined,
      hasBrowser: hasBrowser(),
      speech: speechAvailable(),
      speaker: speaker.isInstalled,
      ram: readRam(),
      cpu: readCpu(),
      gpu,
    };
    res.json(status);
  });

  app.post('/api/creations/open-folder', (_req, res) => {
    mkdirSync(CREATIONS_DIR, { recursive: true });
    openFolder(CREATIONS_DIR);
    res.status(204).end();
  });

  /** Loads a model, replacing the current one. The outcome is reported through /api/status. */
  app.post('/api/model/start', async (req, res) => {
    await startModel(z.object({ id: z.string() }).parse(req.body).id);
    res.status(202).end();
  });
  app.post('/api/model/stop', async (_req, res) => {
    active?.run.abort.abort();
    await engines.stop();
    res.status(204).end();
  });

  /** Switches between chat, pictures and video. Each engine comes back the way the user left it. */
  app.post('/api/engine', async (req, res) => {
    const { id } = z.object({ id: z.enum(['chat', 'image', 'video']) }).parse(req.body);
    if (id !== 'chat' && !isInstalled(id)) throw new HttpError(404, 'That engine is not installed');
    await changeEngine(() => engines.switchTo(id));
    res.status(202).end();
  });

  app.put('/api/settings', async (req, res) => {
    const next: Settings = { ...loadSettings(), ...settingsSchema.partial().parse(req.body) };
    const { model } = llama;
    const running = engines.active === 'chat' && (llama.state === 'ready' || llama.state === 'starting');
    const restart = model && running && (contextFor(model, next) !== llama.contextTokens || next.agents.helperModel !== loadSettings().agents.helperModel);
    if (restart) requireIdle();
    saveSettings(next);
    if (next.allowMinutes === 0) timedPass.end();
    if (restart) await changeEngine(() => engines.startChat(model));
    res.json(next);
  });

  app.get('/api/chats', async (_req, res) => void res.json(await chats.list()));
  app.post('/api/chats', async (req, res) => {
    const { folder } = z.object({ folder: z.string().default(WORKSPACE_DIR) }).parse(req.body);
    res.status(201).json(await chats.create(await checkFolder(folder)));
  });
  app.get('/api/chats/:id', async (req, res) => {
    // The answer that is being written is streamed apart from the rest.
    if (active?.chat.id === req.params.id && missions.activeId === req.params.id) res.json({ ...active.chat, messages: active.chat.messages.slice(0, -1) });
    // Other devices see a chat grow while it is answered.
    else if (active?.chat.id === req.params.id) res.json(active.chat);
    else res.json(await findChat(req.params.id));
  });
  app.patch('/api/chats/:id', async (req, res) => {
    const { folder, title } = z.object({ folder: z.string().optional(), title: z.string().trim().min(1).max(80).optional() }).parse(req.body);
    const id = req.params.id;
    // The chat that is being answered gets saved again at the end, so a new name has to go into that copy.
    const chat = active?.chat.id === id ? active.chat : await findChat(id);
    if (title !== undefined) chat.title = title;
    if (folder !== undefined && active?.chat.id === chat.id) throw new HttpError(409, 'Wait for the current answer to finish first');
    const next = folder === undefined ? chat.folder : await checkFolder(folder);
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
    if (active?.chat.id === req.params.id) throw new HttpError(409, 'Stop the current answer first');
    await chats.recycle(await findChat(req.params.id));
    res.status(204).end();
  });

  app.post('/api/chats/:id/files', express.raw({ type: () => true, limit: '50mb' }), async (req, res) => {
    const chat = await findChat(req.params.id);
    if (!Buffer.isBuffer(req.body)) throw new HttpError(400, 'The file is empty');
    try {
      res.status(201).json(await saveUpload(chat.id, textOf(req.query.name) || 'file', req.body, !!llama.model?.vision || engines.active === 'image' || active?.chat.id === chat.id));
    } catch (error) {
      throw new HttpError(422, error instanceof Error ? error.message : 'Could not read the file');
    }
  });

  /** The user's answer to whether a picture or video should be saved. */
  app.post('/api/chats/:id/creations/:name', async (req, res) => {
    const { save } = z.object({ save: z.boolean() }).parse(req.body);
    const { id, name } = req.params;
    // The chat that is being answered gets saved again at the end, so the answer has to go into that copy.
    const chat = active?.chat.id === id ? active.chat : await findChat(id);
    if (save && !(await saveCreation(chat.id, name))) throw new HttpError(404, 'That file no longer exists');
    const part = chat.messages.flatMap((m) => m.parts).find((p) => p.type === 'media' && p.name === name);
    if (part?.type === 'media') part.saved = save;
    await chats.save(chat);
    res.status(204).end();
  });

  /** Adds a copy of a video without its sound, right after the video. Answers with the copy. */
  app.post('/api/chats/:id/creations/:name/without-sound', async (req, res) => {
    const { id, name } = req.params;
    const chat = active?.chat.id === id ? active.chat : await findChat(id);
    const isVideo = (p: MessagePart) => p.type === 'media' && p.name === name && p.hasSound === true;
    const parts = chat.messages.find((m) => m.parts.some(isVideo))?.parts;
    const at = parts?.findIndex(isVideo) ?? -1;
    const video = parts?.[at];
    if (!parts || video?.type !== 'media') throw new HttpError(404, 'That video no longer exists');
    const existing = parts.find((p) => p.type === 'media' && p.name === silentName(name));
    if (existing) return void res.json(existing);
    const copy: MessagePart = { ...video, name: await addSilentCopy(chat.id, name), hasSound: false, saved: undefined };
    parts.splice(at + 1, 0, copy);
    await chats.save(chat);
    res.json(copy);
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
      }).catch((error: unknown) => console.error(`Could not write the voice log: ${errorText(error)}`));
    try {
      const text = await transcribe(req.body);
      await log({ text });
      res.json({ text });
    } catch (error) {
      await log({ text: '', error: error instanceof Error ? error.message : String(error) });
      throw error;
    }
  });

  /** Reads one or two sentences aloud, as a WAV file. */
  app.post('/api/speak', async (req, res) => {
    const { text, voice } = z.object({ text: z.string().trim().min(1).max(MAX_SPOKEN_CHARS), voice: z.enum(['female', 'male']) }).parse(req.body);
    res.type('audio/wav').send(Buffer.from(await speaker.speak(text, voice)));
  });

  /** Streams the answer as one JSON event per line. */
  app.post('/api/chats/:id/messages', async (req, res) => {
    const { text, attachments } = messageSchema.parse(req.body);
    const chat = await findChat(req.params.id);
    if (chat.mission) throw new HttpError(400, 'This belongs to agents mode');
    if (engines.status().state === 'starting') throw new HttpError(409, 'The model is still loading');
    if (switching) throw new HttpError(409, 'The engine is being switched');
    if (active) throw new HttpError(409, 'The model is still answering another message');

    const reply: ChatMessage = { role: 'assistant', parts: [] };
    const openQuestions = new Set<string>();
    let finished = false;
    const run = new Run((event: RunEvent) => {
      if (finished) return; // a stopped agent may still be winding down
      applyEvent(reply, event);
      if (event.type === 'usage') chat.contextUsed = event.contextUsed;
      if (event.type === 'prompt') {
        const { id } = event.prompt;
        openQuestions.add(id);
        bell.ring('asks', () => openQuestions.has(id));
      }
      if (event.type === 'prompt_closed') openQuestions.delete(event.id);
      if (!res.destroyed) res.write(`${JSON.stringify(event)}\n`);
    });
    active = { chat, run };
    res.on('close', () => run.abort.abort());
    res.setHeader('Content-Type', 'application/x-ndjson');
    res.flushHeaders();

    try {
      if (chat.messages.length === 0) chat.title = text.replace(/\s+/g, ' ').slice(0, 60);
      const meanwhile = madeMeanwhile(chat.messages);
      chat.messages.push({ role: 'user', parts: [{ type: 'text', text }], ...(attachments.length ? { attachments } : {}) });
      chat.updatedAt = Date.now();
      await chats.save(chat);
      // Added now and filled while it is written, so that a summary in the middle of a long task knows what was done.
      chat.messages.push(reply);
      await run.untilStopped(async () => {
        const route = await decideKind({ text, chat, attachments, run, engines, interpreter });
        if (!route) {
          run.emit({ type: 'notice', text: 'Nothing was made.' });
          return;
        }
        // Set here, or by the chat model, which knows the conversation.
        let order: MediaOrder | undefined = route.kind === 'chat' ? undefined : { kind: route.kind, prompt: text };
        const orderMedia = (next: MediaOrder) => (order = next);
        if (!order) await engines.readyForChat((progress) => run.emit({ type: 'progress', text: progress }), run.abort.signal);
        if (!order) await respond(chat, promptText(text, attachments) + meanwhile, run, { llama, library, chats, memory, settings: loadSettings(), orderMedia });
        // The chat model writes full descriptions itself, and leaves no room on the graphics card for another one.
        const isDirect = route.kind !== 'chat';
        if (order) await createMedia(engines, order, chat.id, run, { saved: loadSettings().blurMature, save: (blurMature) => saveSettings({ ...loadSettings(), blurMature }) }, {
          ...(isDirect && loadSettings().pictures.interpret && interpreter ? { interpreter } : {}),
          attached: attachments.map((a) => a.path),
          ...(route.last ? { last: route.last } : {}),
          asksReference: loadSettings().pictures.askReference,
          stopAsking: () => saveSettings({ ...loadSettings(), pictures: { ...loadSettings().pictures, askReference: false } }),
        });
      });
    } catch (error) {
      if (run.abort.signal.aborted) run.emit({ type: 'notice', text: 'Stopped.' });
      else run.emit({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    } finally {
      if (!chat.messages.includes(reply)) chat.messages.push(reply);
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
    if (active?.chat.id === req.params.id) active.run.abort.abort();
    res.status(204).end();
  });
  app.post('/api/prompts/:id', (req, res) => {
    const { values } = z.object({ values: z.array(z.string()).max(50) }).parse(req.body);
    if (!active?.run.answer(req.params.id, values)) throw new HttpError(404, 'That question is no longer open');
    res.status(204).end();
  });

  app.post('/api/pick-folder', async (req, res) => {
    // The dialog opens on the screen of this computer, which a phone cannot see.
    if (isLocal(req) && hasScreen()) res.json({ folder: (await pickFolder()) ?? null });
    else res.json({ folder: null, mustType: true });
  });
  app.get('/api/chats/:id/tree', async (req, res) => {
    res.json(await listFolder((await findChat(req.params.id)).folder, textOf(req.query.path) || '.'));
  });
  app.get('/api/chats/:id/preview', async (req, res) => {
    res.json({ text: await previewFile((await findChat(req.params.id)).folder, textOf(req.query.path)) });
  });
  /** What changed since the version that the user knows. */
  app.get('/api/news', async (_req, res) => {
    const changelog = await readFile(path.join(ROOT, 'CHANGELOG.md'), 'utf8').catch(() => '');
    res.json({ text: newsSince(changelog, loadSettings().seenVersion, VERSION) });
  });
  app.get('/api/library', async (req, res) => {
    res.json(await library.search(textOf(req.query.q), 50));
  });

  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    if (error instanceof z.ZodError) return void res.status(400).json({ error: 'Invalid request' });
    const status = (error as { status?: number }).status ?? 500;
    res.status(status).json({ error: error instanceof Error ? error.message : 'Something went wrong' });
  });
  return app;
}
