/** A visible page calls the server every 2 seconds, and a hidden one about every minute. */
const FORGET_VISIBLE_MS = 10_000;
const FORGET_HIDDEN_MS = 150_000;
/** Reloading a page also closes it for a moment. */
const RELOAD_MS = 4_000;
const LOOK_AGAIN_MS = 3_000;

interface AppWindow {
  seenAt: number;
  /** When it counts as gone, if it does not call again. */
  goneAt: number;
}

/**
 * Knows which windows of the desktop app are open, and stops everything once the last one is closed.
 * Browser tabs do not count: closing one changes nothing, and an open one does not keep the app running.
 */
export class OpenPages {
  private readonly windows = new Map<string, AppWindow>();
  private isWaiting = false;

  constructor(
    private readonly stop: () => void,
    /** Work that has to finish first, such as a download. */
    private readonly isBusy: () => boolean,
    private readonly now: () => number = Date.now,
    private readonly wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms).unref()),
  ) {}

  /** Understands the header that every page sends: its id, "hidden" or "visible", and "window" or "tab". */
  see(header: string): void {
    const [id, visibility, kind] = header.split(' ');
    if (!id || kind !== 'window') return;
    const seenAt = this.now();
    this.windows.set(id, { seenAt, goneAt: seenAt + (visibility === 'hidden' ? FORGET_HIDDEN_MS : FORGET_VISIBLE_MS) });
  }

  /** Called when a page goes away. */
  async closed(header: string): Promise<void> {
    const [id, , kind] = header.split(' ');
    if (!id || kind !== 'window') return;
    this.windows.delete(id);
    if (this.isWaiting) return;
    this.isWaiting = true;
    const closedAt = this.now();
    await this.wait(RELOAD_MS);
    // A window that crashed never says goodbye, so this keeps looking until it is forgotten or calls again.
    while (!this.hasCalledSince(closedAt) && (this.openWindows().length > 0 || this.isBusy())) await this.wait(LOOK_AGAIN_MS);
    this.isWaiting = false;
    if (!this.hasCalledSince(closedAt)) this.stop();
  }

  private hasCalledSince(time: number): boolean {
    return this.openWindows().some((w) => w.seenAt > time);
  }

  private openWindows(): AppWindow[] {
    for (const [id, { goneAt }] of this.windows) if (goneAt < this.now()) this.windows.delete(id);
    return [...this.windows.values()];
  }
}
