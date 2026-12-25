import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { LibraryHit } from '../../shared/types.js';
import { listDrives } from './drives.js';
import { HotCache } from './hotCache.js';

export const LIBRARY_FOLDER = 'QwenHarnessLibrary';

interface Entry {
  id: string;
  url: string;
  title: string;
  /** Relative to the library folder. */
  file: string;
  savedAt: string;
  hits: number;
}

interface Shelf {
  dir: string;
  entries: Entry[];
}

const slug = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'page';

const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  for (let i = haystack.indexOf(needle); i !== -1; i = haystack.indexOf(needle, i + needle.length)) count++;
  return count;
}

/** Scraped pages, stored as Markdown in one folder on each drive the user picked. */
export class Library {
  private readonly cache = new HotCache(32 * 1024 * 1024);
  private lock: Promise<unknown> = Promise.resolve();

  constructor(private readonly roots: () => Promise<string[]> = async () => (await listDrives()).map((d) => d.root)) {}

  save(root: string, page: { url: string; title: string; markdown: string }): Promise<string> {
    return this.exclusive(async () => {
      const dir = path.join(root, LIBRARY_FOLDER);
      const shelf = await this.readShelf(dir);
      const id = createHash('sha256').update(page.url).digest('hex').slice(0, 12);
      const host = slug(new URL(page.url).hostname);
      const previous = shelf.entries.find((e) => e.id === id);
      const file = previous?.file ?? path.join(host, `${slug(page.title)}-${id}.md`);
      const target = path.join(dir, file);
      const content = `# ${page.title}\n\nSource: ${page.url}\n\n${page.markdown}\n`;
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, content);
      shelf.entries = shelf.entries.filter((e) => e.id !== id);
      shelf.entries.push({
        id,
        url: page.url,
        title: page.title,
        file,
        savedAt: new Date().toISOString(),
        hits: previous?.hits ?? 0,
      });
      await this.writeShelf(shelf);
      this.cache.set(target, content, previous?.hits ?? 0);
      return target;
    });
  }

  async search(query: string, limit = 5): Promise<LibraryHit[]> {
    const terms = [...new Set(words(query))];
    const scored: { score: number; hit: LibraryHit }[] = [];
    for (const shelf of await this.shelves()) {
      for (const entry of shelf.entries) {
        const file = path.join(shelf.dir, entry.file);
        const text = await this.load(file, entry.hits);
        if (text === undefined) continue;
        const lower = text.toLowerCase();
        const title = entry.title.toLowerCase();
        let score = terms.length === 0 ? 1 : 0;
        for (const term of terms) {
          score += Math.log1p(countOccurrences(lower, term)) + (title.includes(term) ? 3 : 0);
        }
        if (score === 0) continue;
        const first = Math.max(0, Math.min(...terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0), text.length));
        const start = terms.length === 0 || first === text.length ? 0 : Math.max(0, first - 80);
        scored.push({
          score,
          hit: {
            id: entry.id,
            title: entry.title,
            url: entry.url,
            file,
            snippet: text.slice(start, start + 280).replace(/\s+/g, ' ').trim(),
            hits: entry.hits,
          },
        });
      }
    }
    return scored
      .sort((a, b) => b.score - a.score || b.hit.hits - a.hit.hits)
      .slice(0, limit)
      .map((s) => s.hit);
  }

  /** Reading a page counts as a use, which keeps popular pages in memory. */
  read(id: string): Promise<{ title: string; text: string } | undefined> {
    return this.exclusive(async () => {
      for (const shelf of await this.shelves()) {
        const entry = shelf.entries.find((e) => e.id === id);
        if (!entry) continue;
        const text = await this.load(path.join(shelf.dir, entry.file), entry.hits);
        if (text === undefined) continue;
        entry.hits++;
        await this.writeShelf(shelf);
        return { title: entry.title, text };
      }
      return undefined;
    });
  }

  private async load(file: string, hits: number): Promise<string | undefined> {
    const cached = this.cache.get(file);
    if (cached !== undefined) return cached;
    try {
      const text = await readFile(file, 'utf8');
      this.cache.set(file, text, hits);
      return text;
    } catch {
      return undefined; // deleted by the user since it was indexed
    }
  }

  private async shelves(): Promise<Shelf[]> {
    const roots = await this.roots();
    return Promise.all(roots.map((root) => this.readShelf(path.join(root, LIBRARY_FOLDER))));
  }

  private async readShelf(dir: string): Promise<Shelf> {
    let raw: string;
    try {
      raw = await readFile(path.join(dir, 'index.json'), 'utf8');
    } catch {
      return { dir, entries: [] };
    }
    const entries = (JSON.parse(raw) as Entry[]).filter((e) => {
      // The index is a plain file anyone can edit: never follow it out of the library.
      const relative = path.relative(dir, path.resolve(dir, e.file));
      return !relative.startsWith('..') && !path.isAbsolute(relative);
    });
    return { dir, entries };
  }

  private async writeShelf(shelf: Shelf): Promise<void> {
    const file = path.join(shelf.dir, 'index.json');
    await writeFile(`${file}.tmp`, JSON.stringify(shelf.entries, null, 2));
    await rename(`${file}.tmp`, file);
  }

  /** Serialises index updates so concurrent saves cannot lose entries. */
  private exclusive<T>(work: () => Promise<T>): Promise<T> {
    const next = this.lock.then(work, work);
    this.lock = next.catch(() => undefined);
    return next;
  }
}
