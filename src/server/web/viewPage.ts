import { rm } from 'node:fs/promises';
import type { ChatMessage } from '../../shared/types.js';
import { fetchPage } from './fetcher.js';
import { htmlToPage, type Page } from './page.js';
import { SnapshotTaker } from './snapshot.js';
import { errorText } from '../../shared/errors.js';

/** Pages with less text than this usually build their content in the browser. */
const LITTLE_TEXT = 200;

export interface View {
  page: Page;
  /** The page as a picture was saved to the file. */
  hasScreenshot: boolean;
  /** Why there is no screenshot although one was wanted. */
  problem?: string;
}

const plain = (address: string) => address.toLowerCase().replace(/^(https?:\/\/)?(www\.)?/, '').replace(/[/.,)!?]+$/, '');

/** Whether the user's latest message contains this address, also without "https://" or "www." in front. */
export function isGivenByUser(url: string, messages: ChatMessage[]): boolean {
  const latest = messages.findLast((m) => m.role === 'user');
  const text = latest?.parts.map((p) => (p.type === 'text' ? p.text : '')).join(' ') ?? '';
  return text.split(/\s+|[<>"'()[\]]/).some((word) => word.includes('.') && plain(word) === plain(url));
}

/**
 * Reads a page. A quick download is enough for most pages. A real browser opens it as well if a screenshot is wanted,
 * or if the download holds hardly any text because the page builds itself with scripts.
 */
export async function viewPage(url: string, screenshot: string, wantsScreenshot: boolean, signal?: AbortSignal): Promise<View> {
  const browser = new SnapshotTaker();
  const open = () => browser.take(url, screenshot, signal).then(
    (html) => ({ html, problem: undefined }),
    (error: unknown) => ({ html: undefined, problem: errorText(error).replace(/\n.*$/s, '') }),
  );
  const early = wantsScreenshot ? open() : undefined;
  try {
    const page = await fetchPage(url, signal);
    const needsBrowser = page.markdown.trim().length < LITTLE_TEXT;
    const seen = await (early ?? (needsBrowser ? open() : undefined));
    signal?.throwIfAborted();
    const rendered = needsBrowser && seen?.html ? htmlToPage(seen.html, page.url) : undefined;
    const isBetter = rendered && rendered.markdown.length > page.markdown.length;
    return { page: isBetter ? rendered : page, hasScreenshot: seen?.html !== undefined, ...(seen?.problem ? { problem: seen.problem } : {}) };
  } catch (error) {
    // A picture of a page that could not be read must not stay behind.
    await early;
    await rm(screenshot, { force: true });
    throw error;
  } finally {
    await browser.close();
  }
}
