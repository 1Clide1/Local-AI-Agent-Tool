import { useState } from 'react';
import type { DownloadStatus } from '../shared/types.js';
import { api } from './api.js';
import { formatBytes } from './formatBytes.js';

const ENDED = { done: 'Ready in the model list', cancelled: 'Cancelled', error: 'Failed', running: '' };

/** Progress of a model download, in the sidebar. */
export function DownloadProgress({ download, onError }: { download: DownloadStatus; onError: (e: Error) => void }) {
  const [hidden, setHidden] = useState('');
  const { name, state, receivedBytes, totalBytes, error } = download;
  if (hidden === name && state !== 'running') return null;
  return (
    <div className="download small">
      <b title={name}>{name}</b>
      {state === 'running' ? (
        <>
          <progress value={receivedBytes} max={totalBytes} aria-label={`Downloading ${name}`} />
          <span className="muted">{formatBytes(receivedBytes)} of {formatBytes(totalBytes)}</span>
          <button className="outline small" onClick={() => void api.cancelDownload().catch(onError)}>Cancel download</button>
        </>
      ) : (
        <>
          <span className={state === 'error' ? 'error' : 'muted'}>{ENDED[state]}{state === 'error' && `: ${error}`}</span>
          <button className="outline small" onClick={() => setHidden(name)}>Hide</button>
        </>
      )}
    </div>
  );
}
