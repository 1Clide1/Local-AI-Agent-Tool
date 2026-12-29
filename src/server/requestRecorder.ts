import type { LoadSample, Section } from '../shared/analytics.js';
import type { RunEvent } from '../shared/types.js';
import { RequestWatch, type Analytics } from './analytics.js';

const SAMPLE_MS = 30_000;
/** Many answers take only seconds, so the first look comes soon. */
const FIRST_MS = 2_000;

/**
 * Writes down how each request went, whether it came from the chat or from agents. There is one model, so there is one request at a time.
 * While it runs, the load of the computer is looked at twice a minute.
 */
export class RequestRecorder {
  private current?: { section: Section; watch: RequestWatch; timers: ReturnType<typeof setTimeout>[] };

  constructor(private readonly analytics: Pick<Analytics, 'addRequest' | 'addCompression' | 'addSample'>, private readonly modelId: () => string | undefined, private readonly load: () => Promise<Omit<LoadSample, 'at'>>, private readonly sampleMs = SAMPLE_MS) {}

  begin(section: Section): void {
    this.current?.timers.forEach(clearTimeout);
    const look = () => void this.load().then((sample) => this.analytics.addSample(sample), () => undefined);
    const timers = [setTimeout(look, Math.min(FIRST_MS, this.sampleMs)), setInterval(look, this.sampleMs)];
    timers.forEach((timer) => timer.unref());
    this.current = { section, watch: new RequestWatch(), timers };
  }

  see(event: RunEvent): void {
    const { current } = this;
    if (!current) return;
    current.watch.see(event);
    const modelId = this.modelId();
    if (event.type === 'compressed' && modelId) this.analytics.addCompression({ modelId, section: current.section, before: event.before, after: event.after, seconds: event.seconds });
  }

  hearSpeed(tokensPerSecond: number): void {
    this.current?.watch.hearSpeed(tokensPerSecond);
  }

  end(wasStopped: boolean): void {
    const { current } = this;
    if (!current) return;
    this.current = undefined;
    current.timers.forEach(clearTimeout);
    const result = current.watch.end(wasStopped), modelId = this.modelId();
    if (result && modelId) this.analytics.addRequest({ ...result, modelId, section: current.section });
  }
}
