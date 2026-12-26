import { useState } from 'react';
import type { DownloadStatus } from '../shared/types.js';
import { Icon } from './ui/Icon.js';
import { Button } from './ui/index.js';
import { api } from './api.js';
import { formatBytes } from './formatBytes.js';

const ENDED = { done: '', cancelled: 'Cancelled', error: 'Failed', running: '' };
const DONE = { move: 'Moved and checked', download: 'Downloaded and checked', install: 'Everything is ready' };
const MINUTE = 60;

function timeLeft(seconds: number): string {
  if (seconds < MINUTE) return 'less than a minute left';
  const minutes = Math.round(seconds / MINUTE);
  return minutes < 90 ? `about ${minutes} min left` : `about ${(minutes / MINUTE).toFixed(1)} hours left`;
}

/** Small cubes that fall into a tray while something is downloaded, and a tick that draws itself at the end. */
function DownloadPicture({ state }: { state: DownloadStatus['state'] }) {
  if (state === 'done') return <Icon name="done" className="tick" />;
  if (state !== 'running') return null;
  return <span className="falling" aria-hidden="true"><i /><i /><i /></span>;
}

/** Progress of a model that is downloaded or moved, in the sidebar and in the setup. */
export function DownloadProgress({ download, onError }: { download: DownloadStatus; onError: (e: Error) => void }) {
  const [hidden, setHidden] = useState(0);
  const { id, action, name, repo, modelId, state, receivedBytes, totalBytes, bytesPerSecond, error } = download;
  const isMove = action === 'move';
  if (hidden === id && state !== 'running') return null;
  const share = totalBytes > 0 ? Math.min(1, receivedBytes / totalBytes) : 0;
  const percent = Math.floor(share * 100);
  const isPreparing = totalBytes === 0;
  return (
    <div className={`download small ${state}`}>
      <div className="download-title">
        <DownloadPicture state={state} />
        <span>
          <b title={name}>{name}</b>
          {repo && <a className="muted" href={`https://huggingface.co/${repo}`} target="_blank" rel="noreferrer" title="Model ID on Hugging Face">{repo}</a>}
        </span>
        {state === 'running' && !isPreparing && <b className="percent">{percent}%</b>}
      </div>
      {state === 'running' ? (
        <>
          <div className="bar-track" role="progressbar" aria-label={`${isMove ? 'Moving' : 'Downloading'} ${name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <div className="bar-fill" style={{ transform: `scaleX(${share})` }} />
          </div>
          <span className="muted">
            {isMove
              ? receivedBytes < totalBytes / 2 ? 'Moving' : 'Checking the copy'
              : isPreparing ? 'Looking up the files…' : `${formatBytes(receivedBytes)} of ${formatBytes(totalBytes)}`}
            {!!bytesPerSecond && !isPreparing && `, ${formatBytes(bytesPerSecond)} per second, ${timeLeft((totalBytes - receivedBytes) / bytesPerSecond)}`}
          </span>
          <Button variant="outline" className="small" onClick={() => void api.cancelDownload().catch(onError)}>{isMove ? 'Cancel move' : 'Cancel'}</Button>
        </>
      ) : (
        <>
          <span className={state === 'error' ? 'error' : 'muted'} role="status">
            {state === 'done' ? DONE[action] : ENDED[state]}
            {state === 'done' && action === 'download' && '. The file is exactly the one on Hugging Face.'}
            {state === 'error' && `: ${error}`}
          </span>
          <span className="download-actions">
            {state === 'done' && modelId && <Button variant="primary" className="small" onClick={() => { setHidden(id); api.startModel(modelId).catch(onError); }}>Use it now</Button>}
            <Button variant="outline" className="small" onClick={() => setHidden(id)}>Hide</Button>
          </span>
        </>
      )}
    </div>
  );
}
