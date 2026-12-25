const MINUTE_MS = 60_000;

/** Lets the agent use its features without asking for a while. Forgotten when the app closes. */
export class TimedPass {
  private givenAt?: number;

  /** `minutes` is read on every check, so a shorter time in Settings also ends a pass given earlier. */
  constructor(
    readonly minutes: () => number,
    private readonly now: () => number = Date.now,
  ) {}

  give(): void {
    this.givenAt = this.now();
  }

  end(): void {
    this.givenAt = undefined;
  }

  isValid(): boolean {
    if (this.givenAt !== undefined && this.now() - this.givenAt >= this.minutes() * MINUTE_MS) this.end();
    return this.givenAt !== undefined;
  }
}
