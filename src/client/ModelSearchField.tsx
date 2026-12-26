import { useState } from 'react';
import { TOO_SLOW } from '../shared/modelAdvice.js';
import type { Computer, Status, SuggestedModel } from '../shared/types.js';
import { Button, Input } from './ui/index.js';
import { DownloadProgress } from './DownloadProgress.js';
import { ModelFacts, modelName } from './ModelFacts.js';
import { api } from './api.js';

const UNKNOWN: Pick<Computer, 'gpuGb'> = { gpuGb: 0 };

/** Finds quantized models on Hugging Face by a description and downloads the one that the user picks. */
export function ModelSearchField({ status, onError }: { status: Status; onError: (e: Error) => void }) {
  const [text, setText] = useState('');
  const [found, setFound] = useState<{ models: SuggestedModel[]; reason?: string }>();
  const [isLooking, setLooking] = useState(false);
  const isLoading = status.download?.state === 'running';
  const search = () => {
    setLooking(true);
    api.searchModels(text).then(setFound, onError).finally(() => setLooking(false));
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
          Searches Hugging Face for quantized models that can use tools and run on this computer. Say what it should be good at, or paste a name
          or link. Leave it empty for the recommended ones. Only Hugging Face is used. Every link is checked first, and every file after the download.
        </p>
      </span>
      <form className="model-search" onSubmit={(e) => { e.preventDefault(); search(); }}>
        <Input type="search" value={text} maxLength={200} placeholder="For example: good at math" aria-label="What the model should be good at" onChange={(e) => setText(e.target.value)} />
        <Button variant="primary" disabled={isLooking}>{isLooking ? 'Looking…' : 'Search'}</Button>
      </form>
      {status.download && <DownloadProgress download={status.download} onError={onError} />}
      {found?.models.length === 0 && <p className="small notice" role="status">{found.reason}</p>}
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
    </div>
  );
}
