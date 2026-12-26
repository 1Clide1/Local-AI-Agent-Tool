import type { MarketChart, MarketRow } from '../../shared/market.js';

/** One entry of a list on a page, such as a coin with its name and numbers. */
export interface Card {
  /** Stays the same while the numbers change. */
  id: string;
  /** Heading of the list it is in, if there is one. */
  section: string;
  text: string;
}

/**
 * Runs inside the page. Finds lists whose entries hold several numbers. Without named functions inside, because tools that
 * translate the code add helpers to those, which the page does not have.
 */
export function readCards(): Card[] {
  const lists: { parent: Element; cards: HTMLElement[] }[] = [];
  for (const parent of document.body.querySelectorAll('*')) {
    if (parent.children.length < 2) continue;
    const cards = [...parent.children].filter((e): e is HTMLElement => {
      const text = e instanceof HTMLElement ? e.innerText : '';
      return text.length >= 8 && text.length <= 800 && /[a-z]/i.test(text) && (text.match(/\d[\d.,]*/g) ?? []).length >= 2;
    });
    if (cards.length >= 2) lists.push({ parent, cards });
  }
  // The longest lists first. What is inside or around one of them is a part of it.
  lists.sort((a, b) => b.cards.length - a.cards.length);
  const chosen: typeof lists = [];
  for (const list of lists) if (!chosen.some(({ parent }) => parent.contains(list.parent) || list.parent.contains(parent))) chosen.push(list);
  return chosen.flatMap(({ parent, cards }) => {
    let section = '';
    for (let e: Element | null = parent, i = 0; e && i < 5 && !section; e = e.parentElement, i++) {
      for (let before = e.previousElementSibling; before && !section; before = before.previousElementSibling) {
        const [line = ''] = (before instanceof HTMLElement ? before.innerText : '').trim().split('\n');
        if (/[a-z]{3}/i.test(line) && line.length <= 40) section = line;
      }
    }
    return cards.map((card) => {
      const link = card.matches('a[href]') ? card : card.querySelector('a[href]');
      return { id: link?.getAttribute('href') ?? '', section, text: card.innerText };
    });
  });
}

const SIZES: Record<string, number> = { K: 1e3, M: 1e6, B: 1e9, T: 1e12 };
const VALUE = /([+-]?)\s?(\$?)\s?([+-]?)(\d[\d,]*(?:\.\d+)?|\.\d+)\s?([KMBT](?![a-z]))?\s?(%?)/gi;

interface Value {
  /** The word before the number, such as MC. */
  label: string;
  amount: number;
  shown: string;
  isPercent: boolean;
  isMoney: boolean;
}

/** Every number of an entry with the word before it. */
export function readValues(text: string): Value[] {
  const line = text.replace(/\s+/g, ' ');
  const values: Value[] = [];
  let end = 0;
  for (const match of line.matchAll(VALUE)) {
    const [shown, sign, dollar, inner, digits = '', size = '', percent] = match;
    const label = line.slice(end, match.index).trim().split(' ').at(-1) ?? '';
    end = match.index + shown.length;
    // A number inside a name, such as "coin2", is none.
    if (/[a-z]$/i.test(line.slice(0, match.index)) && !shown.startsWith(' ')) continue;
    const amount = Number(digits.replaceAll(',', '')) * (SIZES[size.toUpperCase()] ?? 1) * (sign === '-' || inner === '-' ? -1 : 1);
    if (Number.isFinite(amount)) values.push({ label: label.replace(/[^\w ]/g, ''), amount, shown: shown.trim(), isPercent: percent === '%', isMoney: dollar === '$' || size !== '' });
  }
  return values;
}

/** The first two lines that are words, such as the short and the long name of a coin. */
const nameOf = (text: string): string => {
  const words = text.split('\n').map((line) => line.trim()).filter((line) => /[^\W\d_]/.test(line) && !/^[\d$+-]/.test(line) && !/\$\s?\d|\d\s?%/.test(line));
  return words.slice(0, 2).join(' ').slice(0, 60);
};

const PRICE = /^(mc|mcap|cap|marketcap|price|value|last)$/i;
const MOST_ROWS = 20;
const MOST_CHARTED = 60;
const LATELY_MS = 15_000;

interface Seen {
  name: string;
  section: string;
  first: Value[];
  last: Value[];
  looks: number;
  /** Everything seen so far, to tell who is getting faster. */
  history: { at: number; values: Value[] }[];
}

/** The value that says what something is worth: the one asked for, a market cap or price, or else the first amount of money. */
const mainValue = (values: Value[], by: string): Value | undefined =>
  (by ? values.find(({ label }) => label.toLowerCase() === by.toLowerCase()) : undefined) ?? values.find(({ label, isPercent }) => PRICE.test(label) && !isPercent) ?? values.find(({ isMoney, isPercent }) => isMoney && !isPercent);

const signed = (percent: number): string => `${percent >= 0 ? '+' : ''}${percent.toFixed(1)}%`;

/** Follows the entries of a page for a while, and works out how much each one moved. The model only has to read the result. */
export class Watch {
  private readonly seen = new Map<string, Seen>();
  private looks = 0;

  constructor(private readonly now: () => number = Date.now) {}

  add(cards: Card[]): void {
    this.looks++;
    for (const { id, section, text } of cards) {
      const name = nameOf(text);
      const values = readValues(text);
      const key = `${section}|${id || name}`;
      if (!name || values.length === 0) continue;
      const look = { at: this.now(), values };
      const known = this.seen.get(key);
      if (known) {
        Object.assign(known, { last: values, looks: known.looks + 1 });
        known.history.push(look);
      } else this.seen.set(key, { name, section, first: values, last: values, looks: 1, history: [look] });
    }
  }

  /** How much an entry moved at the end of the time. */
  private lately({ history }: Seen, end: Value | undefined, by: string): number | undefined {
    const last = history.at(-1);
    const before = last && history.findLast(({ at }) => at <= last.at - LATELY_MS);
    const start = before && mainValue(before.values, by);
    return start && end && start.amount > 0 && start.label === end.label ? ((end.amount - start.amount) / start.amount) * 100 : undefined;
  }

  /** The same numbers for the graphs that the user sees. */
  chart(source: string, by = '', list = ''): MarketChart | undefined {
    const all = [...this.seen.values()];
    const start = Math.min(...all.map(({ history }) => history[0]?.at ?? Infinity));
    let label = '';
    const rows = this.inList(list).filter(({ looks }) => looks > 1).flatMap(({ name, section, history }): MarketRow[] => {
      const points = history.flatMap(({ at, values }): MarketRow['points'] => {
        const value = mainValue(values, by);
        if (!value) return [];
        label ||= value.label;
        return [[Math.round((at - start) / 1000), value.amount]];
      });
      return points.length > 1 ? [{ name: name.split(' ')[0] ?? name, section, points }] : [];
    });
    return rows.length > 0 ? { source, label, rows: rows.slice(0, MOST_CHARTED) } : undefined;
  }

  /** The entries of the lists that somebody names, also with other words around the names. All of them if no list fits. */
  private inList(list: string): Seen[] {
    const all = [...this.seen.values()];
    const wanted = list.toLowerCase().trim();
    const found = all.filter(({ section }) => section !== '' && (section.toLowerCase().includes(wanted) || wanted.includes(section.toLowerCase())));
    return wanted === '' || found.length === 0 ? all : found;
  }

  /** A table, with the highest mover first. `list` is the heading of one list, if the others do not matter. */
  report(seconds: number, by = '', list = ''): string {
    const rows = this.inList(list).map((row) => {
      const end = mainValue(row.last, by);
      const start = end && (row.first.find(({ label, isPercent }) => label === end.label && isPercent === end.isPercent) ?? mainValue(row.first, by));
      return { ...row, start, end, change: start !== undefined && end !== undefined && start.amount > 0 ? ((end.amount - start.amount) / start.amount) * 100 : undefined, lately: this.lately(row, end, by) };
    });
    if (rows.length === 0) return 'There is no list with numbers on this page. Read it, open the right section, and try again.';
    const moved = rows.filter((row) => row.change !== undefined && row.looks > 1).toSorted((a, b) => (b.change ?? 0) - (a.change ?? 0));
    const top = moved[0];
    const fastest = moved.filter(({ lately = 0 }) => lately > 0).toSorted((a, b) => (b.lately ?? 0) - (a.lately ?? 0))[0];
    const lines = moved.slice(0, MOST_ROWS).map(({ name, section, start, end, change, lately, last }, i) => {
      const percents = last.filter(({ isPercent }) => isPercent).map(({ label, shown }) => `${label} ${shown}`.trim()).slice(0, 5);
      return `${i + 1}. ${name}${section ? ` [${section}]` : ''}: ${end?.label ?? ''} ${start?.shown ?? ''} -> ${end?.shown ?? ''} = ${signed(change ?? 0)}${lately === undefined ? '' : `, last ${LATELY_MS / 1000} s ${signed(lately)}`}${percents.length > 0 ? ` (percentages on the page: ${percents.join(', ')})` : ''}`;
    });
    const short = rows.length - moved.length;
    return [
      `Watched ${rows.length} entries for ${Math.round(seconds)} seconds and looked ${this.looks} times. The changes are calculated from the first to the last look.`,
      top && (top.change ?? 0) > 0 ? `Highest mover: ${top.name}${top.section ? ` in ${top.section}` : ''} with ${signed(top.change ?? 0)}.` : 'Nothing went up in this time.',
      ...(fastest && fastest !== top ? [`Rising fastest right now: ${fastest.name} with ${signed(fastest.lately ?? 0)} in the last ${LATELY_MS / 1000} seconds.`] : []),
      ...lines,
      ...(moved.length > MOST_ROWS ? [`${moved.length - MOST_ROWS} more moved less.`] : []),
      ...(short > 0 ? [`${short} entries were only seen once, so they have no change.`] : []),
    ].join('\n');
  }
}
