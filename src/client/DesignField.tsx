import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Settings } from '../shared/types.js';
import { DESIGNS, designOf, placeOf, settingsFor, turn, type DesignId } from './designs.js';
import { applyDesign, applyTerminal } from './theme.js';
import { RetroArrow } from './ui/RetroArrow.js';
import { Button } from './ui/index.js';

const PRESS_MS = 170;
/** Going through the designs quickly saves only the one where it ends. */
const SAVE_MS = 350;
/** These use the arrow keys themselves. */
const USES_ARROWS = 'input:not([type="checkbox"]), select, textarea, [role="tab"], [role="listbox"], [contenteditable="true"], pre';

/** A small picture of the app in one of the designs. */
const Preview = ({ id }: { id: DesignId }) => (
  <div className={`mini mini-${id}`} aria-hidden="true">
    <div className="mini-side"><i /><i /><i className="on" /><i /></div>
    <div className="mini-main">
      <div className="mini-top"><b /><span /></div>
      <div className="mini-user" />
      <div className="mini-card"><i /><i /></div>
      <div className="mini-box"><span /><b /></div>
    </div>
  </div>
);

interface Props {
  settings: Settings;
  save: (change: Partial<Settings>) => void;
}

/** Chooses the design like a character in a game: with the arrows, the arrow keys or the dots. The whole app changes at once. */
export function DesignField({ settings, save }: Props) {
  const [index, setIndex] = useState(() => DESIGNS.findIndex(({ id }) => id === designOf(settings)));
  const [pressed, setPressed] = useState(0);
  const latest = useRef({ index, save });
  const waiting = useRef<{ timer: ReturnType<typeof setTimeout>; id: DesignId }>(undefined);
  useEffect(() => {
    latest.current = { index, save };
  });

  const choose = useCallback((next: number) => {
    const design = DESIGNS[next];
    if (!design || next === latest.current.index) return;
    latest.current.index = next;
    setIndex(next);
    const change = settingsFor(design.id);
    applyTerminal(change.terminalStyle === true);
    if (change.design) applyDesign(change.design);
    clearTimeout(waiting.current?.timer);
    waiting.current = { id: design.id, timer: setTimeout(() => {
      waiting.current = undefined;
      latest.current.save(change);
    }, SAVE_MS) };
  }, []);
  const go = useCallback((by: 1 | -1) => {
    setPressed(by);
    choose(turn(latest.current.index, by, DESIGNS.length));
  }, [choose]);

  useEffect(() => {
    if (pressed === 0) return;
    const timer = setTimeout(() => setPressed(0), PRESS_MS);
    return () => clearTimeout(timer);
  }, [pressed, index]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : undefined;
      if (by === undefined || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.target instanceof Element && e.target.closest(USES_ARROWS)) || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      go(by);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [go]);
  // Somebody who leaves the page right after the choice means it too.
  useEffect(() => () => {
    if (!waiting.current) return;
    clearTimeout(waiting.current.timer);
    latest.current.save(settingsFor(waiting.current.id));
  }, []);

  const now = DESIGNS[index] ?? DESIGNS[0];
  return (
    <section className="field stack designs" aria-roledescription="carousel" aria-label="Design of the app">
      <span>
        Design
        <p className="small muted">Click the arrows, or use the arrow keys on your keyboard. The app changes at once. Phones keep the look of their own system.</p>
      </span>
      <div className="stage">
        <RetroArrow side="left" isPressed={pressed === -1} aria-label="Previous design" onClick={() => go(-1)} />
        <div className="reel">
          {DESIGNS.map(({ id }, i) => {
            const place = placeOf(i, index, DESIGNS.length);
            return <div key={id} className={`slide ${place === 0 ? 'middle' : Math.abs(place) > 1 ? 'away' : ''}`} style={{ '--place': place } as CSSProperties}><Preview id={id} /></div>;
          })}
        </div>
        <RetroArrow side="right" isPressed={pressed === 1} aria-label="Next design" onClick={() => go(1)} />
      </div>
      <div className="design-name" aria-live="polite" key={now.id}>
        <b>{now.name}</b>
        <span className="small muted">{now.words}</span>
      </div>
      <div className="design-dots">
        {DESIGNS.map(({ id, name }, i) => <Button key={id} aria-label={name} aria-current={i === index} title={name} onClick={() => choose(i)}><i /></Button>)}
        <span className="small muted">{index + 1} / {DESIGNS.length}</span>
      </div>
    </section>
  );
}
