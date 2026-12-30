import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { ModelTestStatus } from '../../shared/reliability.js';
import type { UserPrompt } from '../../shared/types.js';
import { errorText } from '../../shared/errors.js';
import { JOBS, type Job, type JobEnd } from './jobs.js';

/** What a test needs from the app. It works through the same parts as the real work of the user. */
export interface Bench {
  /** Loads the model, and waits until it can answer. */
  load: (modelId: string, signal: AbortSignal) => Promise<void>;
  /** Has the model do one job in a folder of its own. */
  work: (job: Job, folder: string, signal: AbortSignal) => Promise<Omit<JobEnd, 'folder'>>;
  save: (result: { modelId: string; job: string; isRight: boolean; seconds: number }) => void;
}

/**
 * How a test answers the questions of a model. Nobody is there who could decide, so everything critical is a no, such as deleting.
 * Installing packages in the folder of the test is allowed, because a full-stack job needs them. Only a file in the folder of the test
 * may be replaced, because the model has made it or the job is about it.
 */
export function answerTo({ title, options, warning }: Pick<UserPrompt, 'title' | 'options' | 'warning'>): { value: string; isRefused: boolean } {
  const values = options.map(({ value }) => value);
  const no = values.find((value) => value === 'deny' || value === 'no') ?? values.at(-1) ?? '';
  if (warning !== undefined && title !== 'Replace a file?' && !/installs or downloads programs/i.test(warning)) return { value: no, isRefused: true };
  return { value: ['grant', 'allow', 'yes', 'decide'].find((value) => values.includes(value)) ?? no, isRefused: false };
}

/** Gives a model the same small jobs as every other one, and keeps what came out. One test at a time. */
export class ModelTest {
  private stopping?: AbortController;
  status?: ModelTestStatus;

  constructor(private readonly bench: Bench, private readonly base: string, private readonly jobs = JOBS, private readonly keep?: string) {}

  get isRunning(): boolean {
    return this.stopping !== undefined;
  }

  stop(): void {
    this.stopping?.abort();
  }

  /** Works through all jobs. Without agents on this computer, only those of the chat. */
  async start(modelId: string, hasAgents: boolean, jobs = this.jobs): Promise<void> {
    if (this.isRunning) throw new Error('A model is being tested already');
    jobs = jobs.filter(({ section }) => section === 'chat' || hasAgents);
    const stopping = new AbortController();
    const { signal } = stopping;
    this.stopping = stopping;
    const status: ModelTestStatus = { modelId, title: 'Loading the model', done: 0, of: jobs.length, right: 0, isRunning: true };
    this.status = status;
    try {
      await this.bench.load(modelId, signal);
      for (const job of jobs) {
        signal.throwIfAborted();
        this.status = Object.assign(status, { title: job.title });
        const startedAt = Date.now();
        const isRight = await this.tryJob(job, signal, modelId);
        // A job that the user stopped says nothing about the model.
        signal.throwIfAborted();
        this.bench.save({ modelId, job: job.id, isRight, seconds: Math.round((Date.now() - startedAt) / 1000) });
        status.done++;
        if (isRight) status.right++;
        else (status.wrong ??= []).push(job.title);
      }
    } catch (error) {
      if (!signal.aborted) status.problem = errorText(error);
    } finally {
      status.isRunning = false;
      this.stopping = undefined;
    }
  }

  private async tryJob(job: Job, stop: AbortSignal, modelId: string): Promise<boolean> {
    const folder = path.join(this.base, `model-test-${randomUUID()}`);
    const signal = AbortSignal.any([stop, AbortSignal.timeout(job.minutes * 60_000)]);
    await mkdir(folder, { recursive: true });
    try {
      for (const [name, text] of Object.entries(job.files ?? {})) await writeFile(path.join(folder, name), text);
      const end = await this.bench.work(job, folder, signal);
      const isRight = await job.isRight({ folder, ...end });
      if (this.keep && job.id === 'pacman') {
        const kept = path.join(this.keep, modelId.replace(/[^\w.-]+/g, '_'));
        await rm(kept, { recursive: true, force: true }).catch(() => undefined);
        await cp(folder, kept, { recursive: true }).catch(() => undefined);
        await writeFile(path.join(kept, 'result.json'), JSON.stringify({ modelId, isRight, said: end.said, refused: end.refused, hasAsked: end.hasAsked }, null, 2)).catch(() => undefined);
      }
      return isRight;
    } catch (error) {
      if (!stop.aborted) console.warn(`The test "${job.title}" ended early:`, errorText(error));
      return false;
    } finally {
      // A program of the model may still use it for a moment.
      await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }).catch(() => undefined);
    }
  }
}
