import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { DownloadStatus } from '../../shared/types.js';
import { openPublic } from '../web/fetcher.js';
import type { FileMove } from '../modelList.js';
import type { HubFile } from './huggingFace.js';

const COPY_CHUNK = 4 * 1024 * 1024;
const TIMEOUT_MS = 24 * 60 * 60_000;

type Open = (url: string, signal: AbortSignal) => Promise<Readable>;

const openUrl: Open = async (url, signal) => {
  const { response } = await openPublic(url, TIMEOUT_MS, signal);
  if (!response.body) throw new Error('The site sent nothing');
  return Readable.fromWeb(response.body);
};

/** Reads a file, optionally copying it, and returns its fingerprint. */
async function readThrough(file: string, status: DownloadStatus, signal: AbortSignal, copyTo?: string): Promise<string> {
  const hash = createHash('sha256');
  const count = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      status.receivedBytes += chunk.length;
      hash.update(chunk);
      done(null, copyTo ? chunk : undefined);
    },
  });
  const source = createReadStream(file, { highWaterMark: COPY_CHUNK });
  // `flush` makes sure that the copy is on the drive and not only in Windows' memory.
  if (copyTo) await pipeline(source, count, createWriteStream(copyTo, { highWaterMark: COPY_CHUNK, flush: true }), { signal });
  else await pipeline(source, count.resume(), { signal });
  return hash.digest('hex');
}

/** Downloads or moves one model at a time in the background, and checks that it arrived undamaged. */
export class ModelDownloads {
  status?: DownloadStatus;
  private abort?: AbortController;

  constructor(private readonly open: Open = openUrl) {}

  get isBusy(): boolean {
    return this.status?.state === 'running';
  }

  /** Settles when the download has ended. Problems are reported in `status`. */
  async start(name: string, files: HubFile[], folder: string): Promise<void> {
    await this.run('download', name, files.reduce((sum, f) => sum + f.bytes, 0), async (status, signal) => {
      await mkdir(folder, { recursive: true });
      for (const file of files) await this.fetchFile(file, path.join(folder, path.basename(file.path)), status, signal);
    });
  }

  /**
   * Copies a model to another drive. `finish` deletes the originals, and only runs once every copy was read back
   * and found identical. If anything fails before that, the copies go and the originals stay.
   */
  async move(name: string, files: FileMove[], finish: () => Promise<void>): Promise<void> {
    await this.run('move', name, 2 * files.reduce((sum, f) => sum + f.bytes, 0), async (status, signal) => {
      const existing = files.find((f) => existsSync(f.to));
      if (existing) throw new Error(`${existing.to} already exists`);
      const count = new Set<string>();
      try {
        for (const { from, to } of files) {
          count.add(`${to}.part`);
          const original = await readThrough(from, status, signal, `${to}.part`);
          if ((await readThrough(`${to}.part`, status, signal)) !== original) throw new Error('The copy is damaged. The model stays where it was.');
        }
        for (const { to } of files) {
          await rename(`${to}.part`, to);
          count.add(to);
        }
        signal.throwIfAborted();
      } catch (error) {
        await Promise.all([...count].map((file) => rm(file, { force: true })));
        throw error;
      }
      await finish();
    });
  }

  /** Runs one piece of work that reports to the status. */
  async run(action: DownloadStatus['action'], name: string, totalBytes: number, task: (status: DownloadStatus, signal: AbortSignal) => Promise<void>): Promise<void> {
    if (this.isBusy) throw new Error('Another model is still being downloaded or moved');
    const status: DownloadStatus = { id: (this.status?.id ?? 0) + 1, action, name, state: 'running', receivedBytes: 0, totalBytes };
    const abort = new AbortController();
    this.status = status;
    this.abort = abort;
    try {
      await task(status, abort.signal);
      status.state = 'done';
    } catch (error) {
      status.state = abort.signal.aborted ? 'cancelled' : 'error';
      status.error = error instanceof Error ? error.message : String(error);
    }
  }

  cancel(): void {
    this.abort?.abort();
  }

  /** Downloads one file under a temporary name and only keeps it if its fingerprint is right. */
  async fetchFile(file: HubFile, target: string, status: Pick<DownloadStatus, 'receivedBytes'>, signal: AbortSignal): Promise<void> {
    if (existsSync(target)) throw new Error(`${path.basename(target)} is already in the models folder`);
    // The model list ignores this name, so an unfinished file is never offered.
    const partial = `${target}.part`;
    const hash = createHash('sha256');
    let size = 0;
    const check = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        size += chunk.length;
        status.receivedBytes += chunk.length;
        if (size > file.bytes) return done(new Error('The file is larger than announced'));
        hash.update(chunk);
        done(null, chunk);
      },
    });
    try {
      await pipeline(await this.open(file.url, signal), check, createWriteStream(partial), { signal });
      if (hash.digest('hex') !== file.sha256) throw new Error('The file arrived damaged and was removed. Try again.');
      await rename(partial, target);
    } catch (error) {
      await rm(partial, { force: true });
      throw error;
    }
  }
}

export const modelDownloads = new ModelDownloads();
