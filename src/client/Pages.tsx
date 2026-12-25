import { useEffect, useState } from 'react';
import type { LibraryHit, Settings, Status } from '../shared/types.js';
import { api } from './api.js';

const CONTEXT_SIZES = [32768, 65536, 98304, 131072];

export function SettingsPage({ status, onError }: { status: Status; onError: (e: Error) => void }) {
  const [settings, setSettings] = useState(status.settings);
  const save = (next: Settings) => {
    api.saveSettings(next).then(setSettings, onError);
  };
  return (
    <section className="page">
      <h1>Settings</h1>
      <label className="field">
        <span>
          Context size
          <p className="small muted">
            How much of the conversation the model can see. Larger sizes use more GPU memory. Changing it reloads the model.
          </p>
        </span>
        <select
          value={settings.contextTokens}
          onChange={(e) => save({ ...settings, contextTokens: Number(e.target.value) })}
        >
          {CONTEXT_SIZES.map((n) => (
            <option key={n} value={n}>{`${n / 1024}K tokens`}</option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>
          Reason before answering
          <p className="small muted">Better on hard tasks, but answers take longer.</p>
        </span>
        <input
          type="checkbox"
          checked={settings.thinking}
          onChange={(e) => save({ ...settings, thinking: e.target.checked })}
        />
      </label>
      <div className="field">
        <span>
          Model
          <p className="small muted">{status.model.name}</p>
          {status.model.detail && <p className="small error">{status.model.detail}</p>}
        </span>
      </div>
    </section>
  );
}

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
      <input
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
