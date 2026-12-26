import { compactAtPercent } from '../shared/types.js';
import { Progress } from './ui/index.js';

/** Rounded to thousands, because the count is an estimate while an answer is being written. */
const inThousands = (tokens: number) => `${(tokens / 1000).toFixed(tokens < 10_000 ? 1 : 0)}K`;

/** How much of its context window the open chat takes, with a mark where older messages get summarised. */
export function ContextMeter({ used, size }: { used: number; size: number }) {
  const mark = compactAtPercent(size);
  const share = (used / size) * 100;
  const isNear = share > mark - 10;
  return (
    <div className="meter context-meter" title={`Older messages are summarised at the mark, at ${inThousands((size * mark) / 100)} tokens. The whole chat stays saved.`}>
      <div>
        <span>Context tokens</span>
        <span>{used ? inThousands(used) : 0} / {size / 1024}K</span>
      </div>
      <div className="bar">
        <Progress className={isNear ? 'near' : ''} value={used} max={size} aria-label="Context" />
        <span className="mark" style={{ left: `${mark}%` }} />
      </div>
      {isNear && <p>Older messages are summarised soon</p>}
    </div>
  );
}
