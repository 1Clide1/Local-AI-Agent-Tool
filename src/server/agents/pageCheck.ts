import { errorText } from '../../shared/errors.js';
import { BROWSER_CHANNEL } from '../platform.js';
import { LOCAL_ONLY, startProxy } from '../web/publicProxy.js';

const ADDRESS = /\bhttps?:\/\/(?:localhost|127\.0\.0\.1):\d+(?:\/[\w\-./]*)?/i;
const WANTS_GRAPHS = /\b(?:graphs?|charts?|plots?|sparklines?)\b/i;
const OPEN_MS = 15_000;
/** Pages get this long to load their data. */
const LOAD_MS = 20_000;
const LOOK_EVERY_MS = 1_000;
const MOST_ERRORS = 4;

interface Seen {
  isLoading: boolean;
  isEmpty: boolean;
  graphs: number;
}

/** The page of a goal that can be opened on this computer, if it names one. */
export const pageOf = (goal: string): string | undefined => ADDRESS.exec(goal)?.[0].replace(/\.$/, '');

/** Runs in the page. A canvas only counts once something is drawn on it. */
const LOOK = `(() => {
  const text = document.body?.innerText ?? '';
  const isDrawn = (canvas) => { try { return canvas.width > 0 && canvas.height > 0 && canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data.some((value) => value !== 0); } catch { return true; } };
  const graphs = [...document.querySelectorAll('canvas')].filter(isDrawn).length + [...document.querySelectorAll('svg')].filter((svg) => svg.clientWidth > 60 && svg.querySelector('path, polyline, line, rect')).length;
  return { isLoading: /\\bloading\\b[^\\n]{0,30}(?:\\.\\.\\.|…)/i.test(text), isEmpty: text.trim().length < 20 && graphs === 0, graphs };
})()`;

/**
 * Opens a page that agents built, in a hidden window that only reaches this computer, and says what is wrong with it. A program that builds
 * and starts can still show nothing, and an agent that only used curl does not notice. Returns nothing if the page is fine, or cannot be judged.
 */
export async function wrongWithPage(goal: string, signal: AbortSignal): Promise<string[]> {
  const address = pageOf(goal);
  if (!address) return [];
  const isUp = await fetch(address, { signal: AbortSignal.any([signal, AbortSignal.timeout(OPEN_MS)]) }).then(() => true, () => false);
  signal.throwIfAborted();
  if (!isUp) return [`nothing answers at ${address}. Start the app with run_in_background, leave it running, and report then`];
  const { chromium } = await import('playwright-core');
  const proxy = await startProxy(LOCAL_ONLY);
  try {
    const browser = await chromium.launch({ channel: BROWSER_CHANNEL, headless: true, chromiumSandbox: true, proxy: { server: proxy.url }, args: ['--proxy-bypass-list=<-loopback>'] });
    try {
      const page = await browser.newPage();
      const errors = new Set<string>();
      const outside = new Set<string>();
      page.on('pageerror', (error) => errors.add(error.message));
      // Libraries catch their own errors and only write them here. What could not be loaded is told below, with its address.
      page.on('console', (message) => {
        if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) errors.add(message.text());
      });
      page.on('request', (request) => {
        if (/^https?:/i.test(request.url()) && !ADDRESS.test(request.url())) outside.add(request.url());
      });
      page.on('response', (response) => {
        if (response.status() >= 400 && ADDRESS.test(response.url()) && !response.url().endsWith('/favicon.ico')) errors.add(`${response.url()} answers with ${response.status()}`);
      });
      await page.goto(address, { waitUntil: 'domcontentloaded', timeout: OPEN_MS });
      const wantsGraphs = WANTS_GRAPHS.test(goal);
      let seen: Seen;
      const until = Date.now() + LOAD_MS;
      do {
        await page.waitForTimeout(LOOK_EVERY_MS);
        signal.throwIfAborted();
        seen = await page.evaluate<Seen>(LOOK);
      } while ((seen.isLoading || seen.isEmpty || (wantsGraphs && seen.graphs === 0)) && Date.now() < until);
      // This window has no internet, so a page that loads something from there looks broken only here.
      if (outside.size > 0) return [];
      const found = [...errors].slice(0, MOST_ERRORS).map((error) => `an error: ${error.slice(0, 300)}`);
      if (seen.isEmpty) found.push('the page is empty');
      else if (seen.isLoading) found.push(`it still says that it is loading after ${LOAD_MS / 1000} seconds`);
      if (wantsGraphs && seen.graphs === 0) found.push('there is no graph on it with anything drawn');
      return found;
    } finally {
      await browser.close();
    }
  } catch (error) {
    signal.throwIfAborted();
    console.warn(`The page could not be checked: ${errorText(error)}`);
    return [];
  } finally {
    proxy.close();
  }
}

export const fixPage = (address: string, wrong: string[]): string =>
  `The app opened ${address} in a real browser and saw: ${wrong.join('; ')}. Find the reason in the code of the page and the server, compare the names of the fields that the server sends with those that the page reads, fix it, build, restart the server, and check again.`;
