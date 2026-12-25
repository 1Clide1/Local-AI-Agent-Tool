import domino from '@mixmark-io/domino';
import TurndownService from 'turndown';

export interface Page {
  url: string;
  title: string;
  markdown: string;
  links: string[];
  /** Video files the page links to directly. */
  videos: string[];
  images: string[];
}

const NOISE = 'script,style,noscript,template,svg,iframe,form,nav,footer,aside,[hidden],[aria-hidden="true"]';

type Source = [selector: string, attribute: string];

const VIDEO_SOURCES: Source[] = [
  ['video[src]', 'src'],
  ['video source[src]', 'src'],
  ['meta[property="og:video"],meta[property="og:video:url"]', 'content'],
  ['a[href$=".mp4"],a[href$=".webm"]', 'href'],
];
const IMAGE_SOURCES: Source[] = [
  ['meta[property="og:image"]', 'content'],
  ['img[src]', 'src'],
];
/** Smaller pictures are nearly always icons or tracking pixels. */
const MIN_IMAGE_SIZE = 64;

/** The addresses of pictures or videos on a page, without repeats. */
function mediaLinks(doc: Document, base: string, sources: Source[]): string[] {
  const found = new Set<string>();
  for (const [selector, attribute] of sources) {
    for (const el of Array.from(doc.querySelectorAll(selector))) {
      if (Number(el.getAttribute('width') ?? MIN_IMAGE_SIZE) < MIN_IMAGE_SIZE) continue;
      try {
        const link = new URL(el.getAttribute(attribute) ?? '', base);
        if (link.protocol === 'http:' || link.protocol === 'https:') found.add(link.href);
      } catch {
        // malformed address
      }
    }
  }
  return [...found];
}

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
  const videos = mediaLinks(doc, url, VIDEO_SOURCES);
  const images = mediaLinks(doc, url, IMAGE_SOURCES);
  const title = (doc.querySelector('title')?.textContent ?? '').replace(/\s+/g, ' ').trim() || url;
  for (const el of Array.from(doc.querySelectorAll(NOISE))) el.parentNode?.removeChild(el);
  const main = doc.querySelector('main') ?? doc.querySelector('article') ?? doc.body;

  const turndown = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' });
  turndown.addRule('images', { filter: 'img', replacement: () => '' });
  turndown.addRule('links', { filter: 'a', replacement: (content) => content });
  const markdown = turndown.turndown(main as unknown as HTMLElement).replace(/\n{3,}/g, '\n\n').trim();
  return { url, title, markdown, links: [...links], videos, images };
}
