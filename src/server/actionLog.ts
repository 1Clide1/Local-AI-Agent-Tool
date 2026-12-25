import { appendFile, mkdir, readFile, rename, stat } from 'node:fs/promises';
import path from 'node:path';
import type { LoggedAction } from '../shared/types.js';

const MAX_BYTES = 5_000_000;
const MAX_CHARS = 300;
const SECRET = /((?:key|token|secret|password|passwd|pwd|authorization|bearer)["']?\s*[:= ]\s*["']?(?:(?:bearer|basic)\s+)?)[^\s"']{4,}/gi;

/** Writes down what the agents did, so that the user can look it up. Keeps the current file and the one before. */
export class ActionLog {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly file: string) {}

  record(action: Omit<LoggedAction, 'time'>): void {
    const target = action.target.replace(/\s+/g, ' ').replace(SECRET, '$1[hidden]').slice(0, MAX_CHARS);
    const line = `${JSON.stringify({ time: new Date().toISOString(), ...action, target })}\n`;
    this.queue = this.queue.then(() => this.write(line)).catch((error: unknown) => console.error('Could not write the action log', error));
  }

  /** The latest actions, newest first. */
  async latest(count: number): Promise<LoggedAction[]> {
    await this.queue;
    const text = await readFile(this.file, 'utf8').catch(() => '');
    return text.trimEnd().split('\n').filter(Boolean).slice(-count).reverse().map((line) => JSON.parse(line) as LoggedAction);
  }

  private async write(line: string): Promise<void> {
    await mkdir(path.dirname(this.file), { recursive: true });
    const size = await stat(this.file).then((s) => s.size, () => 0);
    if (size > MAX_BYTES) await rename(this.file, `${this.file}.old`);
    await appendFile(this.file, line, { mode: 0o600 });
  }
}
