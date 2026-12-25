import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { DATA_DIR } from '../config.js';
import { replaceFile } from '../replaceFile.js';
import { HttpStatusError } from '../web/fetcher.js';
import { isCorrectLink, listFiles, partsOf, type HubFile } from './huggingFace.js';

const HOUR_MS = 60 * 60_000;
/** Searches are repeated after this time, because new models appear every day. */
const SEARCH_MS = 24 * HOUR_MS;
/** Links lead to one exact version, so they stay right for long. Every download checks them again anyway. */
const LINK_MS = 24 * HOUR_MS;
const MAX_SEARCHES = 60;

const fileSchema = z.object({ path: z.string(), url: z.string().startsWith('https://huggingface.co/'), bytes: z.number(), sha256: z.string() });
const cacheSchema = z.object({
  /** By repository and file. Every link was checked at `checkedAt`. */
  links: z.record(z.string(), z.object({ parts: z.array(fileSchema).min(1), checkedAt: z.number() })),
  searches: z.record(z.string(), z.object({ foundAt: z.number(), found: z.unknown() })),
});
type Cache = z.infer<typeof cacheSchema>;

export interface HubSite {
  listFiles: typeof listFiles;
  isCorrectLink: typeof isCorrectLink;
}

/** Remembers searches and checked download links in a file, so that the site is asked less often and short outages do not matter. */
export class ModelLinks {
  private cache?: Promise<Cache>;
  private saving: Promise<void> = Promise.resolve();

  constructor(
    private readonly file = path.join(DATA_DIR, 'model-links.json'),
    private readonly site: HubSite = { listFiles, isCorrectLink },
    private readonly now: () => number = Date.now,
  ) {}

  private read(): Promise<Cache> {
    this.cache ??= readFile(this.file, 'utf8').then(
      (text) => cacheSchema.parse(JSON.parse(text)),
    ).catch(() => ({ links: {}, searches: {} })); // nothing yet, or damaged: it fills up again
    return this.cache;
  }

  /** One write after the other, so that they cannot mix. */
  private async save(cache: Cache): Promise<void> {
    this.saving = this.saving.then(async () => {
      await mkdir(path.dirname(this.file), { recursive: true });
      await replaceFile(this.file, JSON.stringify(cache, undefined, 2));
    }).catch((error: unknown) => console.warn('Could not save the model links:', error));
    await this.saving;
  }

  /** The saved result of a search if it is new enough, otherwise a new one. If the site cannot be reached, an old result is used. */
  async search<T>(key: string, schema: z.ZodType<T>, load: () => Promise<T>): Promise<T> {
    const cache = await this.read();
    const saved = cache.searches[key];
    const known = schema.safeParse(saved?.found);
    if (saved && known.success && this.now() - saved.foundAt < SEARCH_MS) return known.data;
    try {
      const found = await load();
      const others = Object.entries(cache.searches).filter(([name]) => name !== key).sort(([, a], [, b]) => b.foundAt - a.foundAt);
      cache.searches = Object.fromEntries([[key, { foundAt: this.now(), found }], ...others.slice(0, MAX_SEARCHES - 1)]);
      await this.save(cache);
      return found;
    } catch (error) {
      if (known.success) return known.data;
      throw error;
    }
  }

  /** The files of one model with links that were checked within a day, or right now if `isStrict` is set. */
  async resolve(repo: string, file: string, { signal, isStrict = false, revision }: { signal?: AbortSignal; isStrict?: boolean; revision?: string } = {}): Promise<HubFile[]> {
    const cache = await this.read();
    const key = `${repo}/${file}`;
    const saved = cache.links[key];
    if (saved && !isStrict && this.now() - saved.checkedAt < LINK_MS) return saved.parts;
    if (saved && (await this.areCorrect(saved.parts, signal))) return this.keep(cache, key, saved.parts);
    // The publisher may have replaced or renamed the file, so it is looked up again.
    const listed = await this.site.listFiles(repo, signal, saved ? undefined : revision).catch((error: unknown) => {
      if (error instanceof HttpStatusError && error.status === 404) return [];
      throw error;
    });
    const parts = partsOf(listed, file);
    if (parts.length > 0 && (await this.areCorrect(parts, signal))) return this.keep(cache, key, parts);
    if (saved) {
      cache.links = Object.fromEntries(Object.entries(cache.links).filter(([name]) => name !== key));
      await this.save(cache);
    }
    throw new Error(`${file} is not on Hugging Face any more. Search again to find another version.`);
  }

  private async areCorrect(parts: HubFile[], signal?: AbortSignal): Promise<boolean> {
    return (await Promise.all(parts.map((part) => this.site.isCorrectLink(part, signal)))).every(Boolean);
  }

  private async keep(cache: Cache, key: string, parts: HubFile[]): Promise<HubFile[]> {
    cache.links[key] = { parts, checkedAt: this.now() };
    await this.save(cache);
    return parts;
  }
}

export const modelLinks = new ModelLinks();
