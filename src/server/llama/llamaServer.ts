import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import type { ModelState } from '../../shared/types.js';
import { DATA_DIR, LLAMA_PORT, MODEL_ALIAS, llamaServerPath } from '../config.js';
import { launchArgs, type MemoryMode } from './args.js';
import { rememberEngine } from '../oldEngines.js';
import { SYSTEM } from '../platform.js';
import { physicalCores, readRam } from './hardware.js';
import type { Model } from './models.js';

const START_TIMEOUT_MS = 5 * 60_000;

/**
 * Tried in turn while a big model fails to load. The first failure is often Windows refusing memory
 * while it enlarges its page file, so the same mode usually works the second time.
 */
const MEMORY_MODES: MemoryMode[] = ['fast', 'fast', 'light'];
const RETRY_DELAY_MS = 3000;
const STATE_FILE = 'last-conversation';
const STATE_TIMEOUT_MS = 20_000;

/** One llama-server process and how it ended, if it has. */
interface Launch {
  child: ChildProcess;
  closed: Promise<void>;
  failure?: string;
}

/** Owns the llama-server process. */
export class LlamaServer {
  readonly url = `http://127.0.0.1:${LLAMA_PORT}`;
  /** Stops other programs and web pages from using the model server. */
  readonly apiKey = randomBytes(24).toString('hex');
  state: ModelState = 'stopped';
  detail?: string;
  model?: Model;
  contextTokens?: number;
  /** Runs once the server answers and before it counts as ready. */
  warmUp?: () => Promise<void>;
  private current?: Launch;

  /** Starts loading the model. Progress and failures are reported through `state` and `detail`. */
  start(model: Model, contextTokens: number): void {
    if (this.state === 'ready' || this.state === 'starting') return;
    this.model = model;
    this.contextTokens = contextTokens;
    this.launch(model, contextTokens, 0);
  }

  /** Starts the engine. Each attempt after a failure uses less memory. */
  private launch(model: Model, contextTokens: number, attempt: number): void {
    this.detail = undefined;
    try {
      this.current = this.spawnServer(model, contextTokens, attempt);
    } catch (error) {
      return this.fail(error instanceof Error ? error.message : String(error));
    }
    this.state = 'starting';
    void this.waitUntilReady(this.current);
  }

  /** Called when the process ended by itself. */
  private async recover(launch: Launch, model: Model, contextTokens: number, attempt: number): Promise<void> {
    const canRetry = this.state === 'starting' && !model.fitsGpu && attempt + 1 < MEMORY_MODES.length;
    if (!canRetry) return this.fail(`The model server stopped: ${launch.failure}`);
    console.warn(`Loading ${model.id} failed, trying again (${MEMORY_MODES[attempt + 1]} memory mode): ${launch.failure}`);
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    // The user may have stopped it or picked another model meanwhile.
    if (this.current === launch) this.launch(model, contextTokens, attempt + 1);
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
    const args = launchArgs({
      promptCache,
      savedState,
      model: model.path,
      vision: model.vision,
      memory: MEMORY_MODES[attempt]!,
      fitsGpu: model.fitsGpu,
      // Only tested with CUDA. Macs do not need it, because their graphics chip reaches all of the memory.
      hasGpu: model.hasGpu && SYSTEM !== 'mac',
      cores: physicalCores(),
      ramGb: readRam().totalGb,
      predictsAhead: model.predictsAhead,
      alias: MODEL_ALIAS,
      port: LLAMA_PORT,
      contextTokens,
    });
    const child = spawn(executable, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      env: { ...process.env, LLAMA_API_KEY: this.apiKey },
    });
    rememberEngine('llama-server', child.pid);
    const log = createWriteStream(path.join(DATA_DIR, 'llama-server.log'));
    let tail = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (data: Buffer) => {
        log.write(data);
        tail = (tail + data.toString()).slice(-4000);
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
