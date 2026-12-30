import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createWriteStream, mkdirSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import type { MediaSettings } from '../../shared/media.js';
import type { ModelState } from '../../shared/types.js';
import { DATA_DIR, MEDIA_PORT, loadSettings, mediaServerPath } from '../config.js';
import { hardDiskOf } from '../driveKinds.js';
import { whyNotFromHardDisk } from '../hardDisk.js';
import { withoutSecrets } from '../env.js';
import { rememberEngine } from '../oldEngines.js';
import { giveWay } from '../giveWay.js';
import { fitInto } from './video.js';
import { familyOf, kindOf, mediaRequest, modelArgs, nameOf, partsOf, type MediaModel } from './mediaModels.js';

const START_TIMEOUT_MS = 5 * 60_000;
const POLL_MS = 500;
const GB = 1024 ** 3;

const jobSchema = z.object({
  status: z.enum(['queued', 'generating', 'completed', 'failed', 'cancelled']),
  progress: z.object({ stage: z.string(), completed: z.number().nullish(), total: z.number().nullish() }).nullish(),
  error: z.object({ message: z.string() }).nullish(),
  result: z.object({ b64_json: z.string().nullish(), images: z.array(z.object({ b64_json: z.string() })).nullish() }).nullish(),
});
type Job = z.infer<typeof jobSchema>;

export interface Progress {
  text: string;
  /** From 0 to 1, when known. */
  share?: number;
}

const STAGES: Record<string, string> = {
  conditioning: 'Reading your description',
  sampling: 'Drawing',
  vae_decode: 'Finishing the details',
  audio_decode: 'Finishing the sound',
  encoding: 'Saving',
};

/** The progress of a job in words and as a share between 0 and 1. */
export function describeProgress({ progress }: Pick<Job, 'progress'>): Progress {
  const text = STAGES[progress?.stage ?? ''] ?? 'Preparing';
  if (progress?.stage !== 'sampling' || !progress.total) return { text };
  const done = progress.completed ?? 0;
  return { text: `${text}, step ${Math.min(done + 1, progress.total)} of ${progress.total}`, share: done / progress.total };
}

/** Owns the stable-diffusion.cpp process, which makes pictures or videos. */
export class MediaServer {
  state: ModelState = 'stopped';
  detail?: string;
  model?: MediaModel;
  private readonly url = `http://127.0.0.1:${MEDIA_PORT}`;
  private readonly apiKey = randomBytes(24).toString('hex');
  private child?: ChildProcess;
  private closed: Promise<void> = Promise.resolve();

  /** Starts the engine with a model. */
  start(model: MediaModel): void {
    if (this.state === 'ready' || this.state === 'starting') return;
    this.model = model;
    this.state = 'starting';
    this.detail = undefined;
    const look = (this.lookingFor = Symbol('look'));
    const files = partsOf(model);
    void hardDiskOf(files).then((hardDisk) => {
      if (this.lookingFor !== look) return;
      this.lookingFor = undefined;
      const problem = hardDisk && this.whyNot(model, files, hardDisk);
      if (problem) this.fail(problem);
      else this.launch(model, hardDisk !== undefined);
    });
  }

  /** Changes when a start is given up while the app still looks where the model is. */
  private lookingFor?: symbol;

  /** All parts wait in the RAM until it is their turn on the graphics card, so all of them have to fit there. */
  private whyNot(model: MediaModel, files: string[], drive: string): string | undefined {
    const sizeGb = files.reduce((sum, file) => sum + (statSync(file, { throwIfNoEntry: false })?.size ?? 0), 0) / GB;
    return whyNotFromHardDisk({ name: nameOf(model), drive, sizeGb, gpuGb: loadSettings().computer?.gpuGb ?? 0, hasExperts: true, freeGb: os.freemem() / GB, totalGb: os.totalmem() / GB, limitsPower: loadSettings().limitsPower });
  }

  private launch(model: MediaModel, isOnHardDisk: boolean): void {
    const outputs = path.join(DATA_DIR, 'media-output');
    mkdirSync(outputs, { recursive: true });
    // In a file, because other programs can see command lines.
    const keyFile = path.join(DATA_DIR, 'media-key');
    writeFileSync(keyFile, this.apiKey);
    const executable = mediaServerPath();
    const child = spawn(
      executable,
      [
        ...modelArgs(model, isOnHardDisk),
        '--listen-port', String(MEDIA_PORT),
        '--api-key-file', keyFile,
        '--output-dir', outputs,
        '--eager-load',
      ],
      { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, cwd: path.dirname(executable), env: withoutSecrets(process.env) },
    );
    this.child = child;
    rememberEngine('sd-server', child.pid);
    giveWay(child.pid);
    const log = createWriteStream(path.join(DATA_DIR, 'media-server.log'));
    let tail = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (data: Buffer) => {
        log.write(data);
        tail = (tail + data.toString()).slice(-4000);
      });
    }
    this.closed = new Promise((resolve) => {
      child.once('error', (error) => {
        if (this.child === child) this.fail(error.message);
        resolve();
      });
      child.once('close', (code) => {
        log.end();
        const errors = tail.split('\n').filter((line) => /error|failed/i.test(line));
        if (this.child === child) this.fail(errors.slice(-2).join('\n') || `The engine stopped with code ${code}`);
        resolve();
      });
    });
    void this.waitUntilReady(child);
  }

  /** Asked again after waiting, because the state may have changed meanwhile. */
  private isRunning(): boolean {
    return this.state === 'ready';
  }

  async stop(): Promise<void> {
    const { child, closed } = this;
    this.child = undefined;
    this.lookingFor = undefined;
    this.state = 'stopped';
    this.detail = undefined;
    child?.kill();
    await closed;
  }

  /** The picture that it starts with has to have the shape of the result, or the engine cuts off what is too much. */
  private async fitted(request: Record<string, unknown>, first: Buffer | undefined, signal: AbortSignal): Promise<Record<string, unknown>> {
    if (!first || !('init_image' in request)) return request;
    return { ...request, init_image: (await fitInto(first, Number(request.width), Number(request.height), signal)).toString('base64') };
  }

  /** Makes one picture or video and returns the file. */
  async create(prompt: string, settings: MediaSettings, onProgress: (p: Progress) => void, signal: AbortSignal, references: Buffer[] = [], strength?: number): Promise<Buffer> {
    const { model } = this;
    if (!model || this.state !== 'ready') throw new Error('The engine is not running');
    const submitted = await this.request('POST', kindOf(familyOf(model)) === 'image' ? '/sdcpp/v1/img_gen' : '/sdcpp/v1/vid_gen', await this.fitted(mediaRequest(model, prompt, settings, references, strength), references[0], signal));
    const { id } = z.object({ id: z.string() }).parse(submitted);
    const cancel = () => void this.request('POST', `/sdcpp/v1/jobs/${id}/cancel`).catch(() => undefined);
    signal.addEventListener('abort', cancel, { once: true });
    try {
      const job = await this.follow(id, onProgress, signal);
      const data = job.result?.b64_json ?? job.result?.images?.[0]?.b64_json;
      if (job.status !== 'completed' || !data) throw new Error(job.error?.message ?? 'The engine returned nothing');
      return Buffer.from(data, 'base64');
    } catch (error) {
      // After a crash the connection breaks first, and the reason follows when the process has ended.
      if (!signal.aborted) await Promise.race([this.closed, new Promise((resolve) => setTimeout(resolve, 1000))]);
      throw this.isRunning() ? error : new Error(this.detail ?? 'The engine was stopped');
    } finally {
      signal.removeEventListener('abort', cancel);
    }
  }

  /** Asks for the progress of a job until it is finished. */
  private async follow(id: string, onProgress: (p: Progress) => void, signal: AbortSignal): Promise<Job> {
    let shown = '';
    for (;;) {
      signal.throwIfAborted();
      if (this.state !== 'ready') throw new Error(this.detail ?? 'The engine stopped');
      const job = jobSchema.parse(await this.request('GET', `/sdcpp/v1/jobs/${id}`));
      if (job.status !== 'queued' && job.status !== 'generating') return job;
      const progress = describeProgress(job);
      if (progress.text !== shown) onProgress(progress);
      shown = progress.text;
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  }

  /** Calls the engine and turns its errors into readable ones. */
  private async request(method: string, route: string, body?: unknown): Promise<unknown> {
    const response = await fetch(this.url + route, {
      method,
      headers: { authorization: `Bearer ${this.apiKey}`, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new Error(`The engine refused the request (${response.status}): ${(await response.text()).slice(0, 300)}`);
    return response.json();
  }

  /** Waits until the engine has loaded its model. */
  private async waitUntilReady(child: ChildProcess): Promise<void> {
    const deadline = Date.now() + START_TIMEOUT_MS;
    // A stop or a crash replaces `child`, which ends the wait.
    while (this.child === child) {
      const isUp = await this.request('GET', '/sdcpp/v1/capabilities').then(() => true, () => false);
      if (this.child !== child) return;
      if (isUp) {
        this.state = 'ready';
        return;
      }
      if (Date.now() > deadline) {
        this.fail('The engine took more than 5 minutes to load');
        child.kill();
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  }

  private fail(detail: string): void {
    this.child = undefined;
    this.state = 'error';
    this.detail = detail;
  }
}
