import { randomUUID } from 'node:crypto';
import type { PromptOption, RunEvent, UserPrompt } from '../../shared/types.js';

/** More than this many reference pictures do not fit on the graphics card. */
export const MAX_PICTURES = 4;

/** What people say when something in the browser is finished, is not finished yet, or should be left out. */
const NOT_YET = /^\W*(not yet|wait|hold on|(one|a|just a) (moment|second|minute|sec)|i('| a)?m not|still)\b/i;
const LEAVE_OUT = /^\W*(cancel|skip|without|no|never ?mind)\b/i;
const FINISHED = /^\W*(i('| a)?m |all )?(done|finished|ready|ok(ay)?|yes|continue|go on|go ahead|signed in|logged in)\b[\w\s]{0,14}[.!]?\s*$/i;
const YES = /^\W*(yes|yeah|yep|sure|ok(ay)?|allow|do it|go ahead|right|correct)\b/i;
const NO = /^\W*(no|nope|deny|don'?t|stop|wrong)\b/i;

/** What became of something that the user typed or said. Undefined: it was no answer to an open question. */
export type Heard = 'answered' | 'answered-and-more' | 'waiting' | 'needs-click' | undefined;

/** Questions of all runs in the order in which they were asked. */
let asked = 0;

interface Question {
  order: number;
  prompt: Omit<UserPrompt, 'id'>;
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

  /** Resolves to the chosen option, or undefined if the run is stopped first. `until` answers by itself, once there is nothing left to ask. */
  async ask(title: string, body: string, options: PromptOption[], warning?: string, until?: Promise<string>): Promise<string | undefined> {
    return (await this.prompt({ title, body, options, warning }, until))?.[0];
  }

  /** Like `ask`, but any words are an answer as well. Empty if nobody answers in time. */
  async askFreely(title: string, body: string, options: PromptOption[], waitMs: number): Promise<{ value?: string; text?: string }> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tooLate = new Promise<string>((resolve) => (timer = setTimeout(() => resolve(''), waitMs)));
    const [value, text] = (await this.prompt({ title, body, options, takesText: true }, tooLate)) ?? [];
    clearTimeout(timer);
    return text !== undefined ? { text } : value ? { value } : {};
  }

  /** Passes something that the user typed or said to the question that has been open the longest, also of a sub-agent. */
  hear(text: string): Heard {
    const question = this.openQuestions().toSorted((a, b) => a.order - b.order)[0];
    if (!question) return undefined;
    const { options, warning, takesText } = question.prompt;
    // The user has to do something first, and says when it is done.
    if (options.length === 0) {
      if (NOT_YET.test(text)) return 'waiting';
      const isLeftOut = LEAVE_OUT.test(text);
      question.resolve([isLeftOut ? 'skip' : 'done']);
      return isLeftOut || FINISHED.test(text) ? 'answered' : 'answered-and-more';
    }
    const plain = text.toLowerCase().replace(/[.!\s]+$/, '').trim();
    const option = options.find(({ label }) => label.toLowerCase() === plain)
      ?? (NO.test(text) ? options.find(({ value }) => ['no', 'deny', 'cancel'].includes(value)) : undefined)
      ?? (YES.test(text) ? options.find(({ value }) => ['yes', 'allow'].includes(value)) : undefined);
    // Something could be lost, and a voice is easily misheard.
    if (option && warning !== undefined && !['no', 'deny', 'cancel'].includes(option.value)) return 'needs-click';
    if (!option && !takesText) return undefined;
    question.resolve(option ? [option.value] : ['', text]);
    return 'answered';
  }

  private openQuestions(): Question[] {
    return [...this.pending.values(), ...[...this.helpers].flatMap((helper) => helper.openQuestions())];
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
  private async prompt(question: Omit<UserPrompt, 'id'>, until?: Promise<string>): Promise<string[] | undefined> {
    if (this.abort.signal.aborted) return undefined;
    const id = randomUUID();
    const known = new Set(question.options.map((o) => o.value));
    const answer = await new Promise<string[] | undefined>((resolve) => {
      const picking = new Set(question.options.filter((o) => o.picksPictures).map((o) => o.value));
      const accepts = (values: string[]) => (picking.has(values[0] ?? '') && values.length <= MAX_PICTURES + 1) || values.every((v) => known.has(v)) && (question.multiple === true || values.length === 1);
      this.pending.set(id, { resolve, accepts, prompt: question, order: asked++ });
      this.emit({ type: 'prompt', prompt: { id, ...question } });
      void until?.then((value) => resolve([value]), () => undefined);
    });
    this.pending.delete(id);
    this.emit({ type: 'prompt_closed', id });
    return answer;
  }
}
