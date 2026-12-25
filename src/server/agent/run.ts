import { randomUUID } from 'node:crypto';
import type { PromptOption, RunEvent, UserPrompt } from '../../shared/types.js';

/** More than this many reference pictures do not fit on the graphics card. */
export const MAX_PICTURES = 4;

interface Question {
  resolve: (values: string[] | undefined) => void;
  accepts: (values: string[]) => boolean;
}

/** One in-progress answer: streams events out and carries the user's decisions back in. */
export class Run {
  readonly abort = new AbortController();
  private readonly pending = new Map<string, Question>();
  private readonly helpers = new Set<Run>();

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

  /** Like `ask`, but one option lets the user choose pictures. Their files come after the option. */
  async askWithPictures(title: string, body: string, options: PromptOption[]): Promise<{ answer?: string; files: string[] }> {
    const [answer, ...files] = (await this.prompt({ title, body, options })) ?? [];
    return { ...(answer ? { answer } : {}), files };
  }

  /** Like `ask`, but the user can tick several options. An empty list means none. */
  askMany(title: string, body: string, options: PromptOption[]): Promise<string[] | undefined> {
    return this.prompt({ title, body, options, multiple: true });
  }

  /** A run for a sub-agent, or for a part of the work. It ends with this one, and its questions appear here with its name. */
  helper(name: string, emit: (event: RunEvent) => void): Run {
    const child = new Run((event) => {
      if (event.type === 'prompt') this.emit({ type: 'prompt', prompt: { ...event.prompt, title: name ? `${name}: ${event.prompt.title}` : event.prompt.title } });
      else if (event.type === 'prompt_closed') this.emit(event);
      else emit(event);
    });
    const stop = () => child.abort.abort();
    if (this.abort.signal.aborted) stop();
    else this.abort.signal.addEventListener('abort', stop, { once: true });
    this.helpers.add(child);
    return child;
  }

  /** Lets go of a run made by `helper` that has ended. */
  release(child: Run): void {
    this.helpers.delete(child);
  }

  /** Returns false if the question is no longer open or the answer does not fit it. */
  answer(id: string, values: string[]): boolean {
    const question = this.pending.get(id);
    if (!question) return [...this.helpers].some((helper) => helper.answer(id, values));
    if (!question.accepts(values)) return false;
    question.resolve(values);
    return true;
  }

  /** Shows a question in the window and waits for the answer or for the end of the run. */
  private async prompt(question: Omit<UserPrompt, 'id'>): Promise<string[] | undefined> {
    if (this.abort.signal.aborted) return undefined;
    const id = randomUUID();
    const known = new Set(question.options.map((o) => o.value));
    const answer = await new Promise<string[] | undefined>((resolve) => {
      const picking = new Set(question.options.filter((o) => o.picksPictures).map((o) => o.value));
      const accepts = (values: string[]) => (picking.has(values[0] ?? '') && values.length <= MAX_PICTURES + 1) || values.every((v) => known.has(v)) && (question.multiple === true || values.length === 1);
      this.pending.set(id, { resolve, accepts });
      this.emit({ type: 'prompt', prompt: { id, ...question } });
    });
    this.pending.delete(id);
    this.emit({ type: 'prompt_closed', id });
    return answer;
  }
}
