import { randomUUID } from 'node:crypto';
import type { PromptOption, RunEvent, UserPrompt } from '../../shared/types.js';

interface Question {
  resolve: (values: string[] | undefined) => void;
  accepts: (values: string[]) => boolean;
}

/** One in-progress answer: streams events out and carries the user's decisions back in. */
export class Run {
  readonly abort = new AbortController();
  private readonly pending = new Map<string, Question>();

  constructor(readonly emit: (event: RunEvent) => void) {
    this.abort.signal.addEventListener('abort', () => {
      for (const question of this.pending.values()) question.resolve(undefined);
    });
  }

  /** Runs `work` unless already stopped. Settles with it, or rejects as soon as the run is stopped, without waiting for `work` to clean up. */
  async untilStopped(work: () => Promise<void>): Promise<void> {
    const { signal } = this.abort;
    signal.throwIfAborted();
    let onAbort = (): void => undefined;
    const stopped = new Promise<never>((_resolve, reject) => {
      onAbort = () => reject(new Error('Stopped'));
      signal.addEventListener('abort', onAbort, { once: true });
    });
    try {
      await Promise.race([work(), stopped]);
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
  }

  /** Resolves to the chosen option, or undefined if the run is stopped first. */
  async ask(title: string, body: string, options: PromptOption[], warning?: string): Promise<string | undefined> {
    return (await this.prompt({ title, body, options, warning }))?.[0];
  }

  /** Like `ask`, but the user can tick several options. An empty list means none. */
  askMany(title: string, body: string, options: PromptOption[]): Promise<string[] | undefined> {
    return this.prompt({ title, body, options, multiple: true });
  }

  /** Returns false if the question is no longer open or the answer does not fit it. */
  answer(id: string, values: string[]): boolean {
    const question = this.pending.get(id);
    if (!question?.accepts(values)) return false;
    question.resolve(values);
    return true;
  }

  /** Shows a question in the window and waits for the answer or for the end of the run. */
  private async prompt(question: Omit<UserPrompt, 'id'>): Promise<string[] | undefined> {
    if (this.abort.signal.aborted) return undefined;
    const id = randomUUID();
    const known = new Set(question.options.map((o) => o.value));
    const answer = await new Promise<string[] | undefined>((resolve) => {
      const accepts = (values: string[]) => values.every((v) => known.has(v)) && (question.multiple === true || values.length === 1);
      this.pending.set(id, { resolve, accepts });
      this.emit({ type: 'prompt', prompt: { id, ...question } });
    });
    this.pending.delete(id);
    this.emit({ type: 'prompt_closed', id });
    return answer;
  }
}
