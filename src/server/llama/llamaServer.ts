import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import path from 'node:path';
import type { ModelState } from '../../shared/types.js';
import { DATA_DIR, LLAMA_PORT, MODEL_ALIAS, llamaServerPath, loadSettings, modelPath, visionPath } from '../config.js';
import { launchArgs } from './args.js';

const START_TIMEOUT_MS = 5 * 60_000;

/** Owns the llama-server process. */
export class LlamaServer {
  readonly url = `http://127.0.0.1:${LLAMA_PORT}`;
  /** Stops other programs and web pages from using the model server. */
  readonly apiKey = randomBytes(24).toString('hex');
  state: ModelState = 'stopped';
  detail?: string;
  private child?: ChildProcess;
  private starting?: Promise<void>;

  start(): Promise<void> {
    if (this.state === 'ready') return Promise.resolve();
    this.starting ??= this.launch().finally(() => (this.starting = undefined));
    return this.starting;
  }

  async stop(): Promise<void> {
    const child = this.child;
    this.child = undefined;
    this.state = 'stopped';
    this.detail = undefined;
    if (!child || child.exitCode !== null) return;
    const exited = new Promise((resolve) => child.once('exit', resolve));
    child.kill();
    await exited;
  }

  private async launch(): Promise<void> {
    try {
      const executable = llamaServerPath();
      const model = modelPath();
      if (!existsSync(executable)) throw new Error(`llama-server was not found at ${executable}`);
      if (!model || !existsSync(model)) throw new Error('No Qwen4 model file was found in the models folder');
      this.state = 'starting';
      this.detail = undefined;

      const args = launchArgs({
        model,
        vision: visionPath(),
        alias: MODEL_ALIAS,
        port: LLAMA_PORT,
        settings: loadSettings(),
      });
      const child = spawn(executable, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        env: { ...process.env, LLAMA_API_KEY: this.apiKey },
      });
      this.child = child;
      const log = createWriteStream(path.join(DATA_DIR, 'llama-server.log'));
      let tail = '';
      for (const stream of [child.stdout, child.stderr]) {
        stream.on('data', (data: Buffer) => {
          log.write(data);
          tail = (tail + data.toString()).slice(-4000);
        });
      }
      let failure: string | undefined;
      child.once('error', (error) => (failure = error.message));
      child.once('exit', (code) => {
        failure = tail.split('\n').filter((l) => /error|failed/i.test(l)).slice(-2).join('\n') || `exit code ${code}`;
        log.end();
        if (this.child === child && this.state === 'ready') {
          this.state = 'error';
          this.detail = `The model server stopped: ${failure}`;
        }
      });

      const deadline = Date.now() + START_TIMEOUT_MS;
      while (!(await this.healthy())) {
        if (failure) throw new Error(failure);
        if (this.child !== child) throw new Error('Stopped');
        if (Date.now() > deadline) {
          child.kill();
          throw new Error('The model took more than 5 minutes to load');
        }
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      this.state = 'ready';
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message !== 'Stopped') {
        this.state = 'error';
        this.detail = message;
      }
      throw error;
    }
  }

  private async healthy(): Promise<boolean> {
    try {
      const response = await fetch(`${this.url}/health`, { signal: AbortSignal.timeout(2000) });
      return response.ok;
    } catch {
      return false;
    }
  }
}
