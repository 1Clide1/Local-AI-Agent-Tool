import { useState } from 'react';
import { SPEED_WISHES, modelForSpeed } from '../shared/modelAdvice.js';
import type { Settings, Status, SuggestedModel } from '../shared/types.js';
import { Button, Select } from './ui/index.js';
import { ModelFacts, modelName } from './ModelFacts.js';
import { api } from './api.js';

interface Props {
  status: Status;
  wish: Settings['speedWish'];
  onChange: (wish: Settings['speedWish']) => void;
  onError: (e: Error) => void;
}

/** The speed that the user wants. Offers an installed model that reaches it, or finds one to download. */
export function SpeedWishField({ status, wish, onChange, onError }: Props) {
  const [found, setFound] = useState<{ wish: number; models: SuggestedModel[] }>();
  const [isLooking, setLooking] = useState(false);
  const current = status.engine === 'chat' ? status.models.find((m) => m.id === status.model.id) : undefined;
  const best = wish > 0 ? modelForSpeed(status.models, wish) : undefined;
  const isEnough = wish === 0 || (current?.tokensPerSecond ?? 0) >= wish;
  const look = () => {
    setLooking(true);
    api.searchModels('', wish).then(({ models }) => setFound({ wish, models }), onError).finally(() => setLooking(false));
  };
  const shown = found?.wish === wish ? found.models : undefined;
  return (
    <div className="field stack">
      <label className="wish">
        <span>
          Speed that you want
          <p className="small muted">Without a wish, every model gets the largest context that it can handle well. Faster models are smaller and make more mistakes.</p>
        </span>
        <Select value={wish} onChange={(e) => onChange(Number(e.target.value) as Settings['speedWish'])}>
          {SPEED_WISHES.map((n) => <option key={n} value={n}>{n === 0 ? 'No wish' : `At least ${n} tokens per second`}</option>)}
        </Select>
      </label>
      {wish > 0 && isEnough && current && <p className="small" role="status">{current.id} writes {current.tokensPerSecond} tokens per second, so it is quick enough.</p>}
      {!isEnough && best && best.id !== current?.id && (
        <p className="notice small better-model">
          <span><b>{best.id}</b> is installed and writes {best.isMeasured ? '' : 'about '}{best.tokensPerSecond} tokens per second.{current && ` ${current.id} writes ${current.tokensPerSecond}.`}</span>
          <Button variant="primary" className="small" disabled={!!status.mission || status.model.state === 'starting'} onClick={() => void api.startModel(best.id).catch(onError)}>Switch to it</Button>
        </p>
      )}
      {!isEnough && !best && !shown && (
        <p className="notice small better-model">
          <span>None of your models is that quick on this computer.</span>
          <Button variant="primary" className="small" disabled={isLooking} onClick={look}>{isLooking ? 'Looking…' : 'Find one to download'}</Button>
        </p>
      )}
      {shown?.length === 0 && <p className="small notice" role="status">No good model reaches that on this computer. Try a lower speed.</p>}
      {!isEnough && shown && shown.length > 0 && (
        <ul className="found-models">
          {shown.map((model) => (
            <li key={model.repo}>
              <span><b>{modelName(model.repo)}</b><ModelFacts model={model} computer={status.settings.computer ?? { gpuGb: 0 }} /></span>
              <Button variant="outline" className="small" disabled={status.download?.state === 'running'} onClick={() => void api.downloadModel(model.repo, model.file).catch(onError)}>Download</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
