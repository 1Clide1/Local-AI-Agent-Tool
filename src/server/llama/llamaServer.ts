import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ModelState } from '../../shared/types.js';
import { DATA_DIR, LLAMA_PORT, MODEL_ALIAS, llamaServerPath, loadSettings } from '../config.js';
import { launchArgs, type MemoryMode } from './args.js';
import { correctedTemplate } from './chatTemplate.js';
import { freeLimit } from '../../shared/load.js';
import { hostWeightsIn, knownHostWeights, mustStayLight, rememberHostWeights, shouldPin } from './hostWeights.js';
import { readAhead } from './readAhead.js';
import { LiveSpeed, type Live } from './liveSpeed.js';
import { rememberSpeed, speedIn } from './speeds.js';
import { guardRam } from './ramGuard.js';
import { rememberEngine } from '../oldEngines.js';
import { SYSTEM } from '../platform.js';
import { physicalCores, readRam } from './hardware.js';
import type { Model } from './models.js';
import { errorText } from '../../shared/errors.js';

const START_TIMEOUT_MS = 5 * 60_000;

/**
 * Tried in turn while a big model fails to load. The first failure is often Windows refusing memory
 * while it enlarges its page file, so the same mode usually works the second time.
 */
const MEMORY_MODES: MemoryMode[] = ['fast', 'fast', 'light'];
const RETRY_DELAY_MS = 3000;
const GB = 1024 ** 3;
const STATE_FILE = 'last-conversation';
const STATE_TIMEOUT_MS = 20_000;

/** One llama-server process and how it ended, if it has. */
interface Launch {
  child: ChildProcess;
  closed: Promise<void>;
  failure?: string;
  /** Ended on purpose, to start again with the model locked in RAM. */
  startsAgain?: boolean;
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
  private current?: Launch;
  private readonly liveSpeed = new LiveSpeed(async () => {
    const response = await fetch(`${this.url}/slots`, { headers: { authorization: `Bearer ${this.apiKey}` }, signal: AbortSignal.timeout(1_000) });
    return response.json();
  });
  private reservedGb = 0;

  /** `role` tells the files of a second engine apart from those of the first. */
  constructor(private readonly port = LLAMA_PORT, private readonly role = '') {
    this.url = `http://127.0.0.1:${port}`;
  }

  /** Starts loading the model. Progress and failures are reported through `state` and `detail`. */
  start(model: Model, contextTokens: number, reservedGb = 0, hasEyes = false): void {
    if (this.state === 'ready' || this.state === 'starting') return;
    this.model = model;
    this.hasEyes = hasEyes && model.vision !== undefined;
    this.contextTokens = contextTokens;
    this.reservedGb = reservedGb;
    this.launch(model, contextTokens, 0);
  }

  /** Starts the engine. Each attempt after a failure uses less memory. */
  private launch(model: Model, contextTokens: number, attempt: number): void {
    this.detail = undefined;
    this.isShortOfMemory = false;
    try {
      this.current = this.spawnServer(model, contextTokens, attempt);
    } catch (error) {
      this.fail(errorText(error));
      return;
    }
    this.state = 'starting';
    void this.waitUntilReady(this.current);
  }

  /** Called when the process ended by itself. */
  private async recover(launch: Launch, model: Model, contextTokens: number, attempt: number): Promise<void> {
    if (launch.startsAgain) {
      this.launch(model, contextTokens, attempt);
      return;
    }
    const canRetry = this.state === 'starting' && !model.fitsGpu && attempt + 1 < MEMORY_MODES.length;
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

  /** Saves the open conversation and stops the engine. */
  async stop(): Promise<void> {
    const launch = this.current;
    // Reading a long conversation again takes up to a minute, and restoring it about a second.
    if (launch && this.state === 'ready') await this.conversation('save');
    this.current = undefined;
    this.state = 'stopped';
    this.detail = undefined;
    launch?.child.kill();
    await launch?.closed;
  }

  /** Starts the program and watches it for errors and its end. */
  private spawnServer(model: Model, contextTokens: number, attempt: number): Launch {
    const executable = llamaServerPath();
    if (!existsSync(executable)) throw new Error(`llama-server was not found at ${executable}`);

    // Processed prompts only fit the model that made them.
    const promptCache = path.join(DATA_DIR, 'prompt-cache', model.id);
    const savedState = path.join(DATA_DIR, 'saved-state', model.id);
    for (const dir of [promptCache, savedState]) mkdirSync(dir, { recursive: true });
    // Measured before the start, because the engine soon uses some of it.
    const freeGb = os.freemem() / GB;
    const limitGb = freeLimit(os.totalmem() / GB);
    const memory = mustStayLight(knownHostWeights(model.id), model.sizeGb, freeGb, limitGb) ? 'light' : (MEMORY_MODES[attempt] ?? 'light');
    const args = launchArgs({
      promptCache,
      savedState,
      model: model.path,
      template: correctedTemplate(model.id, model.path),
      pin: attempt === 0 && shouldPin(knownHostWeights(model.id), freeGb, limitGb),
      vision: this.hasEyes ? model.vision : undefined,
      memory,
      fitsGpu: model.fitsGpu,
      // Only tested with CUDA. Macs do not need it, because their graphics chip reaches all of the memory.
      hasGpu: model.hasGpu && SYSTEM !== 'mac',
      gpuGb: loadSettings().computer?.gpuGb ?? 0,
      cores: physicalCores(),
      ramGb: readRam().totalGb,
      predictsAhead: model.predictsAhead,
      alias: MODEL_ALIAS,
      port: this.port,
      contextTokens,
      reservedGb: this.reservedGb,
    });
    const child = spawn(executable, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      env: { ...process.env, LLAMA_API_KEY: this.apiKey },
    });
    rememberEngine(`llama-server${this.role}`, child.pid);
    if (!model.fitsGpu && memory === 'light' && child.pid !== undefined) guardRam(child.pid, limitGb);
    const log = createWriteStream(path.join(DATA_DIR, `llama-server${this.role}.log`));
    let tail = '';
    const ended = new AbortController();
    let isMeasured = false;
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (data: Buffer) => {
        log.write(data);
        tail = (tail + data.toString()).slice(-4000);
        const tokensPerSecond = data.includes('eval time') ? speedIn(data.toString()) : undefined;
        // Agents that write at the same time share the speed, so that says nothing about one answer alone.
        if (tokensPerSecond) void this.liveSpeed.busy().then((others) => others === 0 && rememberSpeed(model.id, tokensPerSecond));
        if (this.current !== launch || this.state !== 'starting') return;
        const hostGb = hostWeightsIn(tail);
        if (hostGb === undefined || isMeasured) return;
        isMeasured = true;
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
    const launch: Launch = {
      child,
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
    return launch;
  }

  /** Waits until the model is loaded, brings back the last conversation, and prepares the instructions. */
  private async waitUntilReady(launch: Launch): Promise<void> {
    const deadline = Date.now() + START_TIMEOUT_MS;
    // A stop or a crash replaces `current`, which ends the wait.
    while (this.current === launch) {
      if (await this.healthy()) {
        const wasRestored = await this.conversation('restore');
        // This only makes the first answer faster, so a failure is not a reason to stop.
        await this.warmUp?.().catch(() => undefined);
        // From now on, the instructions are not lost if the app is closed the hard way.
        if (!wasRestored && this.current === launch) await this.conversation('save');
        if (this.current === launch && !launch.failure) this.state = 'ready';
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

  /**
   * Saves the conversation in the model's memory to disk, or puts it back. Returns false if that did not work,
   * for example because nothing was saved yet. The model then reads everything again, which is only slower.
   */
  private async conversation(action: 'save' | 'restore'): Promise<boolean> {
    try {
      const response = await fetch(`${this.url}/slots/0?action=${action}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({ filename: STATE_FILE }),
        signal: AbortSignal.timeout(STATE_TIMEOUT_MS),
      });
      return response.ok;
    } catch {
      return false;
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
