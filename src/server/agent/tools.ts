import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { writableDrives } from '../library/drives.js';
import { LIBRARY_FOLDER, type Library } from '../library/library.js';
import { crawl, fetchPage } from '../web/fetcher.js';
import type { Run } from './run.js';

/** About 5,000 tokens. Longer pages are read in parts to protect the context window. */
const PART_CHARS = 20_000;

export function textPart(text: string, part: number): string {
  const parts = Math.max(1, Math.ceil(text.length / PART_CHARS));
  if (part > parts) return `There are only ${parts} parts.`;
  const slice = text.slice((part - 1) * PART_CHARS, part * PART_CHARS);
  return parts === 1 ? slice : `${slice}\n\n[Part ${part} of ${parts}. Pass part=${part + 1} for more.]`;
}

const ok = (text: string) => ({ content: [{ type: 'text' as const, text }] });
const fail = (error: unknown) => ({
  content: [{ type: 'text' as const, text: error instanceof Error ? error.message : String(error) }],
  isError: true,
});

export function createTools(run: Run, library: Library) {
  const { signal } = run.abort;
  return createSdkMcpServer({
    name: 'harness',
    version: '0.1.0',
    tools: [
      tool(
        'web_fetch',
        'Read one web page as Markdown. Nothing is saved.',
        { url: z.string().url(), part: z.number().int().min(1).default(1) },
        async ({ url, part }) => {
          try {
            const page = await fetchPage(url, signal);
            return ok(`# ${page.title}\n\n${textPart(page.markdown, part)}`);
          } catch (error) {
            return fail(error);
          }
        },
        { alwaysLoad: true },
      ),
      tool(
        'web_scrape',
        'Save a web page, or several pages of the same site, to the library on disk. The user is asked which drive to use, so do not ask them yourself.',
        { url: z.string().url(), max_pages: z.number().int().min(1).max(50).default(1) },
        async ({ url, max_pages }) => {
          try {
            const drives = await writableDrives();
            const root = await run.ask(
              'Where should this be saved?',
              `Scrape ${max_pages === 1 ? 'one page' : `up to ${max_pages} pages`} from ${url}`,
              [
                ...drives.map((d) => ({
                  value: d.root,
                  label: d.root,
                  detail: `${d.freeGb.toFixed(0)} GB free`,
                })),
                { value: 'cancel', label: 'Cancel' },
              ],
            );
            if (!root || root === 'cancel') return ok('The user cancelled the scrape. Nothing was saved.');
            const saved: string[] = [];
            for await (const page of crawl(url, max_pages, signal)) {
              const file = await library.save(root, page);
              saved.push(`- ${page.title} (${file})`);
              run.emit({ type: 'notice', text: `Saved ${page.title}` });
            }
            return ok(`Saved ${saved.length} page(s) to ${root}${LIBRARY_FOLDER}:\n${saved.join('\n')}`);
          } catch (error) {
            return fail(error);
          }
        },
        { alwaysLoad: true },
      ),
      tool(
        'library_search',
        'Search every page scraped earlier, on all drives. Returns ids and short snippets.',
        { query: z.string(), limit: z.number().int().min(1).max(20).default(5) },
        async ({ query, limit }) => {
          const hits = await library.search(query, limit);
          if (hits.length === 0) return ok('No saved pages match.');
          return ok(hits.map((h) => `[${h.id}] ${h.title}\n${h.url}\n${h.snippet}`).join('\n\n'));
        },
        { alwaysLoad: true },
      ),
      tool(
        'library_read',
        'Read a saved page by the id that library_search returned.',
        { id: z.string(), part: z.number().int().min(1).default(1) },
        async ({ id, part }) => {
          const page = await library.read(id);
          return page ? ok(textPart(page.text, part)) : fail('No saved page has that id.');
        },
        { alwaysLoad: true },
      ),
    ],
  });
}
