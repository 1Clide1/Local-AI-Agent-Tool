import { SPEED_WORDS, bestOf, drawbacksOf } from '../shared/modelAdvice.js';
import type { ModelInfo, Status } from '../shared/types.js';
import { Button } from './ui/index.js';
import { FreeMemoryHint } from './FreeMemoryHint.js';

interface Props {
  status: Status;
  onPick: (id: string) => void;
}

/** One model with its speed on this computer, and what speaks against it. */
function Choice({ model, tags, onPick }: { model: ModelInfo; tags: string[]; onPick: (id: string) => void }) {
  const { id, sizeGb, speed, tokensPerSecond, isMeasured, defaultContext } = model;
  return (
    <Button variant="outline" onClick={() => onPick(id)}>
      <span><b>{id}</b> {tags.map((tag) => <span key={tag} className="tag">{tag}</span>)}</span>
      <span className="small muted">
        <span className={`speed ${speed}`}>{SPEED_WORDS[speed]}, {isMeasured ? '' : 'about '}{tokensPerSecond} tokens per second.</span> {sizeGb.toFixed(1)} GB, {defaultContext / 1024}K context.
      </span>
      <span className="small muted">Drawback: {drawbacksOf(model)}</span>
    </Button>
  );
}

/** Shown at startup until a model is running. */
export function ModelPicker({ status, onPick }: Props) {
  const { models, settings, mediaInstalled } = status;
  if (models.length === 0) return <p className="error">No models found. Open the models folder in Settings and put a .gguf file in it.</p>;
  const { quickest, best } = bestOf(models);
  const tagsOf = ({ id }: ModelInfo) => [...(id === best ? ['Best results'] : []), ...(id === quickest ? ['Best for speed'] : []), ...(id === settings.lastModel ? ['Used last'] : [])];
  return (
    <div className="models" role="group" aria-label="Choose a model">
      <FreeMemoryHint status={status} largestGb={Math.max(...models.map((m) => m.sizeGb))} />
      {models.map((m) => <Choice key={m.id} model={m} tags={tagsOf(m)} onPick={onPick} />)}
      {(mediaInstalled.image || mediaInstalled.video) && <p className="small muted">For a picture or video, just describe it, and the app loads the right model by itself. You can also choose one in the menu at the top.</p>}
    </div>
  );
}
