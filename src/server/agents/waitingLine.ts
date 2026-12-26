import { toError } from '../../shared/errors.js';

interface Waiting {
  id: string;
  /** What the user said last: the goal, or a correction. */
  text: string;
}

interface Options {
  /** The model is loaded and nobody uses it. */
  isFree: () => boolean;
  /**
   * Starts a mission. Returns false if it does not exist any more. Its model may have to be loaded first, and `isWanted` says afterwards
   * whether the user still wants it.
   */
  start: (id: string, text: string, isWanted: () => boolean) => Promise<boolean>;
  /** Tells a mission that it will not start by itself. */
  pause: (id: string) => Promise<void>;
  /** A mission could not start, such as when its model does not fit into the memory. */
  fail: (id: string, error: Error) => Promise<void>;
}

/** Goals that wait for their turn. Every one gets a main agent and sub-agents of its own, one after another, because there is one model. */
export class WaitingLine {
  private line: Waiting[] = [];
  private isStarting = false;
  /** Its model is being loaded, which can take a minute. */
  private starting?: string;

  constructor(private readonly options: Options) {}

  has(id: string): boolean {
    return this.starting === id || this.line.some((w) => w.id === id);
  }

  get length(): number {
    return this.line.length;
  }

  add(id: string, text: string): void {
    this.line = [...this.line.filter((w) => w.id !== id), { id, text }];
  }

  /** For work that goes on, in another folder or with another model. It has waited already. */
  addFirst(id: string, text: string): void {
    this.line = [{ id, text }, ...this.line.filter((w) => w.id !== id)];
  }

  /** Takes a goal out. Returns false if it did not wait. */
  leave(id: string): boolean {
    const isIn = this.has(id);
    if (this.starting === id) this.starting = undefined;
    this.line = this.line.filter((w) => w.id !== id);
    return isIn;
  }

  /** Starts the next goal, if the model is free. */
  async next(): Promise<void> {
    if (this.isStarting) return;
    this.isStarting = true;
    try {
      while (this.line.length > 0 && this.options.isFree()) {
        const [first, ...rest] = this.line;
        this.line = rest;
        this.starting = first?.id;
        if (!first) return;
        const isWanted = () => this.starting === first.id;
        try {
          if (await this.options.start(first.id, first.text, isWanted)) return;
        } catch (error) {
          if (isWanted()) await this.options.fail(first.id, toError(error));
        }
      }
    } finally {
      this.isStarting = false;
      this.starting = undefined;
    }
  }

  /** Somebody who presses "Stop" wants quiet, so nothing else starts by itself. */
  async pauseAll(): Promise<void> {
    const line = [...(this.starting === undefined ? [] : [{ id: this.starting }]), ...this.line];
    this.line = [];
    this.starting = undefined;
    await Promise.all(line.map(({ id }) => this.options.pause(id)));
  }
}
