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
import type { Chat, ChatMessage, ChatSummary, MessagePart, RunEvent, Settings, Status } from '../shared/types.js';
import { answer, promptText, timedPass } from './agent/agent.js';
import { Run } from './agent/run.js';
import { askedAtTheEnd, isWorthALook, shouldLeadOn, whatIsMissing } from './agent/secondLook.js';
import type { ChatStore } from './chats/chatStore.js';
import { saveUpload } from './chats/uploads.js';
import { ActionLog } from './actionLog.js';
import { Missions } from './agents/missions.js';
import { MAX_HELPERS, agentModel, betterModel, type Mission } from '../shared/agents.js';
import { provenText } from '../shared/reliability.js';
import { proofOf } from './agents/goTo.js';
import { rememberResult } from './agents/trackRecord.js';
import { followUp } from './agents/talk.js';
import { WaitingLine } from './agents/waitingLine.js';
import { framesFor, isHelp, readHelp } from './media/helpFiles.js';
import { madeAgain } from './media/again.js';
import { likedBefore, rememberCorrection, rememberGood } from './media/goodOnes.js';
import { mediaTool } from './agents/mediaTool.js';
import { addWeatherRoutes } from './weather.js';
import { isLowSpec } from '../shared/lowSpec.js';
import { tooWeakFor } from '../shared/requirements.js';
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
import { isInstalled, mediaChoices } from './media/mediaModels.js';
import type { Wifi } from './access/wifi.js';
import { describeModel } from './llama/describe.js';
import { mediaGuide } from './agent/skills.js';
import { hasBrowser, hasScreen } from './platform.js';
import { openFolder } from './openWith.js';
import { decideKind } from './media/route.js';
import { Interpreter, eyesOf, readerModel } from './media/interpret.js';
import { servePages } from './pages.js';
import { HttpError } from './httpError.js';
import { PhoneKey } from './access/phoneKey.js';
import { isLocal, requireKnownAddress, requireLogin, requireOwnPage } from './access/door.js';
import type { Login } from './access/login.js';
import { addAccessRoutes, addLoginRoutes } from './routes/accessRoutes.js';
import { addModelRoutes } from './routes/modelRoutes.js';
import { addRecycleBinRoutes } from './routes/recycleBinRoutes.js';
import { addSkillRoutes } from './routes/skillRoutes.js';
import { addWindowRoutes } from './routes/windowRoutes.js';
import { TurnWatch } from './turnWatch.js';
import { MAX_NOTE_CHARS, type Memory } from './memory/memory.js';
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
  /** The models on this computer. Tests have none, so that they never load one. */
  findModels?: () => Promise<Model[]>;
}

const MODEL_SCAN_MS = 5_000;
const LINE_MS = 3_000;
const LOAD_LOOK_MS = 200;

const attachmentSchema = z.object({ name: z.string(), path: z.string(), size: z.number() });
const messageSchema = z.object({ text: z.string().trim().min(1), attachments: z.array(attachmentSchema).default([]) });
const agentPermission = z.enum(['ask', 'allow', 'off']);
const settingsSchema = z.object({
  contexts: z.record(z.string(), z.number().min(CONTEXT.min).max(CONTEXT.max).multipleOf(CONTEXT.step)),
  lastModel: z.string().optional(),
  theme: z.enum(['dark', 'light']),
  terminalStyle: z.boolean(),
  design: z.enum(['neo', 'y2k', 'classic']),
  desktopAsked: z.boolean(),
  seenVersion: z.string().max(20),
  holidayAnimations: z.boolean(),
  welcomeScene: z.enum(['auto', 'snow', 'holiday', 'weather', 'calm']),
  weather: z.object({ isOn: z.boolean(), isAsked: z.boolean(), lat: z.number().min(-90).max(90).optional(), lon: z.number().min(-180).max(180).optional(), place: z.string().max(100).optional() }),
  animationFps: z.union([z.literal(0), z.literal(30), z.literal(60)]),
  lowSpec: z.enum(['auto', 'on', 'off']),
  browserLinks: z.enum(['ask', 'on', 'off']),
  phoneAsked: z.boolean(),
  speedWish: z.union([z.literal(0), z.literal(50), z.literal(80), z.literal(100), z.literal(150)]),
  cursorEffects: z.boolean(),
  blurMature: z.enum(['ask', 'on', 'off']),
  pictures: z.object({ interpret: z.boolean(), askReference: z.boolean() }),
  media: z.object({
    image: z.object({ shape: z.enum(['square', 'wide', 'tall']) }),
    video: z.object({ shape: z.enum(['wide', 'tall']), seconds: z.number().refine((s) => VIDEO_SECONDS.includes(s)) }),
  }),
  thinking: z.boolean(),
  voice: z.boolean(),
  speaker: z.object({ isOn: z.boolean(), voice: z.enum(['female', 'male', 'villain', 'sam']), isAsked: z.boolean() }),
  memory: z.boolean(),
  skills: z.object({ isOn: z.boolean(), off: z.array(z.string()), kinds: z.record(z.string(), z.enum(['text', 'image', 'video'])).optional() }),
  allowMinutes: z.number().int().min(0).max(24 * 60),
  agents: z.object({
    permissions: z.object({ read: agentPermission, files: agentPermission, commands: agentPermission, web: agentPermission, browser: agentPermission, media: agentPermission }),
    maxRounds: z.number().int().min(1).max(1000),
    model: z.string().max(200).optional(),
    helpers: z.number().int().min(0).max(MAX_HELPERS).optional(),
    helperModel: z.string().max(200).optional(),
    yeses: z.record(z.string(), z.number().int().min(0)).optional(),
    isSetUp: z.boolean(),
  }),
  features: z.object({
    web: z.enum(['ask', 'off']),
    files: z.enum(['ask', 'off']),
    commands: z.enum(['ask', 'off']),
  }),
});

/** The app's web server. Everything under /api only answers the app's own pages. */
export function createApp({ chats, library, llama, helperLlama, wifi, engines, login, memory, actionLog = ACTION_LOG, pushFile = PUSH_FILE, shutDown, answer: respond = answer, findModels = installedModels }: Services) {
  const app = express();
  /** The GPU serves one answer at a time. */
  let active: { chat: Chat; run: Run } | undefined;
  let switching = false;
  const interpreter = helperLlama && new Interpreter(helperLlama, readerModel, async () => eyesOf(await findModels()), likedBefore);
  const speaker = new Speaker();
  const push = new Push(pushFile);
  const bell = new Bell(() => push.wake());
  const log = new ActionLog(actionLog);
  const turns = new TurnWatch();
  const missions = new Missions({
    deps: () => ({ llama, ...(helperLlama?.state === 'ready' ? { helperLlama } : {}), library, chats, memory, settings: loadSettings() }),
    save: (chat) => chats.save(chat),
    log,
    look: async (files, run) => {
      const eyes = eyesOf(await findModels());
      if (!eyes || !interpreter) return undefined;
      run.emit({ type: 'progress', text: 'Looking at what you attached' });
      const pictures = await readHelp(files.map((file) => file.path), 'image', run.abort.signal);
      const main = llama.model;
      if (main?.vision) {
        await engines.openEyes(run.abort.signal);
        return new Interpreter({ state: 'ready', url: llama.url, apiKey: llama.apiKey, start: () => undefined, stop: () => Promise.resolve() }, () => main, () => Promise.resolve(main)).look(pictures, run.abort.signal);
      }
      // The model of these agents cannot see, so the one that can takes its place for a moment.
      await engines.stop();
      try {
        return await interpreter.look(pictures, run.abort.signal);
      } finally {
        await interpreter.release();
        if (main) await engines.startChat(main);
        while (engines.status().state === 'starting' && !run.abort.signal.aborted) await new Promise((resolve) => setTimeout(resolve, LOAD_LOOK_MS));
      }
    },
    onStart: (chat, run) => {
      active = { chat, run };
      turns.begin('agents', chat.id);
    },
    onEvent: (event) => turns.see(event),
    onEnd: (wasStopped) => {
      active = undefined;
      turns.end(wasStopped);
      void (wasStopped ? line.pauseAll() : line.next());
    },
    hasStronger: async ({ mission, contextUsed }) => mission !== undefined && mission.model === undefined && betterModel(await modelsWithFacts(), llama.model?.id, loadSettings(), contextUsed) !== undefined,
    onResult: (isRight) => {
      if (llama.model) rememberResult(llama.model.id, isRight);
    },
    onMoved: async (chat, text) => {
      if (chat.mission) chat.mission.proof = await proofOf(chat.folder);
      await chats.save(chat);
      line.addFirst(chat.id, text);
      return true;
    },
    onStuck: async (chat) => {
      const { mission } = chat;
      // Every goal gets only one more try. After that, the user knows best.
      if (!mission || mission.model !== undefined) return false;
      const better = betterModel(await modelsWithFacts(), llama.model?.id, loadSettings(), chat.contextUsed);
      if (!better) return false;
      Object.assign(mission, { state: 'waiting', isClaimed: undefined, model: better.id, note: `${llama.model?.id ?? 'This model'} got stuck. ${better.id} did better in tests (${provenText(better.reliability)}), so it goes on in the same folder: ${chat.folder}. Loading it takes a moment.` });
      await chats.save(chat);
      line.addFirst(chat.id, 'The model before you got stuck. Look at what is done already, then go on with the goal in another way.');
      return true;
    },
    onCall: (reason, isStillOpen) => bell.ring(reason, isStillOpen),
    extraTools: (run, chat) => (isLowSpec(loadSettings()) ? [] : [
      ...(isInstalled('image') || isInstalled('video') ? [mediaTool({ engines, chatModel: () => llama.model, chat, run })] : []),
    ]),
  });
  const line = new WaitingLine({
    // The right model is loaded when its turn comes, also after another one failed.
    isFree: () => !active && !switching && engines.status().state !== 'starting',
    start: async (id, text, isWanted) => {
      const chat = await chats.get(id);
      if (!chat?.mission) return false;
      await readyForAgents(chat.mission);
      if (!isWanted()) return false;
      missions.start(chat, text);
      return true;
    },
    fail: async (id, error) => {
      const chat = await chats.get(id);
      if (!chat?.mission) return;
      Object.assign(chat.mission, { state: 'paused', note: `I could not start: ${error.message}` });
      await chats.save(chat);
    },
    pause: async (id) => {
      const chat = await chats.get(id);
      if (!chat?.mission) return;
      Object.assign(chat.mission, { state: 'paused', note: 'You stopped the agents before its turn came. Continue to start it.' });
      await chats.save(chat);
    },
  });
  // The model can become free in other ways too, such as when a picture is done.
  setInterval(() => void line.next(), LINE_MS).unref();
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

  const modelsWithFacts = async () => {
    const settings = loadSettings();
    return (await listModels()).map((m) => ({ ...m, ...describeModel(m, settings) }));
  };

  /** The agents loaded their own model, and the chat has another one. */
  let isAgentsModel = false;
  /** The model for a goal, and whether it runs already. */
  const modelOf = async (mission?: Mission) => {
    const models = await modelsWithFacts();
    const wanted = models.find((m) => m.id === mission?.model) ?? agentModel(models, loadSettings());
    const isRunning = engines.active === 'chat' && engines.status().state === 'ready' && (!wanted || wanted.id === llama.model?.id);
    return { wanted, isRunning };
  };
  /** Loads the model of the agents, if another one or none is running. The chat keeps its own as the usual one. */
  const readyForAgents = async (mission?: Mission) => {
    const { wanted, isRunning } = await modelOf(mission);
    if (isRunning) return;
    if (!wanted) throw new HttpError(409, 'Start a chat model first, at the top');
    isAgentsModel = true;
    await changeEngine(() => engines.startChat(wanted));
    while (engines.status().state === 'starting') await new Promise((resolve) => setTimeout(resolve, LOAD_LOOK_MS));
    const { state, detail } = engines.status();
    if (state !== 'ready') throw new HttpError(500, `The model of the agents could not start: ${detail ?? state}`);
  };

  const startModel = async (id: string) => {
    const model = (await listModels()).find((m) => m.id === id);
    if (!model) throw new HttpError(404, 'That model is no longer on this computer');
    isAgentsModel = false;
    await changeEngine(() => engines.startChat(model));
    const settings = loadSettings();
    saveSettings({ ...settings, lastModel: id, recentModels: markUsed(settings.recentModels, id) });
  };

  const findChat = async (id: unknown): Promise<Chat> => {
    const chat = await chats.get(String(id));
    if (!chat) throw new HttpError(404, 'Chat not found');
    // The app was closed while the agents worked.
    if (chat.mission?.state === 'working' && missions.activeId !== chat.id) Object.assign(chat.mission, { state: 'paused', note: 'The app was closed. Continue to go on.' });
    if (chat.mission?.state === 'waiting' && !line.has(chat.id)) Object.assign(chat.mission, { state: 'paused', note: 'The app was closed before its turn came. Continue to start it.' });
    return chat;
  };
  /** The status is polled every 2 seconds; the folders only need a look now and then. */
  let modelScan: { at: number; models: Promise<Model[]> } | undefined;
  const listModels = (): Promise<Model[]> => {
    if (!modelScan || Date.now() - modelScan.at > MODEL_SCAN_MS) {
      modelScan = { at: Date.now(), models: findModels() };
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
    res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=(self), payment=(), usb=()');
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
  const phoneKey = new PhoneKey();
  addLoginRoutes(app, login, phoneKey);
  app.use('/api', requireLogin(login));
  addAccessRoutes(app, login, phoneKey, wifi);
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
  app.post('/api/memory', (req, res) => {
    const { text } = z.object({ text: z.string().trim().min(1).max(MAX_NOTE_CHARS) }).parse(req.body);
    try {
      memory.remember(text, 'Settings', { kind: 'rule' });
    } catch (error) {
      throw new HttpError(400, errorText(error));
    }
    res.status(201).json(memory.info());
  });
  app.delete('/api/memory/:id', (req, res) => {
    memory.forget(req.params.id);
    res.json(memory.info());
  });
  app.delete('/api/memory', (_req, res) => {
    memory.forgetEverything();
    res.json(memory.info());
  });
  addAgentRoutes(app, { chats, missions, log, line, findChat, checkFolder, isIdle: () => !active && !switching, hasModel: async (mission) => (await modelOf(mission)).isRunning, llama, prepare: () => void readyForAgents().catch(() => undefined) });

  app.get('/api/status', async (_req, res) => {
    const [gpu, models, live] = await Promise.all([readGpu(), listModels(), engines.active === 'chat' ? llama.live() : undefined]);
    const status: Status = {
      models: models.map((model) => describeModel(model, loadSettings())),
      version: VERSION,
      modelsFolder: MODELS_DIR,
      download: modelDownloads.status,
      engine: engines.active,
      chatInstalled: existsSync(llamaServerPath()),
      mediaModels: mediaChoices(),
      mediaInstalled: { image: isInstalled('image'), video: isInstalled('video') },
      model: engines.status(),
      settings: loadSettings(),
      defaultFolder: WORKSPACE_DIR,
      ...(live ? { live } : {}),
      mission: missions.activeId,
      waitingGoals: line.length,
      missionAsks: missions.asks,
      answering: active && active.chat.id !== missions.activeId ? active.chat.id : undefined,
      ...(turns.latest ? { turn: turns.latest } : {}),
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
    const { id, model } = z.object({ id: z.enum(['chat', 'image', 'video']), model: z.string().max(300).optional() }).parse(req.body);
    if (id !== 'chat' && !isInstalled(id)) throw new HttpError(404, 'That engine is not installed');
    const choice = mediaChoices().find((m) => m.id === model && m.kind === id);
    if (model && !choice) throw new HttpError(404, 'That model is not installed');
    await changeEngine(() => (choice ? engines.pickMedia(choice.kind, choice.id) : engines.switchTo(id)));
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

  app.get('/api/chats', async (_req, res) => {
    // The app may have been closed while a goal was worked on or waited.
    const isOld = (c: ChatSummary) => (c.missionState === 'working' && missions.activeId !== c.id) || (c.missionState === 'waiting' && !line.has(c.id));
    res.json((await chats.list()).map((c) => (isOld(c) ? { ...c, missionState: 'paused' } : c)));
  });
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

  app.post('/api/chats/:id/files', express.raw({ type: () => true, limit: '200mb' }), async (req, res) => {
    const chat = await findChat(req.params.id);
    if (!Buffer.isBuffer(req.body)) throw new HttpError(400, 'The file is empty');
    try {
      res.status(201).json(await saveUpload(chat.id, textOf(req.query.name) || 'file', req.body, !!llama.model?.vision || engines.active !== 'chat' || isInstalled('image') || isInstalled('video') || active?.chat.id === chat.id));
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

  /** The user likes a picture or video, so similar wishes are described in the same way from now on. */
  app.post('/api/chats/:id/creations/:name/good', async (req, res) => {
    const { isGood } = z.object({ isGood: z.boolean() }).parse(req.body);
    const { id, name } = req.params;
    const chat = active?.chat.id === id ? active.chat : await findChat(id);
    const at = chat.messages.findIndex((m) => m.parts.some((p) => p.type === 'media' && p.name === name));
    const part = chat.messages[at]?.parts.find((p) => p.type === 'media' && p.name === name);
    if (part?.type !== 'media') throw new HttpError(404, 'That file no longer exists');
    const wish = chat.messages.slice(0, at).findLast((m) => m.role === 'user')?.parts.map((p) => (p.type === 'text' ? p.text : '')).join(' ') ?? '';
    rememberGood({ kind: part.kind, name, wish: wish.slice(0, 2_000), prompt: part.prompt.slice(0, 4_000) }, isGood);
    part.isGood = isGood;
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

  addWeatherRoutes(app, () => loadSettings().weather);

  /** Reads one or two sentences aloud, as a WAV file. */
  app.post('/api/speak', async (req, res) => {
    const { text, voice } = z.object({ text: z.string().trim().min(1).max(MAX_SPOKEN_CHARS), voice: z.enum(['female', 'male', 'villain']) }).parse(req.body);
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
      turns.see(event);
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
    turns.begin('chat', chat.id);
    res.on('close', () => run.abort.abort());
    res.setHeader('Content-Type', 'application/x-ndjson');
    res.flushHeaders();

    try {
      if (chat.messages.length === 0) chat.title = text.replace(/\s+/g, ' ').slice(0, 60);
      const meanwhile = madeMeanwhile(chat.messages);
      const asked = askedAtTheEnd(chat.messages);
      // After "not quite", this message says what should be different. A question is something else.
      const again = attachments.length === 0 && !text.trim().endsWith('?') ? madeAgain(chat.messages, text) : undefined;
      chat.messages.push({ role: 'user', parts: [{ type: 'text', text }], ...(attachments.length ? { attachments } : {}) });
      chat.updatedAt = Date.now();
      await chats.save(chat);
      // Added now and filled while it is written, so that a summary in the middle of a long task knows what was done.
      chat.messages.push(reply);
      await run.untilStopped(async () => {
        // Said at once and without a model, because none here could do it.
        const tooWeak = tooWeakFor(text, loadSettings());
        if (tooWeak) {
          run.emit({ type: 'answer', text: tooWeak });
          return;
        }
        const route = again ? { kind: again.kind } : await decideKind({ text, chat, attachments, run, engines, interpreter });
        if (again) {
          rememberCorrection({ kind: again.kind, name: again.name, wish: again.before.slice(0, 2_000), prompt: again.prompt.slice(0, 4_000), correction: text.slice(0, 1_000) });
          run.emit({ type: 'notice', text: 'I make it again with your correction, and remember it for similar wishes.' });
        }
        if (!route) {
          run.emit({ type: 'notice', text: 'Nothing was made.' });
          return;
        }
        // Set here, or by the chat model, which knows the conversation.
        let order: MediaOrder | undefined = route.kind === 'chat' ? undefined : { kind: route.kind, prompt: again?.wish ?? text };
        const orderMedia = (next: MediaOrder) => (order = next);
        const own = isAgentsModel && !order ? (await listModels()).find((m) => m.id === loadSettings().lastModel) : undefined;
        if (own && own.id !== llama.model?.id) {
          run.emit({ type: 'phase', phase: 'loading' });
          run.emit({ type: 'progress', text: `Loading ${own.id}, the model of your chat` });
          await engines.startChat(own);
          while (engines.status().state === 'starting') {
            run.abort.signal.throwIfAborted();
            await new Promise((resolve) => setTimeout(resolve, LOAD_LOOK_MS));
          }
        }
        if (!order) {
          isAgentsModel = false;
          if (engines.active !== 'chat' || engines.status().state !== 'ready') run.emit({ type: 'phase', phase: 'loading' });
        }
        if (!order) await engines.readyForChat((progress) => run.emit({ type: 'progress', text: progress }), run.abort.signal);
        // Only with a photo or video in this chat. Without one, the model stays as small as it is.
        if (!order && llama.model?.vision && !llama.hasEyes && chat.messages.some((m) => m.attachments?.some((a) => isHelp(a.name)))) {
          run.emit({ type: 'progress', text: 'Getting ready to look at your photo' });
          await engines.openEyes(run.abort.signal);
        }
        const files = order ? attachments : await framesFor(attachments, run.abort.signal);
        const rule = loadSettings().memory ? memory.hearRule(text, chat.folder, 'a chat') : undefined;
        if (rule) run.emit({ type: 'notice', text: rule });
        const talk = (prompt: string) => respond(chat, prompt, run, { llama, library, chats, memory, settings: loadSettings(), orderMedia });
        if (!order) {
          await talk(asked + promptText(text, files) + (rule ? '\n\n(The app has kept this rule already.)' : '') + meanwhile);
          // The model looks at its own work once more, and goes on by itself if a part is missing.
          if (isWorthALook(reply)) run.emit({ type: 'phase', phase: 'checking' });
          const missing = isLowSpec(loadSettings()) || run.abort.signal.aborted ? undefined : await whatIsMissing(llama, text, reply, chat.folder, run.abort.signal);
          if (missing) {
            run.emit({ type: 'progress', text: 'Something is still missing, so I go on' });
            await talk(`You looked at your work again, and this is still missing: ${missing}\nDo it now if it belongs to the request, and then say what you added. If it is done already, say so in one short sentence.`);
          }
          if (!isLowSpec(loadSettings()) && !run.abort.signal.aborted && llama.state === 'ready' && llama.model && shouldLeadOn(text, reply)) {
            const said = reply.parts.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n').slice(-1_200);
            run.emit({ type: 'answer', text: await followUp(llama, { goal: text, note: said, messages: chat.messages.slice(0, -2) }, AbortSignal.any([run.abort.signal, AbortSignal.timeout(8_000)])) });
          }
        }
        // The chat model writes full descriptions itself, and leaves no room on the graphics card for another one.
        const isDirect = route.kind !== 'chat';
        if (order) await createMedia(engines, order, chat.id, run, { saved: loadSettings().blurMature, save: (blurMature) => saveSettings({ ...loadSettings(), blurMature }) }, {
          ...(isDirect && loadSettings().pictures.interpret && interpreter ? { interpreter } : {}),
          attached: (again?.attachments ?? attachments).map((a) => a.path),
          said: text,
          shape: loadSettings().media.video.shape,
          ...('last' in route && route.last ? { last: route.last } : {}),
          ...(engines.picked ? { picked: engines.picked } : {}),
          guideFor: (kind, wish) => mediaGuide(loadSettings().skills, kind, wish),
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
        turns.end(run.abort.signal.aborted);
        void line.next();
        run.emit({ type: 'done' });
        finished = true;
        res.end();
      }
    }
  });
  app.post('/api/chats/:id/stop', async (req, res) => {
    if (active?.chat.id === req.params.id) active.run.abort.abort();
    if (line.leave(req.params.id)) {
      const chat = await findChat(req.params.id);
      if (chat.mission) Object.assign(chat.mission, { state: 'paused', note: 'Taken out of the line. Continue to start it.' });
      await chats.save(chat);
    }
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
