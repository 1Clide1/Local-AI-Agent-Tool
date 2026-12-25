import { randomUUID } from 'node:crypto';
import type { PromptOption, RunEvent } from '../../shared/types.js';

/** One in-progress answer: streams events out and carries the user's decisions back in. */
export class Run {
  readonly abort = new AbortController();
  private readonly pending = new Map<string, (value: string | undefined) => void>();

  constructor(readonly emit: (event: RunEvent) => void) {
    this.abort.signal.addEventListener('abort', () => {
      for (const resolve of this.pending.values()) resolve(undefined);
    });
  }

  /** Resolves to the chosen option, or undefined if the run is stopped first. */
  async ask(title: string, body: string, options: PromptOption[]): Promise<string | undefined> {
    if (this.abort.signal.aborted) return undefined;
    const id = randomUUID();
    const answer = await new Promise<string | undefined>((resolve) => {
      this.pending.set(id, (value) => {
        if (value === undefined || options.some((o) => o.value === value)) resolve(value);
      });
      this.emit({ type: 'prompt', prompt: { id, title, body, options } });
    });
    this.pending.delete(id);
    this.emit({ type: 'prompt_closed', id });
    return answer;
  }

  answer(id: string, value: string): boolean {
    const resolve = this.pending.get(id);
    resolve?.(value);
    return resolve !== undefined;
  }
}
