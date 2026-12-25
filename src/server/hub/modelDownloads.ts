import { createHash } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { DownloadStatus } from '../../shared/types.js';
import { openPublic } from '../web/fetcher.js';
import type { HubFile } from './huggingFace.js';

const TIMEOUT_MS = 24 * 60 * 60_000;

type Open = (url: string, signal: AbortSignal) => Promise<Readable>;

const openUrl: Open = async (url, signal) => {
  const { response } = await openPublic(url, TIMEOUT_MS, signal);
  if (!response.body) throw new Error('The site sent nothing');
  return Readable.fromWeb(response.body);
};

/** Downloads one model at a time in the background and checks that it arrived undamaged. */
export class ModelDownloads {
  status?: DownloadStatus;
  private abort?: AbortController;

  constructor(private readonly open: Open = openUrl) {}

  get isBusy(): boolean {
    return this.status?.state === 'running';
  }

  /** Settles when the download has ended. Problems are reported in `status`. */
  async start(name: string, files: HubFile[], folder: string): Promise<void> {
    if (this.isBusy) throw new Error('Another model is still being downloaded');
    const status: DownloadStatus = { name, state: 'running', receivedBytes: 0, totalBytes: files.reduce((sum, f) => sum + f.bytes, 0) };
    const abort = new AbortController();
    this.status = status;
    this.abort = abort;
    try {
      await mkdir(folder, { recursive: true });
      for (const file of files) await this.fetchFile(file, path.join(folder, path.basename(file.path)), status, abort.signal);
      status.state = 'done';
    } catch (error) {
      status.state = abort.signal.aborted ? 'cancelled' : 'error';
      status.error = error instanceof Error ? error.message : String(error);
    }
  }

  cancel(): void {
    this.abort?.abort();
  }

  private async fetchFile(file: HubFile, target: string, status: DownloadStatus, signal: AbortSignal): Promise<void> {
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
