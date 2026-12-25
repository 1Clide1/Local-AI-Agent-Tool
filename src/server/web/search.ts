import domino from '@mixmark-io/domino';
import { download } from './fetcher.js';

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

export function parseResults(html: string): SearchResult[] {
  const doc = domino.createDocument(html, true);
  const results: SearchResult[] = [];
  for (const item of Array.from(doc.querySelectorAll('.result'))) {
    const link = item.querySelector('a.result__a');
    if (!link || item.className.includes('result--ad')) continue;
    const href = new URL(link.getAttribute('href') ?? '', 'https://duckduckgo.com');
    // Results link through a redirect that carries the real address.
    const url = href.searchParams.get('uddg') ?? href.href;
    if (/^https?:/.test(url)) {
      results.push({ title: clean(link.textContent), url, snippet: clean(item.querySelector('.result__snippet')?.textContent) });
    }
  }
  return results;
}

const NO_READERS = /(^|\.)(reddit\.com|redd\.it|google\.com|yandex\.(com|ru))$/i;

/** Sites that turn away programs, so trying only wastes time. Google's other services are not affected. */
export function blocksReaders(address: string): boolean {
  const { hostname, pathname } = new URL(address);
  if (!NO_READERS.test(hostname)) return false;
  return !/(^|\.)(google|yandex)\./i.test(hostname) || pathname.startsWith('/search');
}

/** Searches the user can open in their own browser. These sites do not allow automated searches. */
export function browserSearchLinks(query: string): string {
  const q = encodeURIComponent(query);
  return [
    `Google: https://www.google.com/search?q=${q}`,
    `Yandex: https://yandex.com/search/?text=${q}`,
    `Reddit: https://www.reddit.com/search/?q=${q}`,
  ].join('\n');
}

/** `site` limits results to one website, such as "reddit.com". */
export function buildQuery(query: string, site?: string): string {
  return site ? `site:${site} ${query}` : query;
}

/** Searches with DuckDuckGo's no-script page, which needs no account or key. */
export async function searchWeb(query: string, limit: number, signal?: AbortSignal): Promise<SearchResult[]> {
  const { body } = await download(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, signal);
  const results = parseResults(body);
  if (results.length === 0 && /anomaly|challenge/i.test(body)) {
    throw new Error('The search site is blocking automated searches right now. Try again later or give a page address.');
  }
  return results.slice(0, limit);
}
