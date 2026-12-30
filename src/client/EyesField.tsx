import { eyesByQuality, eyesNote, eyesOf } from '../shared/eyes.js';
import type { Status } from '../shared/types.js';
import { Select } from './ui/index.js';

interface Props {
  status: Status;
  onChange: (eyes: string) => void;
}

/** Which model looks at photos for the ones that cannot see. */
export function EyesField({ status: { models, settings }, onChange }: Props) {
  const able = eyesByQuality(models);
  const now = eyesOf(models, settings.eyes);
  const best = able[0];
  return (
    <label className="field">
      <span>
        Eyes: the model that looks at photos
        {now && best ? (
          <p className="small muted">It looks at the photos and videos that you add, for every model that cannot see. A chat model that can see looks itself. {now.id}: {eyesNote(now)}{able.length === 1 ? ' It is your only model that can see.' : ''}</p>
        ) : (
          <p className="small muted">None of your models can see. Download Qwen 3.5 4B with its part for photos, and it looks at them for all the others.</p>
        )}
      </span>
      {best && (
        <Select value={able.some((m) => m.id === settings.eyes) ? settings.eyes : ''} onChange={(e) => onChange(e.target.value)}>
          <option value="">Best available ({best.id})</option>
          {able.map((m) => <option key={m.id} value={m.id}>{m.id}{m.fitsGpu ? '' : ' (slow)'}</option>)}
        </Select>
      )}
    </label>
  );
}
