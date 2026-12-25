import { useState } from 'react';
import type { DownloadStatus } from '../shared/types.js';
import { api } from './api.js';
import { formatBytes } from './formatBytes.js';

const ENDED = { done: '', cancelled: 'Cancelled', error: 'Failed', running: '' };

/** Progress of a model that is downloaded or moved, in the sidebar. */
export function DownloadProgress({ download, onError }: { download: DownloadStatus; onError: (e: Error) => void }) {
  const [hidden, setHidden] = useState('');
  const { action, name, state, receivedBytes, totalBytes, error } = download;
  const isMove = action === 'move';
  const done = { move: 'Moved', download: 'Ready in the model list', install: 'Everything is ready' }[action];
  if (hidden === name && state !== 'running') return null;
  return (
    <div className="download small">
      <b title={name}>{name}</b>
      {state === 'running' ? (
        <>
          <progress value={receivedBytes} max={totalBytes} aria-label={`${isMove ? 'Moving' : 'Downloading'} ${name}`} />
          <span className="muted">
            {isMove
              ? `${receivedBytes < totalBytes / 2 ? 'Moving' : 'Checking the copy'}, ${Math.round((receivedBytes / totalBytes) * 100)}%`
              : `${formatBytes(receivedBytes)} of ${formatBytes(totalBytes)}`}
          </span>
          <button className="outline small" onClick={() => void api.cancelDownload().catch(onError)}>{isMove ? 'Cancel move' : 'Cancel'}</button>
        </>
      ) : (
        <>
          <span className={state === 'error' ? 'error' : 'muted'}>{state === 'done' ? done : ENDED[state]}{state === 'error' && `: ${error}`}</span>
          <button className="outline small" onClick={() => setHidden(name)}>Hide</button>
        </>
      )}
    </div>
  );
}
