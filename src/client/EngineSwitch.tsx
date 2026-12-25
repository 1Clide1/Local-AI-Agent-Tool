import { ENGINE_LABELS, MEDIA_NAMES, type EngineId } from '../shared/media.js';
import type { Status } from '../shared/types.js';

interface Props {
  status: Status;
  disabled: boolean;
  onPick: (id: EngineId) => void;
}

/** Chat, Images or Video. Only one engine fits on the graphics card, so picking one turns the other off. */
export function EngineSwitch({ status, disabled, onPick }: Props) {
  const engines = (Object.keys(ENGINE_LABELS) as EngineId[]).filter((id) => id === 'chat' || status.mediaInstalled[id]);
  if (engines.length === 1) return null;
  const nameOf = (id: EngineId) => (id === 'chat' ? (status.settings.lastModel ?? 'a chat model') : MEDIA_NAMES[id].toLowerCase());
  return (
    <div className="switch" role="group" aria-label="Engine">
      {engines.map((id) => (
        <button
          key={id}
          className="small"
          aria-pressed={status.engine === id}
          disabled={disabled}
          title={status.engine === id ? `Running: ${nameOf(id)}` : `Turns off the current engine and loads ${nameOf(id)}, set up as you left it`}
          onClick={() => onPick(id)}
        >
          {ENGINE_LABELS[id]}
        </button>
      ))}
    </div>
  );
}
