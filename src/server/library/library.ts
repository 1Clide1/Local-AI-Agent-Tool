import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { LibraryHit } from '../../shared/types.js';
import { isInside } from '../agent/guardrails.js';
import { replaceFile } from '../replaceFile.js';
import { listDrives } from './drives.js';
import { HotCache } from './hotCache.js';

export const LIBRARY_FOLDER = 'LocalAIAgentLibrary';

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

const pageId = (url: string) => createHash('sha256').update(url).digest('hex').slice(0, 12);

const MEDIA_LINE = /^Saved file: .*$/gm;

/** Splits a saved page into its list of media files and its text. */
function parsePage(content: string): { media: string[]; markdown: string } {
  const [title = '', header = '', ...body] = content.split('\n\n');
  return title.startsWith('# ') ? { media: header.match(MEDIA_LINE) ?? [], markdown: body.join('\n\n').trimEnd() } : { media: [], markdown: content };
}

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

  /** Where a page's files go, without extension. Creates the folder. */
  async pathFor(root: string, page: { url: string; title: string }): Promise<string> {
    const dir = path.join(root, LIBRARY_FOLDER, slug(new URL(page.url).hostname));
    await mkdir(dir, { recursive: true });
    return path.join(dir, `${slug(page.title)}-${pageId(page.url)}`);
  }

  /**
   * `media` lists files saved next to the page. Saving a page again adds to its media,
   * and leaves its text alone when `markdown` is left out.
   */
  save(root: string, page: { url: string; title: string; markdown?: string; media?: string[] }): Promise<string> {
    return this.exclusive(async () => {
      const dir = path.join(root, LIBRARY_FOLDER);
      const shelf = await this.readShelf(dir);
      const id = pageId(page.url);
      const previous = shelf.entries.find((e) => e.id === id);
      const file = previous?.file ?? path.relative(dir, `${await this.pathFor(root, page)}.md`);
      const target = path.join(dir, file);
      const old = parsePage((previous && (await this.load(target, previous.hits))) ?? '');
      const media = [...new Set([...old.media, ...(page.media ?? []).map((m) => `Saved file: ${m}`)])];
      const markdown = page.markdown ?? (old.markdown || '(Text was not saved.)');
      const content = `# ${page.title}\n\n${[`Source: ${page.url}`, ...media].join('\n')}\n\n${markdown}\n`;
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

  /** `drive` limits the search to one drive, such as "D:\\" or "D". */
  async search(query: string, limit = 5, drive?: string): Promise<LibraryHit[]> {
    const terms = [...new Set(words(query))];
    const scored: { score: number; hit: LibraryHit }[] = [];
    for (const shelf of await this.shelves()) {
      if (drive && !shelf.dir.toLowerCase().startsWith(drive.toLowerCase())) continue;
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
        const file = path.join(shelf.dir, entry.file);
        const text = await this.load(file, entry.hits);
        if (text === undefined) continue;
        this.cache.get(file); // counts the use
        entry.hits++;
        await this.writeShelf(shelf);
        return { title: entry.title, text };
      }
      return undefined;
    });
  }

  /** Reads a saved page, from RAM if it was used lately. */
  private async load(file: string, hits: number): Promise<string | undefined> {
    const cached = this.cache.peek(file);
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

  /** Reads the list of saved pages on one drive. A damaged list counts as empty. */
  private async readShelf(dir: string): Promise<Shelf> {
    let raw: string;
    try {
      raw = await readFile(path.join(dir, 'index.json'), 'utf8');
    } catch {
      return { dir, entries: [] };
    }
    let parsed: Entry[];
    try {
      parsed = JSON.parse(raw) as Entry[];
    } catch {
      // One damaged index must not break the other drives. Keep it for recovery.
      await rename(path.join(dir, 'index.json'), path.join(dir, `index.damaged-${Date.now()}.json`));
      return { dir, entries: [] };
    }
    // The index is a plain file anyone can edit: never follow it out of the library.
    const entries = parsed.filter((e) => isInside(dir, e.file));
    return { dir, entries };
  }

  private async writeShelf(shelf: Shelf): Promise<void> {
    await replaceFile(path.join(shelf.dir, 'index.json'), JSON.stringify(shelf.entries, null, 2));
  }

  /** Serialises index updates so concurrent saves cannot lose entries. */
  private exclusive<T>(work: () => Promise<T>): Promise<T> {
    const next = this.lock.then(work, work);
    this.lock = next.catch(() => undefined);
    return next;
  }
}
