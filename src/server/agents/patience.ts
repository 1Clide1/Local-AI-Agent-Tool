/** So long may a model work without any result before a more reliable one takes over. */
const WITHOUT_PROGRESS_MS = 10 * 60_000;
/** Also with progress, a job should not take a model many times longer than a better one. */
const IN_ALL_MS = 60 * 60_000;
/** How often to ask again whether another model could take over. */
const ASK_AGAIN_MS = 60_000;

/** Counts how long the agents have worked, without the time in which the user thinks. */
export class Patience {
  private sinceProgress = 0;
  private inAll = 0;
  private askAt = 0;

  /** More time has passed. Returns true if it is time to look for another model. */
  passed(ms: number): boolean {
    this.sinceProgress += ms;
    this.inAll += ms;
    if ((this.sinceProgress <= WITHOUT_PROGRESS_MS && this.inAll <= IN_ALL_MS) || this.inAll < this.askAt) return false;
    this.askAt = this.inAll + ASK_AGAIN_MS;
    return true;
  }

  /** A file was written or changed. Whoever writes the same one again and again is stopped elsewhere. */
  sawProgress(): void {
    this.sinceProgress = 0;
  }
}
