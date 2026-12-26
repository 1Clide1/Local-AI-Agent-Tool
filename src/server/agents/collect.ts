import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Page } from 'playwright-core';
import { z } from 'zod';
import { isReallyInside } from '../agent/guardrails.js';
import { define, ok, type Tool } from '../agent/tools.js';

const MOST_PAGES = 40;
const MOST_ROWS = 5_000;
const SHOWN = 3;

export type Row = Record<string, string>;

/**
 * Runs inside the page. Finds elements that repeat, and what is in them, so that a model can name them without reading HTML. Has
 * no named functions inside, because the page would not know the helpers that are added to those.
 */
export function findRepeats(): { entry: string; count: number; fields: { selector: string; sample: string }[] }[] {
  const groups = new Map<string, Element[]>();
  for (const element of document.body.querySelectorAll('*')) {
    const [name] = element.classList;
    const key = name ? `${element.localName}.${CSS.escape(name)}` : ['tr', 'li', 'article'].includes(element.localName) ? element.localName : '';
    if (key && element.textContent.trim().length > 2) groups.set(key, [...(groups.get(key) ?? []), element]);
  }
  return [...groups]
    .filter(([, elements]) => elements.length >= 3 && elements.some((e) => e.children.length > 0) && new Set(elements.map((e) => e.textContent)).size > 2)
    // Entries with several things in them are more useful than single words.
    .sort(([, a], [, b]) => (b[0]?.querySelectorAll('*').length ?? 0) * Math.min(b.length, 50) - (a[0]?.querySelectorAll('*').length ?? 0) * Math.min(a.length, 50))
    .slice(0, 4)
    .map(([entry, elements]) => ({
      entry, count: elements.length,
      fields: [...new Map([...(elements[0]?.querySelectorAll('*') ?? [])].filter((e) => e.textContent.trim() !== '' && e.children.length < 3).map((e) => {
        const [name] = e.classList;
        return [name ? `${e.localName}.${CSS.escape(name)}` : e.localName, e.textContent.trim().replace(/\s+/g, ' ').slice(0, 60)] as const;
      }))].slice(0, 10).map(([selector, sample]) => ({ selector, sample })),
    }));
}

/** Runs inside the page. Reads every entry. "a@href" is the address of a link instead of its text. */
function readRows({ entry, fields }: { entry: string; fields: Record<string, string> }): Row[] {
  return [...document.querySelectorAll(entry)].map((element) => Object.fromEntries(Object.entries(fields).map(([name, wanted]) => {
    const [selector = '', attribute] = wanted.split('@');
    const found = selector ? [...element.querySelectorAll(selector)] : [element];
    return [name, found.map((e) => (attribute ? (attribute === 'href' && e instanceof HTMLAnchorElement ? e.href : e.getAttribute(attribute)) : e.textContent)?.trim().replace(/\s+/g, ' ') ?? '').filter(Boolean).join(', ')];
  })));
}

/** One value for a spreadsheet. A sign at the start that would make it a formula is made harmless. */
const cell = (value: string): string => `"${value.replace(/^[=+\-@\t]/, "'$&").replaceAll('"', '""')}"`;

export function toFile(rows: Row[], file: string): string {
  if (!file.toLowerCase().endsWith('.csv')) return JSON.stringify(rows, null, 2);
  const names = Object.keys(rows[0] ?? {});
  return [names, ...rows.map((row) => names.map((name) => row[name] ?? ''))].map((line) => line.map(cell).join(',')).join('\r\n');
}

/** Gives the page of a tab after it opened an address, or a reason why that was not possible. */
export type OpenPage = (url: string) => Promise<Page>;

/** Saves entries of websites to a file, without a program that the model would have to write. */
export function collectTool(folder: string, open: OpenPage, onOutside: (text: string, source: string) => string): Tool {
  return define(
    'web_collect',
    'Save repeated entries of web pages, such as products, quotes or table rows, to a .json or .csv file. Never write a program for that. First call it with one address and without "entry": it shows which entries repeat and what is in them. Then call it with all addresses, "entry", "fields" and "file".',
    {
      urls: z.array(z.url()).min(1).max(MOST_PAGES),
      entry: z.string().max(200).optional().describe('CSS selector of one entry, such as "div.quote"'),
      fields: z.record(z.string().max(60), z.string().max(200)).optional().describe('Name of each value and its selector inside the entry, such as {"text": "span.text", "link": "a@href"}'),
      file: z.string().max(200).optional().describe('Name of the new file, .json or .csv'),
    },
    async ({ urls, entry, fields, file }) => {
      const [first = ''] = urls;
      if (!entry || !fields || !file) {
        const found = await (await open(first)).evaluate(findRepeats);
        if (found.length === 0) return ok('No repeated entries were found on this page.');
        return ok(onOutside(found.map((group) => `entry "${group.entry}" (${group.count} times) with fields:\n${group.fields.map(({ selector, sample }) => `  "${selector}": ${sample}`).join('\n')}`).join('\n\n'), first));
      }
      const target = path.resolve(folder, file);
      if (!(await isReallyInside(folder, target))) throw new Error('Use the name of a file inside the chosen folder.');
      if (existsSync(target)) throw new Error('This file exists already. Use a new name.');
      const rows: Row[] = [];
      const counts: string[] = [];
      for (const url of urls) {
        const more = await (await open(url)).evaluate(readRows, { entry, fields });
        counts.push(`${url}: ${more.length}`);
        rows.push(...more);
        if (rows.length >= MOST_ROWS) break;
      }
      const empty = Object.keys(fields).filter((name) => rows.every((row) => !row[name]));
      if (rows.length === 0 || empty.length > 0) throw new Error(rows.length === 0 ? `Nothing matches "${entry}". Call it without "entry" to see what is there.` : `These fields are always empty, so their selectors are wrong: ${empty.join(', ')}. Nothing was saved.`);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, toFile(rows.slice(0, MOST_ROWS), file), { flag: 'wx' });
      return ok(onOutside(`Saved ${rows.length} entries to ${target}.\n${counts.join('\n')}\nThe first ones:\n${JSON.stringify(rows.slice(0, SHOWN), null, 1)}`, first));
    },
  );
}
