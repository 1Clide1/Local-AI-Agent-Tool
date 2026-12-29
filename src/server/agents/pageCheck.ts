import type { Page } from 'playwright-core';
import { errorText } from '../../shared/errors.js';
import { BROWSER_CHANNEL } from '../platform.js';
import { LOCAL_ONLY, startProxy } from '../web/publicProxy.js';
import { IS_DRAWN } from './pageGraphs.js';

const ADDRESS = /\bhttps?:\/\/(?:localhost|127\.0\.0\.1):\d+(?:\/[\w\-./]*)?/i;
const WANTS_GRAPHS = /\b(?:graphs?|charts?|plots?|sparklines?)\b/i;
const OPEN_MS = 15_000;
/** Pages get this long to load their data. */
const LOAD_MS = 20_000;
const LOOK_EVERY_MS = 1_000;
const VIEW = { width: 1280, height: 900 };
const MOST_ERRORS = 4;
/** As much of the text of a page as the second look gets to read. */
const SHOWN_CHARS = 2_500;
/** One long name that is cut off is fine. */
const MOST_CUT = 3;
/** A page works without pictures and fonts from the internet, but not without these. */
const NEEDED = new Set(['script', 'stylesheet', 'fetch', 'xhr', 'document']);
const HIDE_MISSING = `for (const image of document.images) if (!image.naturalWidth) image.style.visibility = 'hidden';`;

const WANTS_DARK = /\b(?:dark (?:mode|theme)|(?:light|dark) and (?:a )?(?:light|dark)|(?:light|dark)[ /-](?:light|dark) mode)\b/i;
/** Only things that go up belong on the page, such as "the 10 stocks that are rising the most". */
const WANTS_RISING = /\b(?:rising|gaining|growing|gainers?|winners)\b/i;
const ALSO_FALLING = /\b(?:fall\w*|los(?:ing|ers?|es)|declin\w*|drop\w*|down)\b/i;
const FALLS = /[-−–]\s?\d+(?:[.,]\d+)?\s?%/g;
/** Texts with a fall on a page that should only show what rises. */
export const fallsIn = (goal: string, text: string): string[] => (WANTS_RISING.test(goal) && !ALSO_FALLING.test(goal) ? [...new Set(text.match(FALLS) ?? [])] : []);

/** Runs in the page. The colors that a visitor sees behind and in the texts, at places all over the window. */
const COLORS = `(() => {
  const behind = (e) => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c !== 'transparent' && !/, 0\\)$|\\/ 0\\)$/.test(c)) return c; } return 'none'; };
  const seen = [];
  for (let x = 1; x < 8; x++) for (let y = 1; y < 8; y++) { const e = document.elementFromPoint(innerWidth * x / 8, innerHeight * y / 8); if (e) seen.push(behind(e) + getComputedStyle(e).color); }
  return seen.join();
})()`;

/** Clicks the button for the dark mode. False if no color on the page changes. Undefined if there is no button that says what it is for. */
async function canChangeTheme(page: Page): Promise<boolean | undefined> {
  const button = page.getByRole('button', { name: /theme|dark|light|mode/i }).or(page.getByRole('switch', { name: /theme|dark|light|mode/i })).first();
  if ((await button.count()) === 0 || !(await button.isVisible())) return undefined;
  const before = await page.evaluate<string>(COLORS);
  await button.click({ timeout: 3_000 });
  // Colors may fade.
  await page.waitForTimeout(700);
  if ((await page.evaluate<string>(COLORS)) !== before) return true;
  // It opened a list to choose from.
  if ((await page.getByRole('menuitem').or(page.getByRole('option')).or(page.getByRole('menuitemradio')).count()) > 0) return undefined;
  return false;
}

interface Seen {
  isLoading: boolean;
  isEmpty: boolean;
  graphs: number;
  /** What a visitor can read. */
  text: string;
  /** Texts of which less than half can be read, and how many there are. */
  cut: string[];
  cutCount: number;
}

/** The page of a goal that can be opened on this computer, if it names one. */
export const pageOf = (goal: string): string | undefined => ADDRESS.exec(goal)?.[0].replace(/\.$/, '');

/** Runs in the page. A canvas only counts once something is drawn on it. */
const LOOK = `(() => {
  const text = document.body?.innerText ?? '';
  const isDrawn = ${IS_DRAWN};
  const graphs = [...document.querySelectorAll('canvas')].filter(isDrawn).length + [...document.querySelectorAll('svg')].filter((svg) => svg.clientWidth > 60 && svg.querySelector('path, polyline, line, rect')).length;
  const cut = [...document.querySelectorAll('body *')].filter((e) => e.clientWidth > 0 && e.scrollWidth > e.clientWidth * 2 && getComputedStyle(e).textOverflow === 'ellipsis' && e.children.length === 0).map((e) => e.textContent.trim().slice(0, 40)).filter(Boolean);
  return { isLoading: /\\bloading\\b[^\\n]{0,30}(?:\\.\\.\\.|…)/i.test(text), isEmpty: text.trim().length < 20 && graphs === 0, graphs, text: text.replace(/[ \\t]*\\n\\s*/g, ' | ').slice(0, ${SHOWN_CHARS}), cut: [...new Set(cut)].slice(0, 4), cutCount: cut.length };
})()`;

/**
 * Opens a page that agents built, in a hidden window that only reaches this computer, and says what is wrong with it. A page that is fine gets a picture for the README. A program that builds
 * and starts can still show nothing, and an agent that only used curl does not notice. Finds nothing if the page is fine, or cannot be judged.
 */
export async function wrongWithPage(goal: string, signal: AbortSignal): Promise<{ wrong: string[]; picture?: Buffer; text?: string }> {
  const address = pageOf(goal);
  if (!address) return { wrong: [] };
  const isUp = await fetch(address, { signal: AbortSignal.any([signal, AbortSignal.timeout(OPEN_MS)]) }).then(() => true, () => false);
  signal.throwIfAborted();
  if (!isUp) return { wrong: [`nothing answers at ${address}. Start the app with run_in_background, leave it running, and report then`] };
  const { chromium } = await import('playwright-core');
  const proxy = await startProxy(LOCAL_ONLY);
  try {
    const browser = await chromium.launch({ channel: BROWSER_CHANNEL, headless: true, chromiumSandbox: true, proxy: { server: proxy.url }, args: ['--proxy-bypass-list=<-loopback>'] });
    try {
      const page = await browser.newPage({ viewport: VIEW });
      const errors = new Set<string>();
      const outside = new Set<string>();
      page.on('pageerror', (error) => errors.add(error.message));
      // Libraries catch their own errors and only write them here. What could not be loaded is told below, with its address.
      page.on('console', (message) => {
        if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) errors.add(message.text());
      });
      page.on('request', (request) => {
        if (/^https?:/i.test(request.url()) && !ADDRESS.test(request.url()) && NEEDED.has(request.resourceType())) outside.add(request.url());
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
      if (outside.size > 0) return { wrong: [] };
      const found = [...errors].slice(0, MOST_ERRORS).map((error) => `an error: ${error.slice(0, 300)}`);
      if (seen.isEmpty) found.push('the page is empty');
      else if (seen.isLoading) found.push(`it still says that it is loading after ${LOAD_MS / 1000} seconds`);
      if (wantsGraphs && seen.graphs === 0) found.push('there is no graph on it with anything drawn');
      if (seen.cutCount >= MOST_CUT) found.push(`${seen.cutCount} texts are cut off so much that nobody can read them, at a width of ${VIEW.width}: ${seen.cut.join(', ')}. Give them more room`);
      const falls = fallsIn(goal, seen.text);
      if (falls.length > 0) found.push(`it shows entries that fall (${falls.slice(0, 4).join(', ')}), although the goal wants the ones that rise. Either the change is for another time than the one that they were chosen by, or falling ones are not left out. Choose, sort and show by one and the same value`);
      if (found.length > 0) return { wrong: found };
      // One picture takes a moment, because the page is open anyway. A moving one would take many and be far larger.
      await page.evaluate(HIDE_MISSING);
      const picture = await page.screenshot({ type: 'jpeg', quality: 80 });
      if (WANTS_DARK.test(goal) && (await canChangeTheme(page).catch(() => undefined)) === false) {
        return { wrong: ['the button for the light and dark mode changes no color at all. Look whether the class or attribute that it sets is the one that the CSS uses, and whether colors such as bg-background are defined for this version of Tailwind'] };
      }
      return { wrong: [], picture, text: `${seen.text}${seen.graphs > 0 ? `\n(The app counted ${seen.graphs} graphs with something drawn in them. A visitor sees them, and they are not in this text.)` : ''}` };
    } finally {
      await browser.close();
    }
  } catch (error) {
    signal.throwIfAborted();
    console.warn(`The page could not be checked: ${errorText(error)}`);
    return { wrong: [] };
  } finally {
    proxy.close();
  }
}

export const fixPage = (address: string, wrong: string[]): string =>
  `The app opened ${address} in a real browser and saw: ${wrong.join('; ')}. Find the reason in the code of the page and the server, compare the names of the fields that the server sends with those that the page reads, fix it, build, restart the server, and check again.`;
