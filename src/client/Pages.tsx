import { useEffect, useState } from 'react';
import type { LibraryHit } from '../shared/types.js';
import { Input } from './ui/index.js';
import { api } from './api.js';

/** Searches the saved web pages. */
export function LibraryPage({ onError }: { onError: (e: Error) => void }) {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<LibraryHit[]>();
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      api.library(query).then((h) => current && setHits(h), onError);
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query, onError]);
  return (
    <section className="page">
      <h1>Saved pages</h1>
      <Input
        type="search"
        aria-label="Search saved pages"
        placeholder="Search saved pages"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {hits?.length === 0 && (
        <p className="muted">{query ? 'No saved pages match.' : 'Ask the model to scrape a website and its pages will appear here.'}</p>
      )}
      {hits?.map((hit) => (
        <article className="hit" key={hit.file}>
          <b>{hit.title}</b>
          <div className="small">{hit.snippet}</div>
          <div className="small muted">{hit.file}</div>
        </article>
      ))}
    </section>
  );
}
