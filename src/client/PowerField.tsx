import { useId } from 'react';
import type { Status } from '../shared/types.js';
import { ramToLeave } from '../shared/load.js';
import { HintBubble } from './HintBubble.js';
import { Switch } from './ui/index.js';

interface Props {
  status: Status;
  isLimited: boolean;
  onChange: (limitsPower: boolean) => void;
}

/** Whether the app keeps a part of the computer free, or may use nearly all of it. */
export function PowerField({ status, isLimited, onChange }: Props) {
  const id = useId();
  const ramGb = status.settings.computer?.ramGb ?? status.ram.totalGb;
  const hasCard = (status.settings.computer?.gpuGb ?? 0) > 0;
  const free = (limits: boolean) => `${ramToLeave(ramGb, limits)} GB`;
  return (
    <div className="field stack">
      <div className="wish">
        <span>
          <label htmlFor={id}>Limit power usage</label>
          <HintBubble label="What does Limit power usage do?">
            Keeps {hasCard && '1 GB of graphics memory, '}a part of the processor and {free(true)} of RAM free, so the computer stays cooler and quieter. Turn it off for full speed: {free(false)} of RAM still stay free for a browser. Applies the next time a model starts.
          </HintBubble>
          <p className="small muted">{isLimited ? `Limited: ${free(true)} of RAM and ${hasCard ? '1 GB of graphics memory' : 'a part of the processor'} stay free.` : `Full power: only ${free(false)} of RAM stay free.`}</p>
        </span>
        <Switch id={id} checked={isLimited} onChange={(e) => onChange(e.target.checked)} />
      </div>
    </div>
  );
}
