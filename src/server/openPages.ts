/** A visible page calls the server every 2 seconds. Browsers slow hidden ones down to about once a minute. */
const FORGET_VISIBLE_MS = 10_000;
const FORGET_HIDDEN_MS = 150_000;
/** Reloading a page also closes it for a moment. */
const RELOAD_MS = 4_000;
const LOOK_AGAIN_MS = 3_000;

interface Page {
  /** When the page counts as gone, if it does not call again. */
  goneAt: number;
  /** The installed app's own window, and not a browser tab. */
  isAppWindow: boolean;
}

/** Knows which pages show the app, so that everything stops once the app's window is closed and no other page is left. */
export class OpenPages {
  private readonly pages = new Map<string, Page>();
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
    if (!id) return;
    this.pages.set(id, { goneAt: this.now() + (visibility === 'hidden' ? FORGET_HIDDEN_MS : FORGET_VISIBLE_MS), isAppWindow: kind === 'window' });
  }

  /** Called when a page goes away. Only closing the app's own window stops the app; closing a browser tab does not. */
  async closed(header: string): Promise<void> {
    const [id, , kind] = header.split(' ');
    this.pages.delete(id!);
    if (kind !== 'window' || this.isWaiting) return;
    this.isWaiting = true;
    await this.wait(RELOAD_MS);
    // A page that crashed never says goodbye, so this keeps looking until it is forgotten.
    let open = this.openPages();
    while ((open.length > 0 || this.isBusy()) && !open.some((p) => p.isAppWindow)) {
      await this.wait(LOOK_AGAIN_MS);
      open = this.openPages();
    }
    this.isWaiting = false;
    if (open.length === 0) this.stop();
  }

  private openPages(): Page[] {
    for (const [id, { goneAt }] of this.pages) if (goneAt < this.now()) this.pages.delete(id);
    return [...this.pages.values()];
  }
}
