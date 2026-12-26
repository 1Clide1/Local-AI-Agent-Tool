import { useState } from 'react';
import type { Status } from '../shared/types.js';
import { Button, Details, Summary } from './ui/index.js';

/** About the last four minutes, because the status comes every two seconds. */
const LOOKS = 120;
const W = 220;
const H = 44;

interface Look {
  speed: number;
  writing: number;
}

/** How the speed went, without numbers on it. They are next to it. */
function Spark({ looks }: { looks: Look[] }) {
  const most = Math.max(...looks.map(({ speed }) => speed), 1);
  const points = looks.map(({ speed }, i) => `${((i / Math.max(1, looks.length - 1)) * W).toFixed(1)},${(H - 3 - (speed / most) * (H - 6)).toFixed(1)}`).join(' ');
  return <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Between 0 and ${most} tokens per second`}><polyline points={points} /></svg>;
}

/**
 * How quickly the model writes: live while it works, and otherwise what was measured before. Opens the details: the average, the
 * highest value and how it went.
 */
export function SpeedChip({ status, onOpen }: { status: Status; onOpen: () => void }) {
  const [looks, setLooks] = useState<Look[]>([]);
  const [seen, setSeen] = useState<{ status?: Status; model?: string }>({});
  if (seen.status !== status) {
    const isOther = seen.model !== status.model.id;
    setSeen({ status, model: status.model.id });
    const next = status.live ? [{ speed: status.live.tokensPerSecond, writing: status.live.writing }] : [];
    if (isOther || next.length > 0) setLooks([...(isOther ? [] : looks), ...next].slice(-LOOKS));
  }
  if (status.engine !== 'chat' || status.model.state !== 'ready') return null;
  const model = status.models.find((m) => m.id === status.model.id);
  const { live } = status;
  if (!live && !model) return null;
  const average = looks.length > 0 ? Math.round(looks.reduce((sum, { speed }) => sum + speed, 0) / looks.length) : undefined;
  return (
    <Details className="speed-details">
      <Summary className={live ? 'speed-chip live' : 'speed-chip'} title="Tokens per second. Click for details.">
        <span className="pulse" aria-hidden="true" />
        <b>{live?.tokensPerSecond ?? model?.tokensPerSecond}</b> tok/s
        {live && live.writing > 1 && <span className="muted"> · {live.writing} agents</span>}
      </Summary>
      <div className="speed-box">
        <b>Speed of {status.model.id}</b>
        {looks.length > 1 && <Spark looks={looks} />}
        <dl>
          <dt>Now</dt><dd>{live ? `${live.tokensPerSecond} tokens/s` : 'does not write'}</dd>
          {average !== undefined && <><dt>Average</dt><dd>{average} tokens/s</dd><dt>Highest</dt><dd>{Math.max(...looks.map(({ speed }) => speed))} tokens/s</dd></>}
          <dt>Most at the same time</dt><dd>{Math.max(live?.writing ?? 0, ...looks.map(({ writing }) => writing))}</dd>
          {model && <><dt>One answer alone</dt><dd>{model.isMeasured ? '' : 'about '}{model.tokensPerSecond} tokens/s</dd></>}
        </dl>
        <p className="small muted">Since this page was opened, at most the last minutes of writing. With several agents, it is what they write together.</p>
        <Button variant="outline" className="small" onClick={onOpen}>Choose another speed</Button>
      </div>
    </Details>
  );
}
