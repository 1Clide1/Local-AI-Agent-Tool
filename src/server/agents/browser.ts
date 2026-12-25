import { setTimeout as pause } from 'node:timers/promises';
import type { BrowserContext, Locator, Page, Request } from 'playwright-core';
import type { PromptOption } from '../../shared/types.js';
import { BROWSER_DIR } from '../config.js';
import { errorText } from '../../shared/errors.js';
import { hasScreen } from '../platform.js';
import { LOCAL_ONLY, startProxy, type Proxy } from '../web/publicProxy.js';

const PAGE_TIMEOUT_MS = 30_000;
const ACTION_TIMEOUT_MS = 8_000;
const QUIET_TIMEOUT_MS = 2_000;
/** A click or key that leads to another page asks for it within this time, also on a busy computer. */
const LEAVE_MS = 400;
const ARRIVE_MS = 10_000;
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i;

export interface BrowserCall {
  action: 'open' | 'read' | 'click' | 'type' | 'choose' | 'press' | 'scroll' | 'back' | 'login';
  url?: string;
  ref?: string;
  text?: string;
  part?: number;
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

/**
 * The browser window of the main agent. It has cookies of its own, cannot reach the home network or this app, and leaves
 * everything that sends something, and every login, to the user.
 */
export class AgentBrowser {
  private web?: { context: BrowserContext; proxy: Proxy };
  /** Opens only pages on this computer, such as a program that the agents are building. */
  private preview?: { context: BrowserContext; proxy: Proxy };
  private page?: Page;

  constructor(private readonly ask: Ask, private readonly onScreenshot?: (page: Page) => Promise<void>, private readonly isHidden = !hasScreen()) {}

  /** Does one thing and returns what the page looks like afterwards. */
  async use(call: BrowserCall): Promise<{ text: string; source: string }> {
    if (call.action === 'open') await this.open(call.url ?? '');
    const page = this.currentPage();
    switch (call.action) {
      case 'open':
      case 'read':
        break;
      case 'click':
        await this.click(this.element(page, call.ref));
        break;
      case 'type':
        await this.type(this.element(page, call.ref), call.text ?? '');
        break;
      case 'choose':
        await this.element(page, call.ref).selectOption(call.text ?? '', { timeout: ACTION_TIMEOUT_MS });
        break;
      case 'press':
        await this.press(page, call.text ?? 'Enter');
        break;
      case 'scroll':
        await page.mouse.wheel(0, call.text === 'up' ? -900 : 900);
        break;
      case 'back':
        await page.goBack({ timeout: PAGE_TIMEOUT_MS });
        break;
      case 'login': {
        const problem = await this.letUserSignIn(page);
        if (problem) return { text: problem, source: 'the app' };
      }
    }
    return this.look();
  }

  async close(): Promise<void> {
    const open = [this.web, this.preview];
    this.web = this.preview = this.page = undefined;
    for (const browser of open) {
      await browser?.context.close().catch(() => undefined);
      browser?.proxy.close();
    }
  }

  private currentPage(): Page {
    if (!this.page || this.page.isClosed()) throw new Error('No page is open. Use action "open" with a url first.');
    return this.page;
  }

  private element(page: Page, ref: string | undefined): Locator {
    if (!ref || !/^(f\d+)?e\d+$/.test(ref)) throw new Error('Give the ref of an element from the latest page, such as "e12".');
    return page.getByRef(ref);
  }

  private async open(address: string): Promise<void> {
    const url = /^[a-z]+:/i.test(address) ? address : `https://${address}`;
    if (!/^https?:/i.test(url) || !URL.canParse(url)) throw new Error('Only addresses with http or https can be opened.');
    const { context } = LOCAL.test(url) ? (this.preview ??= await this.launch(true)) : (this.web ??= await this.launch(false));
    if (!this.page || this.page.isClosed() || this.page.context() !== context) this.page = context.pages()[0] ?? (await context.newPage());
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
      const open = (channel: string) => chromium.launchPersistentContext(isLocal ? '' : BROWSER_DIR, { ...options, channel });
      const context = await open('msedge').catch(() => open('chrome'));
      // A click can open a new tab. The agent goes on there, like a person would.
      context.on('page', (page) => {
        page.on('dialog', (dialog) => void dialog.dismiss().catch(() => undefined));
        if (this.page) this.page = page;
      });
      return { context, proxy };
    } catch (error) {
      proxy.close();
      throw new Error(`The browser could not start. It needs Microsoft Edge or Google Chrome. ${errorText(error).split('\n')[0] ?? ''}`, { cause: error });
    }
  }

  /** Buttons that send something always ask, whatever the settings say. */
  private async allowSending(target: Target, what: string): Promise<void> {
    if (!target.sends) return;
    const answer = await this.ask(`${what} "${target.name}"?`, `On ${this.currentPage().url()}`, [{ value: 'allow', label: 'Allow once' }, { value: 'deny', label: 'Deny' }], 'This may send, buy, change or confirm something on the website.');
    if (answer !== 'allow') throw new Error('The user did not allow this. Do not try another way to do it.');
  }

  private async click(locator: Locator): Promise<void> {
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

  /** The agent waits and sees nothing until the user is done. Returns a text if they did not sign in. */
  private async letUserSignIn(page: Page): Promise<string | undefined> {
    if (!hasScreen()) return 'This server has no screen, so nobody can sign in. Continue without it.';
    const site = new URL(page.url()).hostname;
    const wants = await this.ask(`Do you want to sign in to ${site}?`, 'The agents pause while you sign in yourself in their browser window. They never see your password. Afterwards, they can use the website as you.', [{ value: 'yes', label: 'I will sign in' }, { value: 'no', label: 'Continue without it' }], `Check the address first: ${page.url().slice(0, 200)}`);
    if (wants !== 'yes') return 'The user does not want to sign in. Continue without it.';
    await page.bringToFront();
    const done = await this.ask(`Sign in to ${site} in the browser window`, 'Press Done when you are signed in.', [{ value: 'done', label: 'Done' }, { value: 'cancel', label: 'Cancel' }]);
    return done === 'done' ? undefined : 'The user stopped signing in. Continue without it.';
  }

  private async look(): Promise<{ text: string; source: string }> {
    await this.currentPage().waitForLoadState('networkidle', { timeout: QUIET_TIMEOUT_MS }).catch(() => undefined);
    const page = this.currentPage();
    await this.onScreenshot?.(page).catch(() => undefined);
    const snapshot = await page.ariaSnapshot({ mode: 'ai', timeout: ACTION_TIMEOUT_MS });
    const asksPassword = (await page.locator('input[type=password]:visible').count()) > 0;
    const hint = asksPassword ? '\nThis page asks for a password. If you need to be signed in, use action "login".' : '';
    return { text: `${await page.title()}\n${page.url()}${hint}\n\n${snapshot}`, source: page.url() };
  }
}
