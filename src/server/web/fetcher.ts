import { Agent, fetch, type Response } from 'undici';
import { assertPublicUrl, publicLookup } from './guard.js';
import { htmlToPage, type Page } from './page.js';
import { toError } from '../../shared/errors.js';

const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 20_000;
const MAX_REDIRECTS = 5;
const CACHE_MS = 15 * 60_000;
const USER_AGENT = 'local-ai-agent/0.1';

/** An error for pages that answer with a failure, such as 404. */
export class HttpStatusError extends Error {
  constructor(
    readonly status: number,
    url: string,
  ) {
    super(`HTTP ${status} from ${url}`);
  }
}

const dispatcher = new Agent({ connect: { lookup: publicLookup } });
const recent = new Map<string, { page: Page; at: number }>();

const NO_CONNECTION = /ENOTFOUND|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH|ENETDOWN/;

/** Says in plain words that a site or the internet cannot be reached. Other errors stay as they are. */
export function explain(error: Error, host: string): Error {
  const { code = '' } = (error.cause ?? {}) as { code?: string };
  if (!NO_CONNECTION.test(code)) return error;
  return new Error(`Could not reach ${host}. Check the internet connection. Everything except web features and downloads works without it.`, { cause: error });
}

/** Opens a public address, checking every redirect. The caller must read or cancel the body. */
export async function openPublic(raw: string, timeoutMs: number, signal?: AbortSignal, extraHeaders: Record<string, string> = {}) {
  const timeout = AbortSignal.timeout(timeoutMs);
  let url = assertPublicUrl(raw);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetch(url, {
      dispatcher,
      redirect: 'manual',
      headers: { 'user-agent': USER_AGENT, accept: 'text/html,text/plain,application/json;q=0.9,*/*;q=0.5', ...extraHeaders },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    }).catch((error: unknown) => {
      throw explain(toError(error), url.hostname);
    });
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      url = assertPublicUrl(new URL(location, url).href);
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new HttpStatusError(response.status, url.href);
    }
    return { url: url.href, response };
  }
  throw new Error('Too many redirects');
}

/** Like `download`, but tries a second time if the connection fails. For services that are nearly always there. */
export async function downloadReliably(url: string, signal?: AbortSignal): ReturnType<typeof download> {
  return download(url, signal).catch((error: unknown) => {
    if (signal?.aborted || error instanceof HttpStatusError) throw error;
    return download(url, signal);
  });
}

/** Reads an answer and stops as soon as it is larger than allowed. */
export async function readBody(response: Response, maxBytes: number, tooLarge: string): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const body: AsyncIterable<Uint8Array> | null = response.body;
  for await (const chunk of body ?? []) {
    size += chunk.byteLength;
    if (size > maxBytes) throw new Error(tooLarge);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Downloads text, up to 5 MB. */
export async function download(raw: string, signal?: AbortSignal): Promise<{ url: string; type: string; body: string }> {
  const { url, response } = await openPublic(raw, TIMEOUT_MS, signal);
  const type = response.headers.get('content-type') ?? '';
  if (type && !/text\/|json|xml/i.test(type)) {
    await response.body?.cancel();
    throw new Error(`Unsupported content type: ${type}`);
  }
  const bytes = await readBody(response, MAX_BYTES, 'Page is larger than 5 MB');
  const charset = /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? 'utf-8';
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(charset);
  } catch {
    decoder = new TextDecoder();
  }
  return { url, type, body: decoder.decode(bytes) };
}

/** Loads a page and returns its readable text, title and media. */
export async function fetchPage(url: string, signal?: AbortSignal): Promise<Page> {
  const cached = recent.get(url);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.page;
  const { url: finalUrl, type, body } = await download(url, signal);
  const page = /html/i.test(type)
    ? htmlToPage(body, finalUrl)
    : { url: finalUrl, title: finalUrl, markdown: body, links: [], videos: [], images: [] };
  const [oldest] = recent.keys();
  if (oldest !== undefined && recent.size >= 50) recent.delete(oldest);
  recent.set(url, { page, at: Date.now() });
  return page;
}

interface RobotsRule {
  allow: boolean;
  pattern: string;
}

/** Rules for this crawler: the groups that name it, or else the groups for all crawlers. */
function robotsRules(robots: string, agent: string): RobotsRule[] {
  const groups: { agents: string[]; rules: RobotsRule[] }[] = [];
  let readingAgents = false;
  for (const line of robots.split(/\r?\n/)) {
    const [, name, text = ''] = /^\s*(user-agent|allow|disallow)\s*:\s*([^#]*)/i.exec(line) ?? [];
    if (!name) continue;
    const key = name.toLowerCase();
    const value = text.trim();
    if (key === 'user-agent') {
      if (!readingAgents) groups.push({ agents: [], rules: [] });
      groups.at(-1)?.agents.push(value.toLowerCase());
      readingAgents = true;
    } else {
      readingAgents = false;
      if (value) groups.at(-1)?.rules.push({ allow: key === 'allow', pattern: value });
    }
  }
  const named = groups.filter((g) => g.agents.includes(agent));
  return (named.length ? named : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules);
}

/**
 * Whether an address begins like a rule, in which * stands for anything and $ for the end. It goes through the address once. As a regular
 * expression, a rule with many stars would take hours, and a website could stop the whole app with it.
 */
function matchesRule(pattern: string, address: string): boolean {
  const isWhole = pattern.endsWith('$');
  const [first = '', ...rest] = (isWhole ? pattern.slice(0, -1) : pattern).split('*');
  if (!address.startsWith(first)) return false;
  const last = isWhole ? rest.pop() : undefined;
  let at = first.length;
  for (const part of rest) {
    const found = address.indexOf(part, at);
    if (found < 0) return false;
    at = found + part.length;
  }
  if (!isWhole) return true;
  return last === undefined ? at === address.length : address.length - last.length >= at && address.endsWith(last);
}

/** The longest matching rule wins, and "allow" wins a tie. */
export function robotsAllows(robots: string, pathname: string, agent = 'local-ai-agent'): boolean {
  let best = { length: -1, allow: true };
  for (const { allow, pattern } of robotsRules(robots, agent)) {
    if (!matchesRule(pattern, pathname)) continue;
    if (pattern.length > best.length || (pattern.length === best.length && allow)) best = { length: pattern.length, allow };
  }
  return best.allow;
}

/** Remembers each site's robots.txt for the length of one crawl. */
function robotsChecker(signal?: AbortSignal): (url: string) => Promise<boolean> {
  const byOrigin = new Map<string, Promise<string>>();
  return async (raw) => {
    const { origin, pathname, search } = new URL(raw);
    let robots = byOrigin.get(origin);
    if (!robots) {
      robots = download(`${origin}/robots.txt`, signal).then(
        (r) => r.body,
        (error: unknown) => {
          // A missing file means no rules. If it cannot be read, assume scraping is not allowed.
          if (error instanceof HttpStatusError && error.status < 500) return '';
          return 'User-agent: *\nDisallow: /';
        },
      );
      byOrigin.set(origin, robots);
    }
    return robotsAllows(await robots, pathname + search);
  };
}

/** Breadth-first crawl that stays on the starting site and respects robots.txt. */
export async function* crawl(start: string, maxPages: number, signal?: AbortSignal): AsyncGenerator<Page> {
  const allowed = robotsChecker(signal);
  let origin: string | undefined;
  const queue = [start];
  const seen = new Set(queue);
  const visited = new Set<string>();
  for (let url = queue.shift(); url !== undefined && visited.size < maxPages; url = queue.shift()) {
    signal?.throwIfAborted();
    const isStart = origin === undefined;
    let page: Page;
    try {
      if (!(await allowed(url))) throw new Error('This site’s robots.txt does not allow scraping that page');
      page = await fetchPage(url, signal);
      // The page may have redirected somewhere with different rules.
      if (page.url !== url && !(await allowed(page.url))) {
        throw new Error('This site’s robots.txt does not allow scraping that page');
      }
    } catch (error) {
      if (isStart) throw error;
      continue;
    }
    // A redirect from the first page, such as http to https, decides which site this is.
    origin ??= new URL(page.url).origin;
    if (new URL(page.url).origin !== origin || visited.has(page.url)) continue;
    visited.add(page.url);
    yield page;
    if (visited.size >= maxPages) return;
    for (const link of page.links) {
      if (seen.size < 2000 && !seen.has(link) && new URL(link).origin === origin) {
        seen.add(link);
        queue.push(link);
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}
