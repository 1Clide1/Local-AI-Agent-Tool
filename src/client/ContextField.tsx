import { useState } from 'react';
import { contextFacts } from '../shared/contextSpeed.js';
import { CONTEXT, compactAtPercent, type ModelInfo } from '../shared/types.js';
import { Button, Progress, Slider } from './ui/index.js';

interface Props {
  model: ModelInfo;
  saved: number;
  onApply: (contextTokens: number) => void;
}

const PRESETS = [
  { size: 65536, label: 'Quick chats' },
  { size: 114688, label: 'Long coding' },
  { size: 262144, label: 'Very large projects' },
];

/** Context size slider. Shows what the chosen size costs and gives while the user drags. */
export function ContextField({ model, saved, onApply }: Props) {
  const [size, setSize] = useState(saved);
  const { room, linesOfCode, speed, slower } = contextFacts(model.id, size);
  const most = contextFacts(model.id, model.maxContext).room;
  return (
    <div className="field stack">
      <label htmlFor="context">
        Context size for {model.id}: <b>{size / 1024}K tokens</b>
      </label>
      <Slider
        id="context"
        min={CONTEXT.min}
        max={model.maxContext}
        step={CONTEXT.step}
        value={size}
        aria-valuetext={`${size / 1024}K tokens`}
        aria-describedby="context-facts"
        onChange={(e) => setSize(Number(e.target.value))}
      />
      <div className="presets">
        {PRESETS.filter((p) => p.size <= model.maxContext).map((p) => (
          <Button key={p.size} className={p.size === size ? 'chip on' : 'chip'} aria-pressed={p.size === size} onClick={() => setSize(p.size)}>
            {p.label} <span className="muted">{p.size / 1024}K</span>
          </Button>
        ))}
      </div>
      <div id="context-facts" className="context-facts small">
        {speed !== undefined && slower !== undefined && (
          <>
            <span>Speed</span>
            <Progress value={100 - slower} max={100} aria-label="Speed" />
            <span>
              About {speed} tokens per second{slower > 0 ? `, ${slower}% slower than the fastest size` : ', the fastest size'}
            </span>
          </>
        )}
        <span>Memory</span>
        <Progress value={room} max={most} aria-label="Memory" />
        <span>
          Keeps about {(room / 1000).toFixed(0)}K tokens word for word, roughly {linesOfCode.toLocaleString()} lines of code
        </span>
      </div>
      <p className="small muted">
        A single answer is equally good at every size. Quality only drops when a chat outgrows its memory: at {compactAtPercent(size)}% full,
        older messages are summarised and details can get lost. For long coding sessions, 112K is a good balance.
        {speed !== undefined && ' Speeds were measured with short chats on an RTX 3070 with 8 GB. Very long chats write about 20% slower.'}
      </p>
      {size !== saved && (
        <div>
          <Button variant="primary" onClick={() => onApply(size)}>Apply and reload the model</Button>
        </div>
      )}
    </div>
  );
}
