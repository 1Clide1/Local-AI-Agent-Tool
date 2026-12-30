import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync } from 'node:fs';
import { readdir, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { ModelLoad } from '../../shared/analytics.js';
import type { ModelState, Status } from '../../shared/types.js';
import { DATA_DIR, LLAMA_PORT, MODEL_ALIAS, llamaServerPath, loadSettings } from '../config.js';
import { withoutSecrets } from '../env.js';
import { cacheTypeOf, launchArgs } from './args.js';
import { correctedTemplate } from './chatTemplate.js';
import { fillsCard, ramToLeave } from '../../shared/load.js';
import { hostWeightsIn, knownHostWeights, rememberHostWeights, shouldPin } from './hostWeights.js';
import { planMemory, type MemoryPlan } from './memoryPlan.js';
import { hardDiskOf } from '../driveKinds.js';
import { whyNotFromHardDisk } from '../hardDisk.js';
import { placeOf } from './place.js';
import { readAhead } from './readAhead.js';
import { LiveSpeed, type Live } from './liveSpeed.js';
import { rememberSpeed, speedIn } from './speeds.js';
import { guardRam } from './ramGuard.js';
import { rememberEngine } from '../oldEngines.js';
import { giveWay } from '../giveWay.js';
import { SYSTEM } from '../platform.js';
import { askNvidia, physicalCores, readRam } from './hardware.js';
import type { Model } from './models.js';
import { errorText } from '../../shared/errors.js';
import { isLowSpec } from '../../shared/lowSpec.js';
import { openShortForm } from '../agent/shortRequests.js';

const START_TIMEOUT_MS = 5 * 60_000;

/**
 * Tried in turn while a big model fails to load. The first failure is often Windows refusing memory
 * while it enlarges its page file, so the same mode usually works the second time.
 */
const MEMORY_MODES: MemoryPlan['memory'][] = ['fast', 'fast', 'light'];
const RETRY_DELAY_MS = 3000;
const GB = 1024 ** 3;
/** Other programs may take RAM for a moment, such as while a page loads. After this many looks in a row, the model makes room. */
const LOOKS_SHORT = 4;
const LOOK_MS = 5_000;
/** Windows needs a moment until the RAM of an engine that has ended counts as free. */
const SETTLE_MS = 2_500;
/** Once the other programs have closed again, a quicker way to hold the model pays for a new start of a minute. Not all the time, though. */
const LOOKS_ROOMY = 24;
const LEAST_BETWEEN_MS = 10 * 60_000;
const STATE_FILE = 'last-conversation';
const STATE_TIMEOUT_MS = 20_000;
const CHAT_ID = /^[0-9a-f-]{36}$/;
/** Saved chats stay until they take this much. Older ones go first. */
const SAVED_LIMIT = 2 * 1024 ** 3;

/** One llama-server process and how it ended, if it has. */
/** The engine explains at the start where it puts the model. */
const STARTS_WITH = 60_000;

interface Launch {
  /** Nothing of the model is read from the drive after the start. */
  isOnHardDisk: boolean;
  child: ChildProcess;
  closed: Promise<void>;
  /** What the engine wrote while it started. */
  said: string;
  startedAt: number;
  /** The graphics card right before the start. */
  cardBefore: Promise<Status['gpu']>;
  limitsPower: boolean;
  failure?: string;
  /** Ended on purpose, to start again with the model spread in another way over the graphics card, the RAM and the SSD. */
  startsAgain?: boolean;
  /** It ended in the middle of some work, so the next one goes on with the same conversation. */
  isInterrupted?: boolean;
}

/** Says how to add a library that small Linux systems do not have. Only the user can do this, because it needs their password. */
export function missingLibrary(failure = ''): string | undefined {
  const library = /error while loading shared libraries: (\S+?):/.exec(failure)?.[1];
  if (!library) return undefined;
  if (!library.startsWith('libgomp')) return `This Linux system does not have ${library}, which the engine needs. Install the package that contains it, then start the model again.`;
  return 'This Linux system does not have a library that the engine needs. Run "sudo apt install libgomp1" (Fedora: "sudo dnf install libgomp") in a terminal, then start the model again.';
}

/** The engine says this when it cannot keep the model in RAM next to the other programs. */
const SHORT_OF_MEMORY = /--load-mode\s*: auto \(the host weights/;

/** Owns the llama-server process. */
export class LlamaServer {
  readonly url: string;
  /** Where agents send their requests on a weak computer. It shortens them on the way to the engine. */
  shortUrl?: string;
  /** Stops other programs and web pages from using the model server. */
  readonly apiKey = randomBytes(24).toString('hex');
  state: ModelState = 'stopped';
  detail?: string;
  model?: Model;
  contextTokens?: number;
  /** Other programs use so much RAM that the model is slower than it could be. */
  isShortOfMemory = false;
  /** Runs once the server answers and before it counts as ready. */
  warmUp?: () => Promise<void>;
  /** For the analytics: where a model lies once it is ready, and how quickly it wrote in every step. */
  onLoaded?: (load: Omit<ModelLoad, 'at'>) => void;
  onSpeed?: (tokensPerSecond: number) => void;
  private current?: Launch;
  private readonly liveSpeed = new LiveSpeed(async () => {
    const response = await fetch(`${this.url}/slots`, { headers: { authorization: `Bearer ${this.apiKey}` }, signal: AbortSignal.timeout(1_000) });
    return response.json() as Promise<unknown>;
  });
  private reservedGb = 0;
  /** Side questions take turns, so that none is mistaken for the open conversation. */
  private asides: Promise<unknown> = Promise.resolve();
  /** The next start is for a message that is already waiting, so reading the instructions twice would only delay it. */
  private skipWarmUp = false;

  /** `role` tells the files of a second engine apart from those of the first. */
  constructor(private readonly port = LLAMA_PORT, private readonly role = '') {
    this.url = `http://127.0.0.1:${port}`;
  }

  /** The next start is for a message that is already waiting. */
  holdForMessage(): void {
    if (this.state !== 'ready') this.skipWarmUp = true;
  }

  /** The waiting message never started, so the next start still prepares the instructions. */
  clearHold(): void {
    this.skipWarmUp = false;
  }

  /** A model that shares the RAM has one conversation at a time, so each chat is saved and restored by name. */
  private sharesRam(): boolean {
    return this.model !== undefined && !(this.model.fitsGpu && this.model.hasGpu);
  }

  /** Starts loading the model. Progress and failures are reported through `state` and `detail`. */
  start(model: Model, contextTokens: number, reservedGb = 0, hasEyes = false): void {
    if (this.state === 'ready' || this.state === 'starting') return;
    this.model = model;
    this.hasEyes = hasEyes && model.vision !== undefined && !isLowSpec(loadSettings());
    this.contextTokens = contextTokens;
    this.reservedGb = reservedGb;
    this.launch(model, contextTokens, 0);
  }

  /** Changes when a start is given up while the app still looks where the model is. */
  private lookingFor?: symbol;

  /** Starts the engine. Each attempt after a failure uses less memory. */
  private launch(model: Model, contextTokens: number, attempt: number, goesOn = false): void {
    this.detail = undefined;
    this.isShortOfMemory = false;
    this.state = 'starting';
    const look = (this.lookingFor = Symbol('look'));
    void hardDiskOf(model.parts).then((hardDisk) => {
      if (this.lookingFor === look) this.launchFrom(hardDisk, model, contextTokens, attempt, goesOn);
    });
  }

  private launchFrom(hardDisk: string | undefined, model: Model, contextTokens: number, attempt: number, goesOn: boolean): void {
    this.lookingFor = undefined;
    try {
      this.current = this.spawnServer(model, contextTokens, attempt, hardDisk);
    } catch (error) {
      this.fail(errorText(error));
      return;
    }
    void this.waitUntilReady(this.current, goesOn);
  }

  /** Called when the process ended by itself. */
  private async recover(launch: Launch, model: Model, contextTokens: number, attempt: number): Promise<void> {
    if (launch.startsAgain) {
      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
      if (this.current === launch) this.launch(model, contextTokens, attempt, launch.isInterrupted);
      return;
    }
    // The other ways to load would read parts of the model from the drive later.
    const canRetry = this.state === 'starting' && !launch.isOnHardDisk && !model.fitsGpu && attempt + 1 < MEMORY_MODES.length;
    if (!canRetry) {
      this.fail(missingLibrary(launch.failure) ?? `The model server stopped: ${launch.failure}`);
      return;
    }
    console.warn(`Loading ${model.id} failed, trying again (${MEMORY_MODES[attempt + 1]} memory mode): ${launch.failure}`);
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    // The user may have stopped it or picked another model meanwhile.
    if (this.current === launch) this.launch(model, contextTokens, attempt + 1);
  }

  /** Whether it can look at pictures right now. The part for that is only loaded once somebody adds one. */
  hasEyes = false;

  /** How quickly it writes right now, if it does. */
  async live(): Promise<Live | undefined> {
    return this.state === 'ready' ? this.liveSpeed.read() : undefined;
  }

  /**
   * Asks the model something small next to the open conversation, such as what to suggest next. A model that shares the RAM has room for one
   * conversation only, and would read all of it again afterwards: 15 seconds for a short one, minutes for a long one. Putting it back takes one.
   */
  async aside<T>(question: () => Promise<T>): Promise<T> {
    if (this.state !== 'ready' || !this.model || (this.model.fitsGpu && this.model.hasGpu)) return question();
    const turn = this.asides.then(async () => {
      const isSaved = await this.conversation('save');
      try {
        return await question();
      } finally {
        if (isSaved) await this.conversation('restore');
      }
    });
    this.asides = turn.catch(() => undefined);
    return turn;
  }

  /** Saves the open conversation and stops the engine. */
  async stop(): Promise<void> {
    const launch = this.current;
    this.lookingFor = undefined;
    // Reading a long conversation again takes up to a minute, and restoring it about a second.
    if (launch && this.state === 'ready') await this.conversation('save');
    this.current = undefined;
    this.state = 'stopped';
    this.detail = undefined;
    launch?.child.kill();
    await launch?.closed;
  }

  /** Starts the program and watches it for errors and its end. */
  private spawnServer(model: Model, contextTokens: number, attempt: number, hardDisk?: string): Launch {
    const executable = llamaServerPath();
    if (!existsSync(executable)) throw new Error(`llama-server was not found at ${executable}`);

    // Processed prompts only fit the model that made them.
    const promptCache = path.join(DATA_DIR, 'prompt-cache', model.id);
    const savedState = path.join(DATA_DIR, 'saved-state', model.id);
    for (const dir of [promptCache, savedState]) mkdirSync(dir, { recursive: true });
    // Measured before the start, because the engine soon uses some of it.
    const freeGb = os.freemem() / GB;
    const { limitsPower, computer } = loadSettings();
    const limitGb = ramToLeave(os.totalmem() / GB, limitsPower);
    const isOnHardDisk = hardDisk !== undefined;
    const problem = hardDisk && whyNotFromHardDisk({ name: model.id, drive: hardDisk, sizeGb: model.sizeGb, fitsGpu: model.fitsGpu, gpuGb: model.hasGpu ? computer?.gpuGb ?? 0 : 0, hasExperts: model.hasExperts ?? false, freeGb, totalGb: os.totalmem() / GB, limitsPower });
    if (problem) throw new Error(problem);
    const plan: MemoryPlan = isOnHardDisk ? { memory: 'fast', pin: true } : planMemory({ id: model.id, sizeGb: model.sizeGb, hostGb: knownHostWeights(model.id), freeGb, limitGb });
    // Each attempt after a failure uses less memory.
    const memory = attempt === 0 || plan.memory === 'light' ? plan.memory : (MEMORY_MODES[attempt] ?? 'light');
    const lean = memory === 'fast' ? plan.lean : undefined;
    const gpuGb = computer?.gpuGb ?? 0;
    const args = launchArgs({
      promptCache,
      savedState,
      model: model.path,
      template: correctedTemplate(model.id, model.path),
      pin: attempt === 0 && plan.pin,
      isOnHardDisk,
      ...(lean ? { lean } : {}),
      vision: this.hasEyes ? model.vision : undefined,
      memory,
      fitsGpu: model.fitsGpu,
      // Only tested with CUDA. Macs do not need it, because their graphics chip reaches all of the memory.
      hasGpu: model.hasGpu && SYSTEM !== 'mac',
      isTight: fillsCard(model, gpuGb),
      cores: physicalCores(),
      processors: os.cpus().length,
      ramGb: readRam().totalGb,
      freeGb,
      lowSpec: isLowSpec(loadSettings()),
      predictsAhead: model.predictsAhead,
      alias: MODEL_ALIAS,
      port: this.port,
      contextTokens,
      reservedGb: this.reservedGb,
      limitsPower,
    });
    const cardBefore = model.hasGpu ? askNvidia().catch(() => undefined) : Promise.resolve(undefined);
    const child = spawn(executable, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      env: { ...withoutSecrets(process.env), LLAMA_API_KEY: this.apiKey },
    });
    rememberEngine(`llama-server${this.role}`, child.pid);
    giveWay(child.pid);
    let engineGb = 0;
    if (!model.fitsGpu && memory === 'light') this.isShortOfMemory = true;
    // Without a graphics card, the model is small enough, and every page of it is needed all the time.
    if (!model.fitsGpu && child.pid !== undefined && (memory === 'light' || model.hasGpu)) guardRam(child.pid, limitGb, memory === 'fast', (gb) => (engineGb = gb));
    const log = createWriteStream(path.join(DATA_DIR, `llama-server${this.role}.log`));
    let tail = '';
    const ended = new AbortController();
    let isMeasured = false;
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (data: Buffer) => {
        log.write(data);
        tail = (tail + data.toString()).slice(-4000);
        if (this.state === 'starting' && this.current === launch) launch.said = (launch.said + data.toString()).slice(0, STARTS_WITH);
        const tokensPerSecond = data.includes('eval time') ? speedIn(data.toString()) : undefined;
        // Agents that write at the same time share the speed, so that says nothing about one answer alone.
        if (tokensPerSecond) this.onSpeed?.(tokensPerSecond);
        if (tokensPerSecond) void this.liveSpeed.busy().then((others) => others === 0 && rememberSpeed(model.id, tokensPerSecond));
        if (this.current !== launch || this.state !== 'starting') return;
        const hostGb = hostWeightsIn(tail);
        if (hostGb === undefined || isMeasured) return;
        isMeasured = true;
        // All of it is in the RAM there, which says nothing about a start from an SSD.
        if (isOnHardDisk) return;
        // The engine only counts what is not on the graphics card, which would be too little for the next plan.
        if (lean?.layersInRam !== undefined) return;
        rememberHostWeights(model.id, hostGb);
        if (!SHORT_OF_MEMORY.test(tail)) return;
        if (attempt === 0 && shouldPin(hostGb, freeGb, limitGb)) {
          // Only the first time with a model, because the next start knows its size.
          launch.startsAgain = true;
          child.kill();
          return;
        }
        this.isShortOfMemory = true;
        // It only makes the first answer faster, so a failure is not a reason to stop.
        readAhead(model.parts, os.freemem(), ended.signal).catch(() => undefined);
      });
    }
    // From the SSD to the RAM in one go. Otherwise the first answer fetches it in small pieces, which took a minute.
    if (!model.fitsGpu && memory === 'light') readAhead(model.parts, Math.max(0, (freeGb - limitGb) * GB), ended.signal).catch(() => undefined);
    const launch: Launch = {
      child,
      isOnHardDisk,
      said: '',
      startedAt: Date.now(),
      cardBefore,
      limitsPower,
      closed: new Promise((resolve) => {
        child.once('error', (error) => {
          launch.failure = error.message;
          resolve();
        });
        // Unlike 'exit', 'close' fires after all output has been read.
        child.once('close', (code) => {
          ended.abort();
          const errors = tail.split('\n').filter((line) => /error|failed/i.test(line));
          launch.failure ??= errors.slice(-2).join('\n') || `exit code ${code}`;
          log.end();
          if (this.current === launch) void this.recover(launch, model, contextTokens, attempt);
          resolve();
        });
      }),
    };
    // From a hard disk, there is no way with less RAM, and what is loaded stays.
    if (!model.fitsGpu && memory === 'fast' && !isOnHardDisk) this.startAgainOnce(launch, () => os.freemem() / GB < limitGb, LOOKS_SHORT, `Less than ${limitGb} GB of RAM are free, so ${model.id} starts again with less.`);
    if (!model.fitsGpu && memory === 'light') {
      const startedAt = Date.now();
      const isRoomy = () => engineGb > 0 && Date.now() - startedAt > LEAST_BETWEEN_MS && planMemory({ id: model.id, sizeGb: model.sizeGb, hostGb: knownHostWeights(model.id), freeGb: os.freemem() / GB + engineGb, limitGb }).memory === 'fast';
      this.startAgainOnce(launch, isRoomy, LOOKS_ROOMY, `Enough RAM is free again, so ${model.id} starts again in the quicker way.`);
    }
    return launch;
  }

  /**
   * Starts the engine again between two answers, once `isDue` was true for so many looks in a row, with a plan for the RAM that is free then.
   * Other programs may have taken more, such as a browser with many new tabs, or given it back. The open conversation comes back with it.
   */
  private startAgainOnce(launch: Launch, isDue: () => boolean, looks: number, reason: string): void {
    let due = 0;
    let isLooking = false;
    const isReady = () => this.current === launch && this.state === 'ready';
    const look = async () => {
      if (!isReady()) return;
      due = isDue() ? due + 1 : 0;
      if (due < looks || (await this.liveSpeed.busy()) > 0) return;
      await this.conversation('save');
      if (!isReady()) return;
      console.warn(reason);
      launch.startsAgain = true;
      launch.isInterrupted = true;
      this.state = 'starting';
      launch.child.kill();
    };
    const timer = setInterval(() => {
      if (this.current !== launch || launch.startsAgain) {
        clearInterval(timer);
        return;
      }
      if (isLooking) return;
      isLooking = true;
      void look().finally(() => (isLooking = false));
    }, LOOK_MS);
    timer.unref();
  }

  /**
   * Brings back the last conversation, and has the model read the instructions that every chat starts with. In the middle of some work, that
   * would push the conversation out again, and the model had to read all of it once more: almost 3 minutes for 80,000 tokens. Returns true if
   * there was nothing to bring back.
   */
  async prepare(goesOn = false): Promise<boolean> {
    const wasRestored = await this.conversation('restore');
    const skip = this.skipWarmUp;
    // This only makes the first answer faster, so a failure is not a reason to stop.
    try {
      if ((!goesOn || !wasRestored) && !skip) {
        const warmed = await this.warmUp?.().then(() => true).catch(() => false);
        if (warmed !== false && this.sharesRam()) await this.conversation('save', this.namedFile('instructions'));
      }
    } finally {
      // A message that arrived while the instructions were read must not skip the next start as well.
      this.skipWarmUp = false;
    }
    return !wasRestored;
  }

  /** Puts back this chat, or the instructions every new chat starts with. A miss only means the model reads again. */
  async openChat(chatId: string, isNew: boolean): Promise<void> {
    if (this.state !== 'ready' || !this.sharesRam() || !CHAT_ID.test(chatId)) return;
    const chatFile = this.namedFile(`chat-${chatId}`);
    if (!isNew && this.savedExists(chatFile) && (await this.conversation('restore', chatFile))) return;
    const instructions = this.namedFile('instructions');
    if (this.savedExists(instructions)) await this.conversation('restore', instructions);
  }

  /** Keeps this chat so the next message, or a switch back to it, does not read it again. */
  async keepChat(chatId: string): Promise<void> {
    if (this.state !== 'ready' || !this.sharesRam() || !CHAT_ID.test(chatId)) return;
    const name = this.namedFile(`chat-${chatId}`);
    await this.conversation('save', name);
    await this.trimSaved(name);
  }

  /** Waits until the model is loaded, brings back the last conversation, and prepares the instructions. */
  /** Says where the model lies now. The engine's own log knows it best. */
  private async tellPlace({ startedAt, cardBefore, said, limitsPower }: Launch): Promise<void> {
    const { model, contextTokens } = this;
    if (!model || !contextTokens || !this.onLoaded) return;
    const seconds = (Date.now() - startedAt) / 1000;
    const before = await cardBefore, after = before && (await askNvidia().catch(() => undefined));
    this.onLoaded({ modelId: model.id, seconds, contextTokens, limitsPower, ...placeOf(said, model, before && after && { before: before.usedMb, after: after.usedMb }, knownHostWeights(model.id)) });
  }

  private async waitUntilReady(launch: Launch, goesOn: boolean): Promise<void> {
    const deadline = Date.now() + START_TIMEOUT_MS;
    // A stop or a crash replaces `current`, which ends the wait.
    while (this.current === launch) {
      if (await this.healthy()) {
        // Without it, agents use the engine directly and only read more.
        if (isLowSpec(loadSettings())) this.shortUrl ??= await openShortForm(this.url).catch(() => undefined);
        const isNew = await this.prepare(goesOn);
        // From now on, the instructions are not lost if the app is closed the hard way.
        if (isNew && this.current === launch) await this.conversation('save');
        if (this.current === launch && !launch.failure) {
          this.state = 'ready';
          void this.tellPlace(launch);
        }
        return;
      }
      if (Date.now() > deadline) {
        this.fail('The model took more than 5 minutes to load');
        launch.child.kill();
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  /** The saved conversation belongs to one cache format. Qwen 4 now stores it in half the space. */
  private stateFile(): string {
    return this.namedFile(STATE_FILE);
  }

  private namedFile(base: string): string {
    const model = this.model;
    if (!model?.path) return base;
    return `${base}-${cacheTypeOf(model.path, model.fitsGpu, model.hasGpu && SYSTEM !== 'mac')}`;
  }

  private savedDir(): string | undefined {
    return this.model ? path.join(DATA_DIR, 'saved-state', this.model.id) : undefined;
  }

  private savedExists(filename: string): boolean {
    const dir = this.savedDir();
    return dir !== undefined && existsSync(path.join(dir, filename));
  }

  /**
   * Saves the conversation in the model's memory to disk, or puts it back. Returns false if that did not work,
   * for example because nothing was saved yet. The model then reads everything again, which is only slower.
   */
  private async conversation(action: 'save' | 'restore', filename = this.stateFile()): Promise<boolean> {
    // Older saves used one name for every format. Try the matching file first, then that older one.
    const names = action === 'restore' && filename === this.stateFile() ? [filename, STATE_FILE] : [filename];
    const found = action === 'restore' && filename === this.stateFile() ? names.filter((name) => this.savedExists(name)) : names;
    for (const name of found.length > 0 ? found : names) {
      try {
        const response = await fetch(`${this.url}/slots/0?action=${action}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${this.apiKey}` },
          body: JSON.stringify({ filename: name }),
          signal: AbortSignal.timeout(STATE_TIMEOUT_MS),
        });
        if (response.ok) return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  /** Drops the oldest saved chats once they take more than the limit. The instructions and the last conversation stay. */
  private async trimSaved(keep?: string): Promise<void> {
    const dir = this.savedDir();
    if (!dir) return;
    const names = await readdir(dir).catch(() => []);
    const files = await Promise.all(names.map(async (name) => ({ name, info: await stat(path.join(dir, name)).catch(() => undefined) })));
    let total = files.reduce((sum, file) => sum + (file.info?.size ?? 0), 0);
    const chats = files.filter((file) => file.name.startsWith('chat-') && file.name !== keep && file.info).sort((a, b) => (a.info?.mtimeMs ?? 0) - (b.info?.mtimeMs ?? 0));
    for (const file of chats) {
      if (total <= SAVED_LIMIT) return;
      await rm(path.join(dir, file.name), { force: true });
      total -= file.info?.size ?? 0;
    }
  }

  private fail(detail: string): void {
    this.current = undefined;
    this.state = 'error';
    this.detail = detail;
  }

  /** Whether the engine answers and has loaded its model. */
  private async healthy(): Promise<boolean> {
    try {
      const response = await fetch(`${this.url}/health`, { signal: AbortSignal.timeout(2000) });
      return response.ok;
    } catch {
      return false;
    }
  }
}
