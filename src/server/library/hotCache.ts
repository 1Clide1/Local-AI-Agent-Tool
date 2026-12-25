/**
 * Byte-bounded cache that keeps the most frequently used entries.
 * When full it evicts the lowest use count, oldest use first on a tie.
 */
export class HotCache {
  private entries = new Map<string, { value: string; uses: number; lastUse: number }>();
  private bytes = 0;
  private clock = 0;

  constructor(private readonly maxBytes: number) {}

  get(key: string): string | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    entry.uses++;
    entry.lastUse = ++this.clock;
    return entry.value;
  }

  /** Reads without counting it as a use. */
  peek(key: string): string | undefined {
    return this.entries.get(key)?.value;
  }

  /** `uses` carries over a count remembered from an earlier run. */
  set(key: string, value: string, uses = 0): void {
    this.delete(key);
    const size = Buffer.byteLength(value);
    if (size > this.maxBytes) return;
    while (this.bytes + size > this.maxBytes) this.evict();
    this.entries.set(key, { value, uses, lastUse: ++this.clock });
    this.bytes += size;
  }

  delete(key: string): void {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.bytes -= Buffer.byteLength(entry.value);
    this.entries.delete(key);
  }

  /** Removes the least used entry, and of several the one that was not used for the longest time. */
  private evict(): void {
    let victim: string | undefined;
    let worst = { uses: Infinity, lastUse: Infinity };
    for (const [key, e] of this.entries) {
      if (e.uses < worst.uses || (e.uses === worst.uses && e.lastUse < worst.lastUse)) {
        victim = key;
        worst = e;
      }
    }
    if (victim !== undefined) this.delete(victim);
  }
}
