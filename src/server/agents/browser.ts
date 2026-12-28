import { setTimeout as pause } from 'node:timers/promises';
import type { BrowserContext, Locator, Page, Request } from 'playwright-core';
import type { PromptOption } from '../../shared/types.js';
import type { MarketChart } from '../../shared/market.js';
import { BROWSER_DIR } from '../config.js';
import { errorText } from '../../shared/errors.js';
import { BROWSER_CHANNEL, hasScreen } from '../platform.js';
import { LOCAL_ONLY, startProxy, type Proxy } from '../web/publicProxy.js';
import { Watch, readCards } from './watch.js';
import { graphsOn } from './pageGraphs.js';
import { describeChange, describePage, findOnPage, type Line } from './pageText.js';

const TOUCHES = new Set<BrowserStep['action']>(['click', 'type', 'choose']);
const PAGE_TIMEOUT_MS = 30_000;
const ACTION_TIMEOUT_MS = 8_000;
/** A page counts as finished when nothing on it changed for this long. Pages that never rest are not waited for. */
const QUIET_MS = 200;
const QUIET_TIMEOUT_MS = 1_500;
/** A click or key that leads to another page asks for it within this time, also on a busy computer. */
const LEAVE_MS = 300;
const ARRIVE_MS = 10_000;
const MOST_TRIES = 1;
const SAY_WHEN_DONE = 'When you are done, just write or say so below, such as "done", or say what they should do next. To go on without it, say "skip".';
const LOOK_EVERY_MS = 2_000;
const MAX_WATCH_S = 180;
/** Websites that want to see a person first. That is never the agent's job. */
const PERSON_CHECK = /just a moment|attention required|verify(ing)? (that )?you are (a )?human|are you (a )?(human|robot)|security (check|verification)|checking your browser/i;
/** Runs in every page of the window. Only says that something was used, never what. */
const WATCH_HANDS = `for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => window.agentWindowTouched?.(), { capture: true, passive: true });`;
/** Pages that exist for signing in, also those of Google, Apple and others. */
const LOGIN_HOST = /^(accounts|login|signin|auth|sso|appleid)\./i;
const LOGIN_PATH = /\/(log-?in|sign-?in|sign-?on|sso|oauth2?|authorize|authenticate|auth)(\/|$|\?)/i;
/** Only a window for signing in offers these. */
const LOGIN_OFFERS = /\b(continue|log ?in|sign ?in) with (google|apple|x|twitter|discord|facebook|github|email|phantom|a wallet|wallet)\b/i;
const LOGIN_WORDS = /\b(log ?in|sign ?in|connect (a |your )?wallet)\b/i;
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i;

export interface BrowserStep {
  action: 'open' | 'read' | 'find' | 'click' | 'type' | 'choose' | 'press' | 'scroll' | 'back' | 'login' | 'watch';
  url?: string;
  ref?: string;
  text?: string;
  seconds?: number;
  /** Heading of the list to watch. */
  list?: string;
}

export interface BrowserCall extends BrowserStep {
  /** More steps right after this one, on the same page. */
  then?: BrowserStep[];
}

/** Shows a question to the user. Set `warning` for one that no setting may skip. */
export type Ask = (title: string, body: string, options: PromptOption[], warning?: string) => Promise<string | undefined>;

interface Target {
  /** What a person would call the element. */
  name: string;
  isSecret: boolean;
  /** Using it sends something to the website. */
  sends: boolean;
}

const SENDS_WORDS =
  /\b(buy|sell|order|pay|purchase|check ?out|subscribe|donate|bid|transfer|withdraw|deposit|swap|stake|send|post|publish|tweet|reply|comment|submit|save|update|apply|delete|remove|cancel|confirm|accept|agree|allow|authorize|approve|connect|grant|enable|disable|sign ?up|register|join|create|upload|invite|follow|like|vote|rate|book|reserve)\b/i;

/** Runs inside the page. Looks at the element that is used, and at its form. */
function describeElement(element: Element): { name: string; type: string; autocomplete: string; hint: string; form: 'none' | 'search' | 'sends'; isLink: boolean } {
  const control = element.closest('button, a, input, select, textarea, [role]') ?? element;
  const labels = control instanceof HTMLInputElement ? [...(control.labels ?? [])].map((l) => l.textContent).join(' ') : '';
  const name = [control.getAttribute('aria-label'), labels, control instanceof HTMLInputElement && ['submit', 'button'].includes(control.type) ? control.value : control.textContent, control.getAttribute('title'), control.getAttribute('placeholder')];
  const form = control.closest('form');
  const fields = form ? [...form.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]), textarea, select')] : [];
  const isSearch = form !== null && (form.getAttribute('role') === 'search' || form.closest('[role=search]') !== null || (form.method === 'get' && fields.length <= 2 && !form.querySelector('input[type=password]')));
  return {
    name: name.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().slice(0, 120),
    type: control.getAttribute('type') ?? '',
    autocomplete: control.getAttribute('autocomplete') ?? '',
    hint: `${control.getAttribute('name') ?? ''} ${control.id}`,
    isLink: control instanceof HTMLAnchorElement && control.hasAttribute('href'),
    form: form === null ? 'none' : isSearch ? 'search' : 'sends',
  };
}

const SECRET_FIELD = /password|passwd|passcode|one-time|\botp\b|2fa|\bpin\b|cc-|card.?(number|no)|cvc|cvv|security.?code|\bssn\b|iban|routing|seed.?phrase|recovery.?phrase|private.?key|api.?(key|secret)/i;

async function lookAt(locator: Locator): Promise<Target> {
  const seen = await locator.evaluate(describeElement, undefined, { timeout: ACTION_TIMEOUT_MS });
  const isSubmit = seen.type === 'submit' || seen.type === 'image' || seen.type === '';
  return {
    name: seen.name || 'an element without a name',
    isSecret: seen.type === 'password' || SECRET_FIELD.test(`${seen.autocomplete} ${seen.hint} ${seen.name}`),
    // A button without a name could do anything.
    sends: SENDS_WORDS.test(seen.name) || (seen.form === 'sends' && isSubmit) || (seen.name === '' && !seen.isLink),
  };
}

interface Window {
  context: BrowserContext;
  proxy: Proxy;
}

/** The windows of one mission. All its agents share them, and so the logins of the user. */
class Windows {
  web?: Promise<Window>;
  /** Opens only pages on this computer, such as a program that the agents are building. */
  preview?: Promise<Window>;
  /** Websites where the app brought up a login or a check by itself. Once is enough. */
  readonly broughtUp = new Set<string>();
  /** Open while the user works in the window. Ends when the user says so, and never by itself. */
  users?: Promise<unknown>;
  /** How many agents do something in the window at this moment. Their clicks look the same as those of a person. */
  acting = 0;
}

/** What an agent gets to know about a page. */
export interface Seen {
  text: string;
  source: string;
  /** What the app itself found out. It is no text of the website, so the agent can trust it. */
  fromApp?: string;
}

/**
 * The browser window of the main agent. It has cookies of its own, cannot reach the home network or this app, and leaves
 * everything that sends something, and every login, to the user.
 */
export class AgentBrowser {
  private page?: Page;
  /** Grows with every new page, also when its address is the same. */
  private visit = 0;
  /** The page asked to sign in the last time too, so it is no news. */
  private askedToSignIn = false;
  private readonly watched = new WeakSet<Page>();
  /** The user does not want to do anything on this website. */
  private isRefused = false;
  /** The user is busy with a login, which can open a window of its own. */
  private isUsers = false;
  /** What the agent knows about the page that is open. */
  private known?: { visit: number; lines: Line[] };

  constructor(private readonly ask: Ask, private readonly onScreenshot?: (page: Page) => Promise<void>, private readonly isHidden = !hasScreen(), private readonly windows = new Windows(), private readonly main?: AgentBrowser, private readonly onWatched?: (chart: MarketChart) => void) {}

  /** A tab of its own for a sub-agent, in the same window. */
  tab(ask: Ask): AgentBrowser {
    return new AgentBrowser(ask, undefined, this.isHidden, this.windows, this, this.onWatched);
  }

  /** The page waits for something that only the user can do. */
  async needsUser(): Promise<boolean> {
    const { page } = this;
    if (!page || page.isClosed() || this.isRefused) return false;
    return (await this.wantsPerson(page)) || (await this.wantsLogin(page));
  }

  /** Does one or more things and returns what the page looks like afterwards. */
  async use({ then: more = [], ...first }: BrowserCall): Promise<Seen> {
    while (this.windows.users) await this.windows.users;
    this.windows.acting++;
    try {
      return await this.useNow([first, ...more]);
    } finally {
      this.windows.acting--;
    }
  }

  /** The user works in the window, so the agents wait until the user says that they can go on. */
  takeOver(): void {
    this.windows.users ??= this.ask('Your turn: the browser window is yours', `You are using the agents' window, so they have stopped. ${SAY_WHEN_DONE}`, []).finally(() => (this.windows.users = undefined));
  }

  private async useNow(steps: BrowserStep[]): Promise<Seen> {
    let note = '';
    for (const [i, step] of steps.entries()) {
      const before = this.visit;
      const answer = await this.doStep(step).catch(async (error: unknown) => {
        // The user may have clicked in the window too, and a login is in the way now.
        const handed = await this.bringUpUser().catch(() => '');
        if (handed) {
          note = handed;
          return undefined;
        }
        // What was done before stays done, and the agent has to know where it is now.
        if (i === 0) throw error;
        note = `Step ${i + 1} of ${steps.length} failed: ${errorText(error).split('\n')[0] ?? ''}\n`;
      });
      if (answer) return answer;
      if (note) break;
      this.currentPage(); // a click can have opened a new tab
      if (this.visit !== before && step.action !== 'open' && i < steps.length - 1) {
        note = `Another page opened after step ${i + 1} of ${steps.length}, so the other steps were left out. Its refs are new.\n`;
        break;
      }
    }
    note += await this.bringUpUser();
    let seen = await this.look(steps.at(-1)?.action === 'read');
    if (this.askedToSignIn) {
      // It can appear while the page is being read.
      const late = await this.bringUpUser();
      note += late;
      if (late) seen = await this.look(true);
    }
    return note ? { ...seen, text: note + seen.text } : seen;
  }

  /**
   * A login or a check for people is up, so the user is asked at once. Small models would rather make up a password. Returns what
   * the agent should know about it.
   */
  private async bringUpUser(): Promise<string> {
    await this.settle(this.currentPage());
    const page = this.currentPage();
    const isCheck = await this.wantsPerson(page);
    if (!isCheck && !(await this.isLoginPage(page))) return '';
    const key = `${isCheck ? 'check' : 'login'} ${new URL(page.url()).host}`;
    if (this.windows.broughtUp.has(key)) return '';
    this.windows.broughtUp.add(key);
    const problem = await this.letUserSignIn(page);
    if (problem) return `${problem}\n`;
    // After the check, the login may come right away.
    return `The user ${isCheck ? 'passed the check' : 'signed in'}. Go on with the goal.\n${isCheck ? await this.bringUpUser() : ''}`;
  }

  /** One step. Returns a text if there is something else to say than what the page looks like. */
  private async doStep(step: BrowserStep): Promise<Seen | undefined> {
    const isTouch = TOUCHES.has(step.action) || (step.action === 'press' && step.text !== 'Escape');
    if (isTouch && this.page && (await this.isLoginPage(this.currentPage()))) throw new Error('This is a login, and logins belong to the user. Agents never click or type there. Use action "login", so that the user can do it.');
    if (step.action === 'open') await this.open(step.url ?? '');
    // A sub-agent starts where the main agent is.
    else if (!this.page && this.main?.page && !this.main.page.isClosed()) await this.open(this.main.page.url());
    const page = this.currentPage();
    switch (step.action) {
      case 'open':
      case 'read':
        break;
      case 'find':
        return { text: findOnPage(await this.snapshot(page), step.text ?? ''), source: page.url(), fromApp: await graphsOn(page) };
      case 'click':
        await this.click(this.element(page, step.ref));
        break;
      case 'type':
        await this.type(this.element(page, step.ref), step.text ?? '');
        break;
      case 'choose':
        await this.arrive(page, async () => {
          await this.element(page, step.ref).selectOption(step.text ?? '', { timeout: ACTION_TIMEOUT_MS });
        });
        break;
      case 'press':
        await this.press(page, step.text ?? 'Enter');
        break;
      case 'scroll':
        await page.mouse.wheel(0, step.text === 'up' ? -900 : 900);
        break;
      case 'back':
        await page.goBack({ timeout: PAGE_TIMEOUT_MS, waitUntil: 'domcontentloaded' });
        break;
      case 'watch':
        return { text: await this.watch(page, step), source: page.url() };
      case 'login': {
        const problem = await this.letUserSignIn(page);
        if (problem) return { text: problem, source: 'the app' };
      }
    }
    return undefined;
  }

  /** Opens an address and gives the page, for tools that read it as a whole. */
  async openFor(url: string): Promise<Page> {
    while (this.windows.users) await this.windows.users;
    this.windows.acting++;
    try {
      await this.open(url);
      const problem = await this.bringUpUser();
      if (await this.wantsPerson(this.currentPage())) throw new Error(`This website does not let the browser in. ${problem}`);
      return this.currentPage();
    } finally {
      this.windows.acting--;
    }
  }

  /** Headings of the lists with numbers on the open page. */
  async lists(): Promise<string[]> {
    const { page } = this;
    if (!page || page.isClosed()) return [];
    const cards = await page.evaluate(readCards).catch(() => []);
    return [...new Set(cards.map(({ section }) => section))].filter(Boolean);
  }

  /** Follows the numbers on a page that changes by itself. */
  private async watch(page: Page, { seconds = 60, text = '', list = '' }: BrowserStep): Promise<string> {
    const watch = new Watch();
    const start = Date.now();
    const passed = () => (Date.now() - start) / 1000;
    const until = Math.min(Math.max(seconds, 5), MAX_WATCH_S);
    for (;;) {
      const left = until - passed();
      watch.add(await page.evaluate(readCards));
      if (left <= 0) {
        const chart = watch.chart(page.url(), text, list);
        if (chart) this.onWatched?.(chart);
        return watch.report(passed(), text, list);
      }
      await pause(Math.min(LOOK_EVERY_MS, left * 1000));
    }
  }

  /** Closes the window, or only the tab of a sub-agent. */
  async close(): Promise<void> {
    const { page, windows } = this;
    this.page = undefined;
    if (this.main) {
      await page?.close().catch(() => undefined);
      return;
    }
    const open = [windows.web, windows.preview];
    windows.web = windows.preview = undefined;
    for (const starting of open) {
      const window = await starting?.catch(() => undefined);
      await window?.context.close().catch(() => undefined);
      window?.proxy.close();
    }
  }

  private currentPage(): Page {
    const { page } = this;
    if (!page || page.isClosed()) throw new Error('No page is open. Use action "open" with a url first.');
    if (!this.watched.has(page)) {
      this.watched.add(page);
      this.visit++;
      page.on('framenavigated', (frame) => {
        if (frame === page.mainFrame()) this.visit++;
      });
      // A click can open a new tab. The agent goes on there, like a person would.
      page.on('popup', (popup) => {
        if (this.page !== page || this.isUsers) return;
        this.page = popup;
        // Windows for signing in close themselves, and the page before goes on.
        popup.once('close', () => {
          if (this.page === popup) this.page = page;
        });
      });
    }
    return page;
  }

  private element(page: Page, ref: string | undefined): Locator {
    if (!ref || !/^(f\d+)?e\d+$/.test(ref)) throw new Error('Give the ref of an element from the latest page, such as "e12".');
    return page.getByRef(ref);
  }

  private async open(address: string): Promise<void> {
    const url = /^[a-z]+:/i.test(address) ? address : `https://${address}`;
    if (!/^https?:/i.test(url) || !URL.canParse(url)) throw new Error('Only addresses with http or https can be opened.');
    const { windows } = this;
    const kind = LOCAL.test(url) ? 'preview' : 'web';
    // Two agents that open the first page at the same moment share one window. After a failed start, the next one tries again.
    const { context } = await (windows[kind] ??= this.launch(kind === 'preview').catch((error: unknown) => {
      windows[kind] = undefined;
      throw error;
    }));
    if (!this.page || this.page.isClosed() || this.page.context() !== context) this.page = (this.main ? undefined : context.pages()[0]) ?? (await context.newPage());
    await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: PAGE_TIMEOUT_MS });
  }

  private async launch(isLocal: boolean) {
    const { chromium } = await import('playwright-core');
    const proxy = await startProxy(isLocal ? LOCAL_ONLY : undefined);
    const options = {
      proxy: { server: proxy.url },
      // Off by default in Playwright. It keeps a harmful page locked in, so there is no way to start without it.
      chromiumSandbox: true,
      // A server without a screen can still use the browser, but nobody can sign in there.
      headless: this.isHidden,
      viewport: null,
      acceptDownloads: false,
      // Nothing may go around the proxy, and pages may not use files, cameras or the clipboard.
      permissions: [],
      args: ['--proxy-bypass-list=<-loopback>', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--window-size=1200,900', '--disable-extensions'],
    };
    try {
      const context = await chromium.launchPersistentContext(isLocal ? '' : BROWSER_DIR, { ...options, channel: BROWSER_CHANNEL });
      await context.exposeBinding('agentWindowTouched', () => {
        if (this.windows.acting === 0) this.takeOver();
      });
      await context.addInitScript(WATCH_HANDS);
      context.on('page', (page) => page.on('dialog', (dialog) => void dialog.dismiss().catch(() => undefined)));
      return { context, proxy };
    } catch (error) {
      proxy.close();
      throw new Error(`The browser could not start. It needs Google Chrome. ${errorText(error).split('\n')[0] ?? ''}`, { cause: error });
    }
  }

  /** Buttons that send something always ask, whatever the settings say. */
  private async allowSending(target: Target, what: string): Promise<void> {
    if (!target.sends) return;
    const answer = await this.ask(`${what} "${target.name}"?`, `On ${this.currentPage().url()}`, [{ value: 'allow', label: 'Allow once' }, { value: 'deny', label: 'Deny' }], 'This may send, buy, change or confirm something on the website.');
    if (answer !== 'allow') throw new Error('The user did not allow this. Do not try another way to do it.');
  }

  /** The page asks for a person, such as with a box to tick. */
  private async wantsPerson(page: Page): Promise<boolean> {
    if (PERSON_CHECK.test(await page.title().catch(() => ''))) return true;
    return (await page.locator('iframe[src*="challenges.cloudflare.com"]:visible, iframe[src*="hcaptcha.com"][src*="challenge"]:visible, iframe[src*="recaptcha"][src*="bframe"]:visible').count().catch(() => 0)) > 0;
  }

  /** A password field, or a window or page that is about signing in. */
  private async wantsLogin(page: Page): Promise<boolean> {
    return (await page.locator('input[type=password]:visible').count().catch(() => 0)) > 0 || (await this.isLoginPage(page));
  }

  /** The page is about signing in and nothing else. A small login box in a corner does not count. */
  private async isLoginPage(page: Page): Promise<boolean> {
    const { hostname, pathname } = new URL(page.url());
    if (LOGIN_HOST.test(hostname) || LOGIN_PATH.test(pathname) || LOGIN_WORDS.test(await page.title().catch(() => ''))) return true;
    const has = async (selector: string, hasText: RegExp) => (await page.locator(selector).filter({ hasText }).count().catch(() => 0)) > 0;
    if (await has('dialog:visible, [role=dialog]:visible, [aria-modal=true]:visible', LOGIN_WORDS)) return true;
    // Many websites build such a window from plain boxes. What it holds gives it away.
    const count = (selector: string) => page.locator(selector).count().catch(() => 0);
    if ((await count('iframe[src*="accounts.google.com/gsi"]:visible')) > 0) return true;
    if ((await count('input[type=password]:visible')) > 0 && (await count('input[type=email]:visible, input[placeholder*=email i]:visible, input[autocomplete*=username]:visible')) > 0) return true;
    return has('button:visible, [role=button]:visible, a:visible', LOGIN_OFFERS);
  }

  private async click(locator: Locator): Promise<void> {
    if (await this.wantsPerson(this.currentPage())) throw new Error('This website wants to see a person first. Never do that yourself. Use action "login", so that the user can do it.');
    await this.allowSending(await lookAt(locator), 'Click');
    await this.arrive(this.currentPage(), () => locator.click({ timeout: ACTION_TIMEOUT_MS }));
  }

  private async type(locator: Locator, text: string): Promise<void> {
    const target = await lookAt(locator);
    if (target.isSecret) throw new Error('Agents never type passwords, codes, keys or card numbers. Use action "login", so that the user can do it.');
    await locator.fill(text, { timeout: ACTION_TIMEOUT_MS });
  }

  private async press(page: Page, key: string): Promise<void> {
    if (!/^(Enter|Tab|Escape|Arrow(Up|Down|Left|Right)|Page(Up|Down)|Home|End|Backspace|Delete|Space)$/.test(key)) throw new Error('Use one key such as Enter, Tab, Escape or ArrowDown.');
    if (key === 'Enter' || key === 'Space') {
      const focused = page.locator(':focus').first();
      if ((await focused.count()) > 0) {
        const target = await lookAt(focused);
        // Enter in a text field sends its form, and in messengers the message.
        const isLine = await focused.evaluate((e) => (e instanceof HTMLInputElement && !['checkbox', 'radio', 'button'].includes(e.type)) || e instanceof HTMLTextAreaElement || (e instanceof HTMLElement && e.isContentEditable));
        const isSearch = await focused.evaluate((e) => (e instanceof HTMLInputElement && (e.type === 'search' || e.form?.method === 'get' || e.getAttribute('role') === 'searchbox')) || e.closest('[role=search]') !== null);
        await this.allowSending({ ...target, sends: !isSearch && (isLine ? key === 'Enter' : target.sends) }, `Press ${key} on`);
      }
    }
    await this.arrive(page, () => page.keyboard.press(key));
  }

  /** Does something that may lead to another page, and waits for that page. Otherwise the agent would still read the old one. */
  private async arrive(page: Page, act: () => Promise<void>): Promise<void> {
    const seen = { isLeaving: false };
    const onRequest = (request: Request) => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) seen.isLeaving = true;
    };
    const arrived = page.waitForEvent('framenavigated', { predicate: (frame) => frame === page.mainFrame(), timeout: ARRIVE_MS }).catch(() => undefined);
    page.on('request', onRequest);
    try {
      await act();
      await Promise.race([arrived, pause(LEAVE_MS)]);
      if (seen.isLeaving) await arrived;
    } finally {
      page.off('request', onRequest);
    }
  }

  /**
   * Something here is for a person: a login, or a check. The agents stop and see nothing until the user says that it is done.
   * Returns a text if it was not done.
   */
  private async letUserSignIn(page: Page, tries = 0): Promise<string | undefined> {
    if (!hasScreen()) return 'This server has no screen, so nobody can sign in. Continue without it.';
    const site = new URL(page.url()).hostname;
    const isCheck = await this.wantsPerson(page);
    await page.bringToFront();
    const task = isCheck ? `show ${site} that you are a person` : `sign in to ${site}`;
    const again = tries > 0 ? 'It does not look done yet. ' : '';
    this.isUsers = true;
    const answer = await this.ask(`Your turn: ${task}`, `${again}Do it in the agents' browser window. They have stopped, do not touch it and never see your password. ${SAY_WHEN_DONE}${isCheck ? '' : '\n\nGoogle and some others refuse to sign in to a browser that a program controls. Use the website\'s own login then, such as by email.'}\n\nCheck the address first: ${page.url().slice(0, 120)}`, []);
    this.isUsers = false;
    this.isRefused = answer !== 'done';
    if (this.isRefused) return `The user does not want to ${isCheck ? 'do this check' : 'sign in'}. Continue without it.`;
    await this.settle(this.currentPage());
    const now = this.currentPage();
    if (tries < MOST_TRIES && ((await this.wantsPerson(now)) || (await this.isLoginPage(now)))) return this.letUserSignIn(now, tries + 1);
    if (await this.wantsPerson(now)) return 'The website still does not let this browser in, although the user tried. It does not accept a browser that a program controls, and that is its decision. Do not open it again and do not try other ways into it. Use another source for the same facts: "coins" for crypto coins, or web_search. Tell the user about it in your report.';
    return undefined;
  }

  private snapshot(page: Page): Promise<string> {
    return page.ariaSnapshot({ mode: 'ai', timeout: ACTION_TIMEOUT_MS });
  }

  /** Waits until a page has settled: at once for most pages, and not for long if it never does. */
  private async settle(page: Page): Promise<void> {
    await page.waitForLoadState('domcontentloaded', { timeout: PAGE_TIMEOUT_MS }).catch(() => undefined);
    await page.evaluate(([quiet, most]) => new Promise<void>((resolve) => {
      const observer = new MutationObserver(() => {
        clearTimeout(timer);
        timer = setTimeout(finish, quiet);
      });
      const finish = () => {
        observer.disconnect();
        resolve();
      };
      let timer = setTimeout(finish, quiet);
      setTimeout(finish, most);
      observer.observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-expanded', 'hidden', 'open', 'disabled'] });
    }), [QUIET_MS, QUIET_TIMEOUT_MS] as const).catch(() => undefined); // it left meanwhile
  }

  /** The whole page the first time, and afterwards only what changed. */
  private async look(isWhole = false): Promise<Seen> {
    await this.settle(this.currentPage());
    const page = this.currentPage();
    const { visit } = this;
    const [snapshot, title, isCheck, isLogin, graphs] = await Promise.all([
      this.snapshot(page), page.title(), this.wantsPerson(page), this.wantsLogin(page), graphsOn(page), this.onScreenshot?.(page).catch(() => undefined),
    ]);
    const { text, lines } = describePage(snapshot);
    const change = !isWhole && this.known?.visit === visit ? describeChange(this.known.lines, lines) : undefined;
    this.known = { visit, lines };
    const person = isCheck ? '\nThis website wants to see a person first. Use action "login" now, so that the user can do it. Never click the check yourself.' : '';
    const hint = person || (isLogin && !(this.askedToSignIn && change) ? '\nThis page asks to sign in. If you need that, use action "login" now, so that the user can do it. Never ask for passwords in text.' : '');
    this.askedToSignIn = isLogin;
    return { text: `${title}\n${page.url()}${hint}\n\n${change ?? text}`, source: page.url(), fromApp: graphs };
  }
}
