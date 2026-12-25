import { Agent, fetch } from 'undici';
import { assertPublicUrl, publicLookup } from './guard.js';
import { htmlToPage, type Page } from './page.js';

const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 20_000;
const MAX_REDIRECTS = 5;
const CACHE_MS = 15 * 60_000;
const USER_AGENT = 'qwen-harness/0.1';

const dispatcher = new Agent({ connect: { lookup: publicLookup } });
const recent = new Map<string, { page: Page; at: number }>();

async function download(raw: string, signal?: AbortSignal): Promise<{ url: string; type: string; body: string }> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  let url = assertPublicUrl(raw);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetch(url, {
      dispatcher,
      redirect: 'manual',
      headers: { 'user-agent': USER_AGENT, accept: 'text/html,text/plain,application/json;q=0.9,*/*;q=0.5' },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      url = assertPublicUrl(new URL(location, url).href);
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`HTTP ${response.status} from ${url.href}`);
    }
    const type = response.headers.get('content-type') ?? '';
    if (type && !/text\/|json|xml/i.test(type)) {
      await response.body?.cancel();
      throw new Error(`Unsupported content type: ${type}`);
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body ?? []) {
      size += chunk.byteLength;
      if (size > MAX_BYTES) throw new Error('Page is larger than 5 MB');
      chunks.push(chunk);
    }
    const charset = /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? 'utf-8';
    let decoder: TextDecoder;
    try {
      decoder = new TextDecoder(charset);
    } catch {
      decoder = new TextDecoder();
    }
    return { url: url.href, type, body: decoder.decode(Buffer.concat(chunks)) };
  }
  throw new Error('Too many redirects');
}

export async function fetchPage(url: string, signal?: AbortSignal): Promise<Page> {
  const cached = recent.get(url);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.page;
  const { url: finalUrl, type, body } = await download(url, signal);
  const page = /html/i.test(type)
    ? htmlToPage(body, finalUrl)
    : { url: finalUrl, title: finalUrl, markdown: body, links: [] };
  if (recent.size >= 50) recent.delete(recent.keys().next().value!);
  recent.set(url, { page, at: Date.now() });
  return page;
}

/** Parses the rules robots.txt gives to all crawlers. The longest match wins. */
export function robotsAllows(robots: string, pathname: string): boolean {
  let applies = false;
  let inAgents = false;
  let best = { length: -1, allow: true };
  for (const line of robots.split(/\r?\n/)) {
    const match = /^\s*(user-agent|allow|disallow)\s*:\s*([^#]*)/i.exec(line);
    if (!match) continue;
    const key = match[1]!.toLowerCase();
    const value = match[2]!.trim();
    if (key === 'user-agent') {
      applies = (inAgents && applies) || value === '*';
      inAgents = true;
      continue;
    }
    inAgents = false;
    if (!applies || !value) continue;
    const pattern = value.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*+/g, '.*').replace(/\$(?!$)/g, '\\$');
    if (new RegExp(`^${pattern}`).test(pathname) && value.length >= best.length) {
      best = { length: value.length, allow: key === 'allow' };
    }
  }
  return best.allow;
}

/** Breadth-first crawl that stays on the starting site and respects robots.txt. */
export async function* crawl(start: string, maxPages: number, signal?: AbortSignal): AsyncGenerator<Page> {
  const origin = new URL(start).origin;
  const robots = await download(`${origin}/robots.txt`, signal).then((r) => r.body, () => '');
  const queue = [start];
  const seen = new Set(queue);
  let saved = 0;
  while (queue.length > 0 && saved < maxPages) {
    signal?.throwIfAborted();
    const url = queue.shift()!;
    const { pathname, search } = new URL(url);
    if (!robotsAllows(robots, pathname + search)) {
      if (url === start) throw new Error('This site’s robots.txt does not allow scraping that page');
      continue;
    }
    let page: Page;
    try {
      page = await fetchPage(url, signal);
    } catch (error) {
      if (url === start) throw error;
      continue;
    }
    saved++;
    yield page;
    if (maxPages === 1) return;
    for (const link of page.links) {
      if (seen.size < 2000 && !seen.has(link) && new URL(link).origin === origin) {
        seen.add(link);
        queue.push(link);
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}
