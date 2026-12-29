import { setTimeout as pause } from 'node:timers/promises';
import type { HookCallback } from '@anthropic-ai/claude-agent-sdk';

/** The share of the time that agents work on long jobs. */
const MOST_WORK = 0.75;
/** Shorter work does not heat anything up. */
const LEAST_WORK_MS = 20_000;
const LONGEST_REST_MS = 50_000; // the hook has a minute

/**
 * Keeps the computer from running at full load for hours. A graphics card always works as fast as it can while a model writes, so
 * the only way to use less of it is to rest in between. All agents of a team rest at the same time, because otherwise the others
 * would keep the card busy.
 */
export class Breather {
  private workingSince: number;
  private restUntil = 0;

  /** With full power, nobody rests. */
  constructor(private readonly now: () => number = Date.now, private readonly limitsPower = true) {
    this.workingSince = now();
  }

  /** How long an agent has to wait before its next step. */
  next(): number {
    const now = this.now();
    if (now < this.restUntil) return this.restUntil - now;
    const worked = now - this.workingSince;
    if (!this.limitsPower || worked < LEAST_WORK_MS) return 0;
    const rest = Math.min(LONGEST_REST_MS, (worked * (1 - MOST_WORK)) / MOST_WORK);
    this.restUntil = now + rest;
    this.workingSince = this.restUntil;
    return rest;
  }

  /** The user or something slow kept everybody waiting, which was a rest already. */
  wasIdle(): void {
    this.workingSince = Math.max(this.now(), this.restUntil);
  }

  /** Before every step of an agent. */
  hook(signal: AbortSignal): HookCallback {
    return async () => {
      const rest = this.next();
      if (rest > 0) await pause(rest, undefined, { signal }).catch(() => undefined); // stopped
      return {};
    };
  }
}
