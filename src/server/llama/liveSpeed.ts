import { z } from 'zod';

const nextToken = z.object({ n_decoded: z.number().default(0) });
const slotsSchema = z.array(z.object({
  id: z.number(), id_task: z.number().default(-1), is_processing: z.boolean(),
  next_token: z.union([z.array(nextToken), nextToken]).optional(),
}));

export interface Live {
  /** What all agents write together right now. */
  tokensPerSecond: number;
  /** How many of them are writing. */
  writing: number;
}

/** Several windows ask at the same time and share one reading. */
const LEAST_MS = 900;
/** Between two steps nothing is written for a moment. The last speed stays that long, so that the number does not flicker. */
const KEEP_MS = 4_000;

/** Works out how quickly the engine writes at this moment, from how many tokens each answer has now and had before. */
export class LiveSpeed {
  private before = new Map<string, number>();
  private readAt?: number;
  private latest?: Live & { at: number };

  constructor(private readonly slots: () => Promise<unknown>, private readonly now: () => number = Date.now) {}

  async read(): Promise<Live | undefined> {
    const at = this.now();
    if (this.readAt === undefined || at - this.readAt >= LEAST_MS) await this.measure(at);
    const { latest } = this;
    return latest && at - latest.at <= KEEP_MS ? { tokensPerSecond: latest.tokensPerSecond, writing: latest.writing } : undefined;
  }

  /** How many answers are being written or read at this moment. */
  async busy(): Promise<number> {
    const parsed = slotsSchema.safeParse(await this.slots().catch(() => undefined));
    return parsed.success ? parsed.data.filter((s) => s.is_processing).length : 0;
  }

  private async measure(at: number): Promise<void> {
    const { readAt, before } = this;
    this.readAt = at;
    const parsed = slotsSchema.safeParse(await this.slots().catch(() => undefined));
    if (!parsed.success) return;
    const counts = new Map(parsed.data.filter((s) => s.is_processing).map((s) => {
      const token = Array.isArray(s.next_token) ? s.next_token[0] : s.next_token;
      return [`${s.id} ${s.id_task}`, token?.n_decoded ?? 0] as const;
    }));
    this.before = counts;
    if (readAt === undefined) return;
    // An answer that is new since the last look started at zero.
    const written = [...counts].map(([key, count]) => count - (before.get(key) ?? 0)).filter((count) => count > 0);
    if (written.length === 0) return;
    this.latest = { tokensPerSecond: Math.round(written.reduce((sum, count) => sum + count, 0) / ((at - readAt) / 1000)), writing: written.length, at };
  }
}
