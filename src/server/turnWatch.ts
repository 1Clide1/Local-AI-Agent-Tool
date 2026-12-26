import type { RunEvent } from '../shared/types.js';
import type { Phase, Section, Turn } from '../shared/turn.js';

const WORKS = new Set<Phase>(['answering', 'checking']);

/** Follows every request from its start to its end, for both sections. */
export class TurnWatch {
  private turn?: Omit<Turn, 'workedMs'>;
  private workedMs = 0;
  private since = 0;
  private readonly questions = new Set<string>();
  private isRunning = false;

  constructor(private readonly now: () => number = Date.now) {}

  begin(section: Section, id: string): void {
    this.turn = { section, id, phase: 'answering' };
    this.workedMs = 0;
    this.since = this.now();
    this.questions.clear();
    this.isRunning = true;
  }

  see(event: RunEvent): void {
    if (!this.isRunning) return; // stopped, but still winding down
    if (event.type === 'phase') this.enter(event.phase);
    else if (event.type === 'prompt') {
      this.questions.add(event.prompt.id);
      this.enter('asks');
    } else if (event.type === 'prompt_closed') {
      this.questions.delete(event.id);
      if (this.questions.size === 0) this.enter('answering');
    } else if ((event.type === 'text' || event.type === 'thinking' || event.type === 'tool') && this.questions.size === 0) this.enter('answering');
  }

  end(wasStopped: boolean): void {
    if (!this.isRunning) return;
    this.enter(wasStopped ? 'stopped' : 'finished');
    this.isRunning = false;
  }

  get latest(): Turn | undefined {
    if (!this.turn) return undefined;
    const open = this.isRunning && WORKS.has(this.turn.phase) ? this.now() - this.since : 0;
    return { ...this.turn, workedMs: this.workedMs + open };
  }

  private enter(phase: Phase): void {
    if (!this.turn || this.turn.phase === phase) return;
    if (WORKS.has(this.turn.phase)) this.workedMs += this.now() - this.since;
    this.since = this.now();
    this.turn.phase = phase;
  }
}
