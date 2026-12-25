import domino from '@mixmark-io/domino';
import { z } from 'zod';
import { SEARCH_ENGINES, type SearchEngine } from '../../shared/searchEngines.js';
import { download } from './fetcher.js';

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

/** Reads the results from DuckDuckGo's page. */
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

const NO_READERS = /(^|\.)(reddit\.com|redd\.it|google\.com|bing\.com|yandex\.(com|ru))$/i;

/** Sites that turn away programs, so trying only wastes time. Google's other services are not affected. */
export function blocksReaders(address: string): boolean {
  const { hostname, pathname } = new URL(address);
  if (!NO_READERS.test(hostname)) return false;
  return !/(^|\.)(google|bing|yandex)\./i.test(hostname) || pathname.startsWith('/search');
}

/** `site` limits results to one website, such as "reddit.com". */
export function buildQuery(query: string, site?: string): string {
  return site ? `site:${site} ${query}` : query;
}

const wikipediaSchema = z.object({ query: z.object({ search: z.array(z.object({ title: z.string(), snippet: z.string() })) }) });

/** Reads the results from Wikipedia's answer. */
export function parseWikipedia(json: unknown): SearchResult[] {
  return wikipediaSchema.parse(json).query.search.map(({ title, snippet }) => ({
    title,
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}`,
    snippet: clean(domino.createDocument(snippet, true).body.textContent),
  }));
}

/** Asks one search engine. */
async function searchWith(engine: SearchEngine, query: string, site: string | undefined, limit: number, signal?: AbortSignal): Promise<SearchResult[]> {
  if (engine !== 'wikipedia') return searchWeb(buildQuery(query, engine === 'reddit' ? 'reddit.com' : site), limit, signal);
  const parameters = new URLSearchParams({ action: 'query', list: 'search', format: 'json', srsearch: query, srlimit: String(limit) });
  const { body } = await download(`https://en.wikipedia.org/w/api.php?${parameters}`, signal);
  return parseWikipedia(JSON.parse(body));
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

/** The same page can have slightly different addresses. */
const pageKey = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, '').replace(/[#?].*$/, '').replace(/\/$/, '').toLowerCase();

/** Lists each engine's results. Pages that several engines found come once, with a note. */
export function compareResults(found: { engine: SearchEngine; results: SearchResult[]; error?: string }[]): string {
  const finders = new Map<string, SearchEngine[]>();
  for (const { engine, results } of found) {
    for (const { url } of results) finders.set(pageKey(url), [...new Set([...(finders.get(pageKey(url)) ?? []), engine])]);
  }
  const shown = new Set<string>();
  return found.map(({ engine, results, error }) => {
    const lines = results.flatMap(({ title, url, snippet }) => {
      const key = pageKey(url);
      if (shown.has(key)) return [];
      shown.add(key);
      const others = (finders.get(key) ?? []).filter((other) => other !== engine);
      const note = others.length ? ` (also found by ${others.map((o) => SEARCH_ENGINES[o]).join(', ')})` : '';
      return [`${title}${note}\n${url}\n${snippet}`];
    });
    return `## ${SEARCH_ENGINES[engine]}\n${lines.length > 0 ? lines.join('\n\n') : (error ?? 'Nothing new.')}`;
  }).join('\n\n');
}

/** Asks all engines at the same time. One that fails does not hold up the others. */
export async function searchAll(engines: SearchEngine[], query: string, site: string | undefined, limit: number, signal?: AbortSignal): Promise<string> {
  const found = await Promise.all(engines.map(async (engine) => {
    try {
      return { engine, results: await searchWith(engine, query, site, limit, signal) };
    } catch (error) {
      return { engine, results: [], error: `Failed: ${error instanceof Error ? error.message : String(error)}` };
    }
  }));
  const failure = found.find((f) => 'error' in f && f.error);
  if (failure && found.every((f) => 'error' in f)) throw new Error(failure.error);
  return compareResults(found);
}
