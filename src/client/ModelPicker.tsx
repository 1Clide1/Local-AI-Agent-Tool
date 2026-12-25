import { MEDIA_NAMES, MEDIA_WORDS, type MediaKind } from '../shared/media.js';
import type { ModelInfo, Status } from '../shared/types.js';
import { FreeMemoryHint } from './FreeMemoryHint.js';

interface Props {
  status: Status;
  onPick: (id: string) => void;
  onPickEngine: (id: MediaKind) => void;
}

/** Such as "42 tokens per second, measured here". */
const measured = ({ tokensPerSecond }: ModelInfo) => (tokensPerSecond ? ` ${tokensPerSecond} tokens per second, measured here${tokensPerSecond >= 100 ? ': fast' : ''}.` : '');

function describe(model: ModelInfo): string {
  const speed = model.fitsGpu ? 'Runs fully on your graphics card.' : 'Shares the work with RAM. Slower, more capable.';
  return `${model.sizeGb.toFixed(1)} GB. ${speed}${measured(model)}`;
}

/** Shown at startup until a model is running. */
export function ModelPicker({ status, onPick, onPickEngine }: Props) {
  if (status.models.length === 0) return <p className="error">No models found. Open the models folder in Settings and put a .gguf file in it.</p>;
  return (
    <div className="models" role="group" aria-label="Choose a model">
      <FreeMemoryHint status={status} largestGb={Math.max(...status.models.map((m) => m.sizeGb))} />
      {status.models.map((m) => (
        <button key={m.id} className="outline" onClick={() => onPick(m.id)}>
          <b>{m.id}</b>
          <span className="small muted">
            {describe(m)}
            {m.id === status.settings.lastModel && ' Used last time.'}
          </span>
        </button>
      ))}
      {(Object.keys(MEDIA_NAMES) as MediaKind[]).filter((kind) => status.mediaInstalled[kind]).map((kind) => (
        <button key={kind} className="outline" onClick={() => onPickEngine(kind)}>
          <b>{MEDIA_NAMES[kind]}</b>
          <span className="small muted">Makes {MEDIA_WORDS[kind]}s from a description.</span>
        </button>
      ))}
    </div>
  );
}
