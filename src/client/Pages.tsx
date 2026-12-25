import { useEffect, useState } from 'react';
import { isWeak } from '../shared/lowSpec.js';
import { contextFor } from '../shared/types.js';
import { ALLOW_STEPS, formatMinutes } from '../shared/duration.js';
import type { Feature, LibraryHit, Settings, Status } from '../shared/types.js';
import { api } from './api.js';
import { applyTheme } from './theme.js';
import { ContextField } from './ContextField.js';
import { DesktopField } from './DesktopField.js';
import { SetupField } from './Setup.js';
import { SkillsField } from './SkillsField.js';
import { useRefreshRate } from './frameRate.js';
import { InstallField } from './InstallApp.js';
import { ModelListField } from './ModelListField.js';
import { ModelSearchField } from './ModelSearchField.js';
import { ModelsField } from './ModelsField.js';
import { RecentModels } from './RecentModels.js';
import { MicrophoneField } from './MicrophoneField.js';
import { toError } from '../shared/errors.js';

const FEATURES: { id: Feature; label: string; detail: string }[] = [
  { id: 'web', label: 'Web access', detail: 'Search, open and save web pages and pictures. Saving still asks where to save.' },
  { id: 'files', label: 'Create and edit files', detail: 'Reading files in the chosen folder stays possible.' },
  { id: 'commands', label: 'Run commands', detail: 'Needed to run code, and to move or delete files.' },
];

/** All settings. A change is saved at once and undone on the page if saving fails. */
export function SettingsPage({ status, onPlayIntro, onError }: { status: Status; onPlayIntro: () => void; onError: (e: Error) => void }) {
  const [settings, setSettings] = useState(status.settings);
  const model = status.models.find((m) => m.id === ((status.engine === 'chat' ? status.model.id : undefined) ?? settings.lastModel)) ?? status.models[0];
  const monitor = useRefreshRate();
  const allowTime = settings.allowMinutes === 0 ? 'Off' : formatMinutes(settings.allowMinutes);
  const save = (next: Partial<Settings>) => {
    const before = settings;
    setSettings({ ...before, ...next }); // shown at once, undone if saving fails
    api.saveSettings(next).then(setSettings, (e: unknown) => {
      setSettings(before);
      onError(toError(e));
    });
  };
  return (
    <section className="page">
      <h1>Settings</h1>
      <label className="field">
        <span>
          Theme
          <p className="small muted">Both use purple accents.</p>
        </span>
        <select value={settings.theme} onChange={(e) => {
          const theme = e.target.value as Settings['theme'];
          applyTheme(theme); // at once, without waiting for the next status
          save({ theme });
        }}>
          <option value="dark">Dark</option>
          <option value="light">Light</option>
        </select>
      </label>
      <label className="field">
        <span>
          Terminal style
          <p className="small muted">Shows the chat like a classic terminal. The &gt;_ button above the chat does the same.</p>
        </span>
        <input type="checkbox" checked={settings.terminalStyle} onChange={(e) => save({ terminalStyle: e.target.checked })} />
      </label>
      <div className="field">
        <span>
          Intro
          <p className="small muted">The logo at the first start. Move the mouse through it.</p>
        </span>
        <button className="outline" onClick={onPlayIntro}>Play again</button>
      </div>
      <label className="field">
        <span>
          Welcome animations
          <p className="small muted">
            Holidays have their own greeting and moving pictures. On other days, ten quiet animations take turns, and a new one
            comes after ten minutes of use. The terminal style has its own, made of text. They pause while the window is hidden.
          </p>
        </span>
        <input type="checkbox" checked={settings.holidayAnimations} onChange={(e) => save({ holidayAnimations: e.target.checked })} />
      </label>
      {settings.holidayAnimations && (
        <label className="field">
          <span>
            Animation speed
            <p className="small muted">{monitor ? `Your monitor shows ${monitor} pictures per second. ` : ''}Fewer pictures leave more of the graphics card for the model.</p>
          </span>
          <select value={settings.animationFps} onChange={(e) => save({ animationFps: Number(e.target.value) })}>
            <option value={30}>30 fps</option>
            <option value={60}>60 fps</option>
            {((monitor ?? 0) > 60 || settings.animationFps === 0) && <option value={0}>Monitor ({monitor} fps)</option>}
          </select>
        </label>
      )}
      <label className="field">
        <span>
          Low-spec mode
          <p className="small muted">
            For computers with little memory and no graphics card. Offers quick models with about 2 billion parameters, gives them fewer tools at once
            with your most used ones first, and draws lighter animations that pause while the model works. Applies fully the next time a model starts.
          </p>
        </span>
        <select value={settings.lowSpec} onChange={(e) => save({ lowSpec: e.target.value as Settings['lowSpec'] })}>
          <option value="auto">Automatic ({settings.computer && isWeak(settings.computer) ? 'on' : 'off'} for this computer)</option>
          <option value="on">On</option>
          <option value="off">Off</option>
        </select>
      </label>
      <InstallField />
      <DesktopField onError={onError} />
      <SkillsField skills={settings.skills} onChange={(skills) => save({ skills })} onError={onError} />
      <SetupField status={status} onError={onError} />
      <ModelsField status={status} onError={onError} />
      <ModelSearchField status={status} onError={onError} />
      <ModelListField status={status} onError={onError} />
      <RecentModels status={status} />
      {model && (
        <ContextField
          key={model.id}
          model={model}
          saved={contextFor(model, settings)}
          onApply={(tokens) => save({ contexts: { ...settings.contexts, [model.id]: tokens } })}
        />
      )}
      <label className="field">
        <span>
          Reason before answering
          <p className="small muted">Better on hard tasks, but answers take longer.</p>
        </span>
        <input
          type="checkbox"
          checked={settings.thinking}
          onChange={(e) => save({ thinking: e.target.checked })}
        />
      </label>
      {status.speech && (
        <label className="field">
          <span>
            Voice input
            <p className="small muted">
              Uses the processor for a few seconds after you speak. If the model is writing at that moment, it writes at about half
              speed. Otherwise it costs nothing.
            </p>
          </span>
          <input type="checkbox" checked={settings.voice} onChange={(e) => save({ voice: e.target.checked })} />
        </label>
      )}
      {status.speech && settings.voice && <MicrophoneField onError={onError} />}
      <div className="field stack">
        <label htmlFor="allow-minutes">
          Allow everything, then ask again after:{' '}
          <b>{allowTime}</b>
        </label>
        <input
          id="allow-minutes"
          type="range"
          min={0}
          max={ALLOW_STEPS.length - 1}
          step={1}
          value={ALLOW_STEPS.findLastIndex((m) => m <= settings.allowMinutes)}
          aria-valuetext={allowTime}
          onChange={(e) => save({ allowMinutes: ALLOW_STEPS[Number(e.target.value)] })}
        />
        <p className="small muted">
          The app asks before every action. To save you from answering all the time, one yes can cover everything for this long,
          in every chat. Deleting, overwriting and opening files with passwords always ask. Slide to Off to remove this option
          and be asked for every action. That also ends a running permission.
        </p>
      </div>
      <label className="field">
        <span>
          Links to Google, Bing and Yandex
          <p className="small muted">
            Searches always use DuckDuckGo, Wikipedia and Reddit together. This also shows links to open the same search on engines
            that do not let programs search.
          </p>
        </span>
        <input
          type="checkbox"
          checked={settings.browserLinks === 'on'}
          onChange={(e) => save({ browserLinks: e.target.checked ? 'on' : 'off' })}
        />
      </label>
      {FEATURES.map(({ id, label, detail }) => (
        <label className="field" key={id}>
          <span>
            {label}
            <p className="small muted">{detail}</p>
          </span>
          <select
            value={settings.features[id]}
            onChange={(e) => save({ features: { ...settings.features, [id]: e.target.value } })}
          >
            <option value="ask">Ask first</option>
            <option value="off">Off</option>
          </select>
        </label>
      ))}
      <p className="small muted">Local AI Agent, version {status.version}</p>
    </section>
  );
}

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
