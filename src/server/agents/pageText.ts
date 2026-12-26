/** Kinds of elements that somebody can use. Only these need a ref. */
const USABLE = /^(link|button|textbox|searchbox|combobox|checkbox|radio|switch|slider|spinbutton|tab|menuitem\w*|option|listbox|treeitem)\b/;
/** Boxes that only hold other things and say nothing themselves. */
const EMPTY_BOX = /^(generic|group|list|listitem|paragraph|region|article|section|rowgroup|row|table|none|presentation|main|document|img|figure|term|definition)(?: \[[^\]]*\])*:?$/;
/** Menus at the top and links at the bottom are the same on every page of a website. */
const MENU = /^(banner|navigation|contentinfo|complementary)\b/;
/** So many links of a menu are shown. The rest can be searched. */
const MENU_LINKS = 10;
const MARKS = / \[(?:active|cursor=\w+|level=\d+)\]/g;

export interface Line {
  /** How deep it is inside other elements. */
  depth: number;
  text: string;
}

interface Read extends Line {
  isUsable: boolean;
}

/** Splits the browser's own list of a page into lines without the parts that nobody needs. */
function read(snapshot: string): Read[] {
  const lines: Read[] = [];
  /** Where a section starts that can be opened. The browser calls its title plain text. */
  let section: number | undefined;
  for (const raw of snapshot.split('\n')) {
    const [, space = '', text = ''] = /^(\s*)(?:- )?(.*)$/.exec(raw) ?? [];
    // Addresses of links are long, and the agent uses the ref.
    if (!text || text.startsWith('/url:') || text.startsWith('/placeholder:')) continue;
    const depth = space.length / 2;
    const opens = section !== undefined && depth === section + 1;
    // Many websites make plain boxes clickable, and only the mouse pointer shows it.
    const isUsable = USABLE.test(text) || (text.includes('[ref=') && (text.includes('[cursor=pointer]') || opens));
    section = text.startsWith('group') ? depth : undefined;
    const clean = text.replace(MARKS, '').replace(/^generic\b/, isUsable ? 'clickable' : 'generic');
    lines.push({ depth, text: isUsable ? clean : clean.replace(/ \[ref=\w+\]/, ''), isUsable });
  }
  return lines;
}

/** The lines of a page that matter: texts, and everything that can be used, with refs. Long menus are cut. */
export function slim(snapshot: string): { lines: Line[]; hidden: number } {
  const kept: Line[] = [];
  let menuDepth: number | undefined;
  let links = 0;
  let hidden = 0;
  /** How deep the boxes are that were left out, so that the rest moves to the left. */
  const boxes: number[] = [];
  for (const { depth, text, isUsable } of read(snapshot)) {
    if (menuDepth !== undefined && depth <= menuDepth) menuDepth = undefined;
    while (boxes.length > 0 && (boxes.at(-1) ?? 0) >= depth) boxes.pop();
    if (menuDepth === undefined && MENU.test(text)) {
      menuDepth = depth;
      links = 0;
    }
    if (EMPTY_BOX.test(text)) {
      boxes.push(depth);
      continue;
    }
    if (menuDepth !== undefined && text.startsWith('link') && ++links > MENU_LINKS) {
      hidden++;
      continue;
    }
    // "generic: Some text" says as much as the text alone.
    const plain = isUsable ? text : text.replace(/^(?:generic|paragraph|listitem|text|cell|strong|emphasis)(?: \[[^\]]*\])*: /, '');
    kept.push({ depth: Math.max(0, depth - boxes.length), text: plain });
  }
  return { lines: kept, hidden };
}

const show = (lines: Line[]): string => lines.map(({ depth, text }) => `${' '.repeat(Math.min(depth, 6))}${text}`).join('\n');

/** The page as the agent reads it. */
export function describePage(snapshot: string): { text: string; lines: Line[] } {
  const { lines, hidden } = slim(snapshot);
  const note = hidden > 0 ? `\n(${hidden} more links in menus. Use action "find" with a word to see them.)` : '';
  return { text: show(lines) + note, lines };
}

/** More than this share of new lines means that it is really another page. */
const MOSTLY_NEW = 0.5;

/** After an action on the same page: only the lines that are new. Undefined if most of the page is. */
export function describeChange(before: Line[], now: Line[]): string | undefined {
  const known = new Map<string, number>();
  for (const { text } of before) known.set(text, (known.get(text) ?? 0) + 1);
  const added = now.filter(({ text }) => {
    const count = known.get(text) ?? 0;
    if (count > 0) known.set(text, count - 1);
    return count === 0;
  });
  if (added.length > now.length * MOSTLY_NEW) return undefined;
  const gone = [...known.values()].reduce((sum, count) => sum + count, 0);
  if (added.length === 0) return gone > 0 ? `${gone} lines disappeared. Nothing new appeared. All other refs still work.` : 'Nothing on the page changed. All refs still work.';
  return `New or changed on this page:\n${show(added)}\n\nEverything else is as before${gone > 0 ? `, except for ${gone} lines that disappeared` : ''}. All other refs still work.`;
}

/** Lines that contain a word, also inside long menus. */
export function findOnPage(snapshot: string, word: string, limit = 40): string {
  const wanted = word.toLowerCase().trim();
  const found = read(snapshot).filter(({ text }) => text.toLowerCase().includes(wanted));
  if (!wanted || found.length === 0) return `Nothing on this page contains "${word}".`;
  return `${show(found.slice(0, limit).map((line) => ({ ...line, depth: 0 })))}${found.length > limit ? `\n(${found.length - limit} more)` : ''}`;
}
