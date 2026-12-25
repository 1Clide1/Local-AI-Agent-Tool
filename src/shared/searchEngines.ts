/** Engines the app can search itself. Reddit turns programs away, so its posts are found through DuckDuckGo. */
export const SEARCH_ENGINES = { duckduckgo: 'DuckDuckGo', wikipedia: 'Wikipedia', reddit: 'Reddit' } as const;
export type SearchEngine = keyof typeof SEARCH_ENGINES;

/** Engines that only people may use. The app offers a button that opens the search in the user's browser. */
export const BROWSER_ENGINES = {
  google: { name: 'Google', url: 'https://www.google.com/search?q=' },
  bing: { name: 'Bing', url: 'https://www.bing.com/search?q=' },
  yandex: { name: 'Yandex', url: 'https://yandex.com/search/?text=' },
  reddit: { name: 'Reddit', url: 'https://www.reddit.com/search/?q=' },
} as const;

const ALL = Object.keys(SEARCH_ENGINES) as SearchEngine[];

/** The engines that a search really uses: all of them, unless the model limits it. */
export function usedEngines({ engines, site }: { engines?: unknown; site?: unknown }): SearchEngine[] {
  if (typeof site === 'string' && site) return [/(^|\.)reddit\.com$/i.test(site) ? 'reddit' : 'duckduckgo'];
  const asked = Array.isArray(engines) ? ALL.filter((id) => engines.includes(id)) : [];
  return asked.length ? asked : ALL;
}

export interface FoundPage {
  engine: SearchEngine;
  title: string;
  url: string;
  snippet: string;
}

/** Reads the pages back from the text that the model gets, so that the chat can show them. */
export function foundPages(text: string): FoundPage[] {
  return text.split(/^## /m).flatMap((section) => {
    const [name, ...rest] = section.split('\n');
    const engine = ALL.find((id) => SEARCH_ENGINES[id] === name);
    if (!engine) return [];
    return rest.join('\n').split('\n\n').flatMap((entry) => {
      const [title = '', url = '', snippet = ''] = entry.trim().split('\n');
      return /^https?:\/\//.test(url) ? [{ engine, title, url, snippet }] : [];
    });
  });
}
