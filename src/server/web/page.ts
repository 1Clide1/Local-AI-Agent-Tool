import domino from '@mixmark-io/domino';
import TurndownService from 'turndown';

export interface Page {
  url: string;
  title: string;
  markdown: string;
  links: string[];
}

const NOISE = 'script,style,noscript,template,svg,iframe,form,nav,footer,aside,[hidden],[aria-hidden="true"]';

/** Reduces a page to its readable content; markup would waste the context window. */
export function htmlToPage(html: string, url: string): Page {
  const doc = domino.createDocument(html, true);
  const links = new Set<string>();
  for (const a of Array.from(doc.querySelectorAll('a[href]'))) {
    try {
      const link = new URL(a.getAttribute('href') ?? '', url);
      link.hash = '';
      if (link.protocol === 'http:' || link.protocol === 'https:') links.add(link.href);
    } catch {
      // malformed href
    }
  }
  const title = (doc.querySelector('title')?.textContent ?? '').replace(/\s+/g, ' ').trim() || url;
  for (const el of Array.from(doc.querySelectorAll(NOISE))) el.parentNode?.removeChild(el);
  const main = doc.querySelector('main') ?? doc.querySelector('article') ?? doc.body;

  const turndown = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' });
  turndown.addRule('images', { filter: 'img', replacement: () => '' });
  turndown.addRule('links', { filter: 'a', replacement: (content) => content });
  const markdown = turndown.turndown(main as unknown as HTMLElement).replace(/\n{3,}/g, '\n\n').trim();
  return { url, title, markdown, links: [...links] };
}
