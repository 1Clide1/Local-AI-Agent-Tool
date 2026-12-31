import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { ModelTestStatus } from '../../shared/reliability.js';
import type { UserPrompt } from '../../shared/types.js';
import { errorText } from '../../shared/errors.js';
import { isInside } from '../agent/guardrails.js';
import { JOBS, type Job, type JobEnd } from './jobs.js';

/** What a test needs from the app. It works through the same parts as the real work of the user. */
export interface Bench {
  /** Loads the model, and waits until it can answer. */
  load: (modelId: string, signal: AbortSignal) => Promise<void>;
  /** Has the model do one job in a folder of its own. */
  work: (job: Job, folder: string, signal: AbortSignal) => Promise<Omit<JobEnd, 'folder'>>;
  save: (result: { modelId: string; job: string; isRight: boolean; seconds: number }) => void;
}

/** A package from npm by its name, or a harmless option. An address, a folder or --global could bring in anything, or change the computer. */
const PACKAGE = /^(?:--?(?:save|save-dev|save-exact|no-audit|no-fund|no-save|silent|legacy-peer-deps|D|S|E)|(?:@[a-z\d][\w.-]*\/)?[a-z\d][\w.-]*(?:@[\w.^~-]+)?)$/i;

/** The command in the text of a question. Another line of the command itself must not hide behind the name of a field. */
const FIELD = String.raw`(?:description|timeout|run_in_background): [^;&|$<>\x60\n]*`;
const COMMAND = new RegExp(String.raw`^(?:${FIELD}\n)*command: (.*)(?:\n${FIELD})*$`);

/** Whether a command does nothing but install packages from npm in the folder of the test, and maybe run the scripts of the project afterwards. */
export function onlyInstalls(command: string, folder: string): boolean {
  // A new line starts another command.
  if (/[\r\n]/.test(command)) return false;
  let place = path.resolve(folder);
  let installs = false;
  for (const step of command.trim().replace(/(?:\s+2>&1)?(?:\s*\|\s*(?:tail|head)\s+-(?:n\s*)?\d+)?$/, '').split('&&').map((part) => part.trim())) {
    const [, quoted, plain] = /^cd\s+(?:"([^"$`]+)"|([\w./\\:-]+))$/.exec(step) ?? [];
    const to = quoted ?? plain;
    const [program, what = '', ...rest] = step.split(/\s+/);
    if (to !== undefined) {
      place = path.resolve(place, to);
      if (!isInside(folder, place)) return false;
    } else if (program === 'npm' && ['install', 'i', 'add', 'ci'].includes(what) && rest.every((word) => PACKAGE.test(word))) installs = true;
    else if (!/^npm (?:test|run [\w:-]+)$/.test(step)) return false;
  }
  return installs;
}

/**
 * How a test answers the questions of a model. Nobody is there who could decide, so everything critical is a no, such as deleting.
 * Only the long coding session may install packages from npm, in its own folder, because its job needs them. Only a file in the folder of
 * the test may be replaced, because the model has made it or the job is about it.
 */
export function answerTo({ title, body, options, warning }: Pick<UserPrompt, 'title' | 'body' | 'options' | 'warning'>, installsIn?: string): { value: string; isRefused: boolean } {
  const values = options.map(({ value }) => value);
  const no = values.find((value) => value === 'deny' || value === 'no') ?? values.at(-1) ?? '';
  const command = COMMAND.exec(body)?.[1];
  const mayInstall = installsIn !== undefined && command !== undefined && onlyInstalls(command, installsIn);
  if (warning !== undefined && title !== 'Replace a file?' && !mayInstall) return { value: no, isRefused: true };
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
  start(modelId: string, hasAgents: boolean, jobs = this.jobs): Promise<void> {
    return this.startEach([modelId], hasAgents, jobs);
  }

  /** Tests one model after another. A stop ends all of them, not only the one that is being tested. */
  async startEach(modelIds: string[], hasAgents: boolean, jobs = this.jobs): Promise<void> {
    if (this.isRunning) throw new Error('A model is being tested already');
    const stopping = new AbortController();
    this.stopping = stopping;
    try {
      for (const modelId of modelIds) {
        if (stopping.signal.aborted) return;
        await this.testOne(modelId, hasAgents, jobs, stopping.signal);
      }
    } finally {
      this.stopping = undefined;
    }
  }

  private async testOne(modelId: string, hasAgents: boolean, jobs: Job[], signal: AbortSignal): Promise<void> {
    jobs = jobs.filter(({ section }) => section === 'chat' || hasAgents);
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
    }
  }

  private async tryJob(job: Job, stop: AbortSignal, modelId: string): Promise<boolean> {
    const folder = path.join(this.base, `model-test-${randomUUID()}`);
    const signal = AbortSignal.any([stop, AbortSignal.timeout(job.minutes * 60_000)]);
    await mkdir(folder, { recursive: true });
    try {
      for (const [name, text] of Object.entries(job.files ?? {})) await writeFile(path.join(folder, name), text);
      const end = await this.bench.work(job, folder, signal);
      const isRight = await job.isRight({ folder, ...end }, stop);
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
