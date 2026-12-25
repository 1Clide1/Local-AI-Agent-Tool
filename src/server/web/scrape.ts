import type { Library } from '../library/library.js';
import { crawl } from './fetcher.js';
import { SnapshotTaker } from './snapshot.js';
import { downloadMedia } from './media.js';
import { errorText } from '../../shared/errors.js';

export type Content = 'text' | 'snapshot' | 'image' | 'video';

export interface ScrapeRequest {
  url: string;
  maxPages: number;
  root: string;
  contents: ReadonlySet<Content>;
}

export interface ScrapedPage {
  title: string;
  files: string[];
  problems: string[];
}

/** Per page. */
const MAX_IMAGES = 20;

const message = (error: unknown) => errorText(error).replace(/\n.*$/s, '');

/** Crawls a site and saves only the kinds of content that were asked for. */
export async function* scrape(
  { url, maxPages, root, contents }: ScrapeRequest,
  library: Library,
  signal?: AbortSignal,
): AsyncGenerator<ScrapedPage> {
  const snapshots = new SnapshotTaker();
  const seen = new Set<string>();
  try {
    for await (const page of crawl(url, maxPages, signal)) {
      const base = await library.pathFor(root, page);
      const media: string[] = [];
      const problems: string[] = [];
      if (contents.has('snapshot')) {
        try {
          await snapshots.take(page.url, `${base}.jpg`, signal);
          media.push(`${base}.jpg`);
        } catch (error) {
          signal?.throwIfAborted();
          problems.push(`Snapshot failed: ${message(error)}`);
        }
      }
      for (const kind of ['image', 'video'] as const) {
        if (!contents.has(kind)) continue;
        const links = kind === 'image' ? page.images.slice(0, MAX_IMAGES) : page.videos;
        if (links.length === 0) problems.push(`No directly linked ${kind} on this page`);
        for (const [index, link] of links.entries()) {
          if (seen.has(link)) continue;
          seen.add(link);
          try {
            media.push(await downloadMedia(kind, link, `${base}-${kind}${index + 1}`, signal));
          } catch (error) {
            signal?.throwIfAborted();
            problems.push(`${link}: ${message(error)}`);
          }
        }
      }
      const files = [...media];
      if (contents.has('text') || media.length > 0) {
        const markdown = contents.has('text') ? page.markdown : undefined;
        files.unshift(await library.save(root, { url: page.url, title: page.title, markdown, media }));
      }
      yield { title: page.title, files, problems };
    }
  } finally {
    await snapshots.close();
  }
}
