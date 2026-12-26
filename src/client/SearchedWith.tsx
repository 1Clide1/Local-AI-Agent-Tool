import { useContext } from 'react';
import { Button } from './ui/index.js';
import { BrowserLinks } from './browserLinks.js';
import { BROWSER_ENGINES, SEARCH_ENGINES, foundPages, usedEngines } from '../shared/searchEngines.js';

const Logo = ({ id }: { id: string }) => <img src={`engines/${id}.svg`} alt="" width="14" height="14" />;

/** Logos and names of the engines a search used. */
export function EngineNames({ search }: { search: { engines?: unknown; site?: unknown } }) {
  return usedEngines(search).map((id) => (
    <span className="engine" key={id}>
      <Logo id={id} /> {SEARCH_ENGINES[id]}{' '}
    </span>
  ));
}

/** The pages a search found, shown in the chat. */
export function FoundPages({ result }: { result: string }) {
  const pages = foundPages(result);
  if (pages.length === 0) return null;
  return (
    <ul className="found">
      {pages.map(({ engine, title, url, snippet }) => (
        <li key={url}>
          <a href={url} target="_blank" rel="noopener noreferrer" title={snippet}>
            <span className="small muted"><Logo id={engine} /> {new URL(url).hostname.replace(/^www\./, '')}</span>
            <b>{title}</b>
            <span className="small muted snippet">{snippet}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

/** The same search on engines that turn programs away, for the user to open. */
export function SearchElsewhere({ query }: { query: string }) {
  const { choice, choose } = useContext(BrowserLinks);
  if (choice === 'off') return null;
  if (choice === 'ask') {
    return (
      <div className="elsewhere small">
        <span className="muted">Google, Bing and Yandex do not let programs search. Show links to open searches there yourself?</span>
        <Button variant="outline" className="small" onClick={() => choose('on')}>Yes, show links</Button>
        <Button variant="outline" className="small" onClick={() => choose('off')}>No thanks</Button>
      </div>
    );
  }
  return (
    <div className="elsewhere small">
      <span className="muted">Open this search in:</span>
      {Object.entries(BROWSER_ENGINES).map(([id, { name, url }]) => (
        <a key={id} className="chip" href={url + encodeURIComponent(query)} target="_blank" rel="noopener noreferrer">
          <Logo id={id} /> {name}
        </a>
      ))}
    </div>
  );
}
