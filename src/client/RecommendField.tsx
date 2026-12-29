import { useEffect, useState } from 'react';
import { TOO_SLOW } from '../shared/modelAdvice.js';
import { accuracyOf } from '../shared/reliability.js';
import type { Status, SuggestedModel } from '../shared/types.js';
import { Button } from './ui/index.js';
import { HintBubble } from './HintBubble.js';
import { ModelFacts, modelName } from './ModelFacts.js';
import { api } from './api.js';
import { errorText } from '../shared/errors.js';

const SHOWN = 3;

/** The models that suit this computer best, from what it has and what is known about each model. The user picks. */
export function RecommendField({ status, onError }: { status: Status; onError: (e: Error) => void }) {
  const [models, setModels] = useState<SuggestedModel[]>();
  const [problem, setProblem] = useState('');
  const [isLong, setLong] = useState(false);
  const { computer } = status.settings;
  // A new or deleted model, and every test, can change the order.
  const changes = `${status.models.map(({ id }) => id).join('|')} ${status.modelTest?.isRunning}`;
  useEffect(() => {
    api.recommendedModels().then((found) => {
      setModels(found);
      setProblem('');
    }, (e: unknown) => setProblem(errorText(e)));
  }, [changes]);
  const isLoading = status.download?.state === 'running', isBusy = !!status.mission || !!status.answering || status.model.state === 'starting';
  const download = ({ repo, file, speed, tokensPerSecond }: SuggestedModel) => {
    if (speed === 'slow' && !confirm(`${modelName(repo)} would only write about ${tokensPerSecond} tokens per second here. ${TOO_SLOW}\n\nDownload it anyway?`)) return;
    api.downloadModel(repo, file).catch(onError);
  };
  return (
    <div className="field stack">
      <span>
        Best for this computer
        <HintBubble label="How are the best models chosen?">The app compares how often each model was right, in its tests and in your own goals, and how quickly it writes on this computer. Being right counts most. Every model that you download is added to the comparison.</HintBubble>
        <p className="small muted">{computer ? `Chosen for ${computer.gpu ? `${computer.gpu}${computer.gpuGb ? ` (${computer.gpuGb} GB)` : ''}, ` : ''}${computer.ramGb} GB of RAM. ` : ''}Pick the one that fits your needs.</p>
      </span>
      {problem && <p className="small notice" role="status">{problem}</p>}
      {!models && !problem && <p className="small muted" role="status">Looking for models that fit…</p>}
      {models && (
        <ul className="found-models">
          {models.slice(0, isLong ? undefined : SHOWN).map((model, i) => {
            const isInstalled = status.models.some(({ id }) => id === model.modelId), isRunning = status.model.id === model.modelId && status.model.state === 'ready';
            const name = modelName(model.repo);
            return (
              <li key={model.repo}>
                <span>
                  <b>{name}</b> {i === 0 && <span className="tag">Recommended</span>}
                  <span className="small muted">{model.note} {model.reliability && `${accuracyOf(model.reliability).text}.`}</span>
                  <ModelFacts model={model} computer={computer ?? { gpuGb: 0 }} />
                </span>
                {isRunning ? <span className="small muted">In use</span>
                  : isInstalled && model.modelId ? <Button variant="outline" className="small" aria-label={`Use ${name}`} disabled={isBusy} onClick={() => void api.startModel(model.modelId ?? '').catch(onError)}>Use it</Button>
                    : <Button variant="outline" className="small" aria-label={`Download ${name}`} disabled={isLoading} onClick={() => download(model)}>Download</Button>}
              </li>
            );
          })}
        </ul>
      )}
      {models && models.length > SHOWN && <Button className="small" aria-expanded={isLong} onClick={() => setLong(!isLong)}>{isLong ? 'Show fewer' : `Show ${models.length - SHOWN} more`}</Button>}
    </div>
  );
}
