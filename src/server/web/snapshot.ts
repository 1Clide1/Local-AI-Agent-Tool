import type { Browser } from 'playwright-core';
import { assertPublicUrl } from './guard.js';
import { startProxy, type Proxy } from './publicProxy.js';

const PAGE_TIMEOUT_MS = 30_000;
/** Scripts often load the text after the page itself. Pages that never become quiet are not waited for. */
const QUIET_TIMEOUT_MS = 3_000;
/** Very long pages are cut off here to keep the image small enough to open. */
const MAX_HEIGHT = 12_000;
const WIDTH = 1280;

/** Loaded on first use: most sessions never take a snapshot. */
async function launch(): Promise<{ browser: Browser; proxy: Proxy }> {
  const { chromium } = await import('playwright-core');
  const proxy = await startProxy();
  const options = {
    proxy: { server: proxy.url },
    // Off by default in Playwright. It keeps a harmful page locked in, so there is no way to start without it.
    chromiumSandbox: true,
    // Local addresses must go through the proxy too, and nothing may go around it.
    args: ['--proxy-bypass-list=<-loopback>', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp'],
  };
  try {
    const browser = await chromium
      .launch({ ...options, channel: 'msedge' })
      .catch(() => chromium.launch({ ...options, channel: 'chrome' }));
    return { browser, proxy };
  } catch (error) {
    proxy.close();
    throw error;
  }
}

/** Takes full-page pictures with the Edge or Chrome that is already installed. */
export class SnapshotTaker {
  private launched?: ReturnType<typeof launch>;

  /**
   * Saves a picture of a web page, cut off if the page is extremely long. Uses a browser without a window.
   * Returns the page's HTML after its scripts have run.
   */
  async take(url: string, file: string, signal?: AbortSignal): Promise<string> {
    signal?.throwIfAborted();
    assertPublicUrl(url);
    this.launched ??= launch();
    const { browser } = await this.launched;
    const context = await browser.newContext({ viewport: { width: WIDTH, height: 800 }, acceptDownloads: false, permissions: [] });
    const close = () => void context.close().catch(() => undefined);
    signal?.addEventListener('abort', close, { once: true });
    try {
      const page = await context.newPage();
      await page.goto(url, { waitUntil: 'load', timeout: PAGE_TIMEOUT_MS });
      await page.waitForLoadState('networkidle', { timeout: QUIET_TIMEOUT_MS }).catch(() => undefined);
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.screenshot({
        path: file,
        type: 'jpeg',
        quality: 75,
        fullPage: true,
        clip: { x: 0, y: 0, width: WIDTH, height: Math.min(Math.max(height, 800), MAX_HEIGHT) },
      });
      return await page.content();
    } finally {
      signal?.removeEventListener('abort', close);
      await context.close().catch(() => undefined);
    }
  }

  async close(): Promise<void> {
    const launched = await this.launched?.catch(() => undefined);
    await launched?.browser.close();
    launched?.proxy.close();
  }
}
