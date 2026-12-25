import type { Notice } from '../../shared/types.js';

/** A page on screen calls the server every 2 seconds. */
const LOOKS_MS = 5_000;
const QUIET_MS = 5_000;
/** An open page does not mean that someone sits there. */
const PATIENCE_MS = 45_000;

const NOTICES = {
  asks: { title: 'Your approval is needed', body: 'Open the app to allow or refuse an action. The work waits for you.' },
  'needs-you': { title: 'Your agents need you', body: 'They cannot go on without your help.' },
  done: { title: 'Goal reached', body: 'Your agents are finished.' },
  paused: { title: 'Your agents paused', body: 'Open the app to see why.' },
} satisfies Record<string, Notice>;

/** Calls the user when something needs them and nobody is looking at the app. */
export class Bell {
  latest: Notice = NOTICES.asks;
  private seenAt = 0;
  private rangAt = 0;

  constructor(private readonly wake: () => Promise<unknown>, private readonly now: () => number = Date.now, private readonly later = (task: () => void) => void setTimeout(task, PATIENCE_MS).unref()) {}

  /** Understands the header that every page sends, which says whether the page is on screen. */
  see(header: string): void {
    if (header.split(' ')[1] === 'visible') this.seenAt = this.now();
  }

  /** With a page on screen, a question gets some time first. The call follows if it is still open then. */
  ring(reason: keyof typeof NOTICES, isStillOpen?: () => boolean): void {
    if (this.now() - this.seenAt >= LOOKS_MS) this.call(reason);
    else if (isStillOpen) this.later(() => isStillOpen() && this.call(reason));
  }

  private call(reason: keyof typeof NOTICES): void {
    this.latest = NOTICES[reason];
    const now = this.now();
    if (now - this.rangAt < QUIET_MS) return;
    this.rangAt = now;
    void this.wake().catch((error: unknown) => console.error('Could not send a notification', error));
  }
}
