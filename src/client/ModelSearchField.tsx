import { useState } from 'react';
import { isLowSpec } from '../shared/lowSpec.js';
import { TOO_SLOW } from '../shared/modelAdvice.js';
import { MATURE_WARNING } from '../shared/media.js';
import type { Computer, Status, SuggestedModel } from '../shared/types.js';
import { Button, Input, Select } from './ui/index.js';
import { formatBytes } from './formatBytes.js';
import { DownloadProgress } from './DownloadProgress.js';
import { ModelFacts, modelName } from './ModelFacts.js';
import { api } from './api.js';

const UNKNOWN: Pick<Computer, 'gpuGb'> = { gpuGb: 0 };

/** Finds quantized models on Hugging Face by a description and downloads the one that the user picks. */
export function ModelSearchField({ status, onError }: { status: Status; onError: (e: Error) => void }) {
  const [text, setText] = useState('');
  const [found, setFound] = useState<Awaited<ReturnType<typeof api.searchModels>>>();
  const [kind, setKind] = useState<'any' | 'chat' | 'image' | 'video'>('any');
  const [isLooking, setLooking] = useState(false);
  const isLoading = status.download?.state === 'running';
  const search = () => {
    setLooking(true);
    api.searchModels(text, 0, kind).then(setFound, onError).finally(() => setLooking(false));
  };
  const download = ({ repo, file, speed, tokensPerSecond }: SuggestedModel) => {
    if (speed === 'slow' && !confirm(`${modelName(repo)} would only write about ${tokensPerSecond} tokens per second here. ${TOO_SLOW}\n\nDownload it anyway?`)) return;
    api.downloadModel(repo, file).catch(onError);
  };
  return (
    <div className="field stack">
      <span>
        Download a model
        <p className="small muted">
          Searches Hugging Face for models of every kind. Those that run in this app and fit on this computer can be downloaded. Type about what it is called, say what it should be good at,
          or paste a link. Leave it empty for the recommended ones. Only Hugging Face is used. Every link is checked first, and every file after the download.
        </p>
      </span>
      <form className="model-search" onSubmit={(e) => { e.preventDefault(); search(); }}>
        {!isLowSpec(status.settings) && <Select value={kind} aria-label="What the model makes" onChange={(e) => { setKind(e.target.value as typeof kind); setFound(undefined); }}>
          <option value="any">Every kind</option>
          <option value="chat">Text</option>
          <option value="image">Pictures</option>
          <option value="video">Videos</option>
        </Select>}
        <Input type="search" value={text} maxLength={200} placeholder={{ any: 'For example: Qwen3.5 or SDXL', chat: 'For example: good at math', image: 'For example: SDXL', video: 'For example: Wan 2.2' }[kind]} aria-label="What the model should be good at" onChange={(e) => setText(e.target.value)} />
        <Button variant="primary" disabled={isLooking}>{isLooking ? 'Looking…' : 'Search'}</Button>
      </form>
      {status.download && <DownloadProgress download={status.download} onError={onError} />}
      {found?.largestGb !== undefined && <p className="small muted">This computer runs models up to about {found.largestGb} GB. Larger ones are left out and cannot be downloaded.</p>}
      {found?.reason && found.models.length === 0 && !found.media?.length && <p className="small notice" role="status">{found.reason}</p>}
      {found && found.models.length > 0 && (
        <ul className="found-models">
          {found.models.map((model) => (
            <li key={model.repo}>
              <span>
                <b>{modelName(model.repo)}</b>
                <ModelFacts model={model} computer={status.settings.computer ?? UNKNOWN} />
              </span>
              <Button variant="outline" className="small" aria-label={`Download ${modelName(model.repo)}`} disabled={isLoading} onClick={() => download(model)}>Download</Button>
            </li>
          ))}
        </ul>
      )}
      {!!found?.media?.length && (
        <ul className="found-models">
          {found.media.map((model) => (
            <li key={model.repo}>
              <span>
                <b>{modelName(model.repo)}</b>{model.isMature && <b className="error"> 18+</b>}
                <span className="small muted">
                  {model.detail} {formatBytes(model.bytes)} with everything it needs. From <b>{model.quantizedBy}</b>. {model.license && model.license !== 'other' && `Licence: ${model.license}. `}
                  Model ID: <a href={model.page} target="_blank" rel="noreferrer">{model.repo}</a>
                </span>
              </span>
              <Button variant="outline" className="small" aria-label={`Download ${modelName(model.repo)}`} disabled={isLoading} onClick={() => { if (!model.isMature || confirm(`${modelName(model.repo)}\n\n${MATURE_WARNING}\n\nDownload it?`)) api.downloadMedia(model.repo).catch(onError); }}>Download</Button>
            </li>
          ))}
        </ul>
      )}
      {!!found?.others?.length && (
        <details className="others">
          <summary>{found.others.length} more on Hugging Face that cannot be used here</summary>
          <ul className="found-models">
            {found.others.map(({ repo, page, purpose, reason, isMature }) => (
              <li key={repo}>
                <span>
                  <b>{modelName(repo)}</b>{isMature && <b className="error"> 18+</b>}
                  <span className="small muted">{purpose}. {reason} Model ID: <a href={page} target="_blank" rel="noreferrer">{repo}</a></span>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
