import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from './ui/Icon.js';
import { Button } from './ui/index.js';
import { deviceName } from './device.js';
import { keepInside, type Point } from './keepInside.js';

const CLOSED = 'silent-hint-closed';
const STEP = 24;
const ARROWS: Record<string, Point> = { ArrowLeft: { x: -STEP, y: 0 }, ArrowRight: { x: STEP, y: 0 }, ArrowUp: { x: 0, y: -STEP }, ArrowDown: { x: 0, y: STEP } };

/** The browser says what kind of device it is, but not whether it is on silent. */
const howTo = (device: string): string =>
  device === 'iPhone' ? 'Use the side switch or the action button.' : device === 'iPad' ? 'Tap the bell in the Control Center.' : 'Turn up the media volume.';

/**
 * A small note on the message box of phones and tablets: on silent, nothing is heard. It blocks nothing, can be dragged away, and never
 * comes back once it was closed.
 */
export function SilentHint({ isReadAloud }: { isReadAloud: boolean }) {
  const [isClosed, setClosed] = useState(() => localStorage.getItem(CLOSED) !== null);
  const [at, setAt] = useState<Point>({ x: 0, y: 0 });
  const card = useRef<HTMLDivElement>(null);
  const place = useRef(at);
  const device = deviceName();
  const isShown = isReadAloud && !isClosed && device !== undefined;

  const moveTo = (next: Point) => {
    const box = card.current?.getBoundingClientRect();
    if (!box) return;
    // Where it would be without having been moved.
    const home = { left: box.left - place.current.x, top: box.top - place.current.y, width: box.width, height: box.height };
    place.current = keepInside(next, home, { width: innerWidth, height: innerHeight });
    setAt(place.current);
  };

  useEffect(() => {
    const el = card.current;
    if (!el || !isShown) return;
    let from: (Point & { id: number }) | undefined;
    const down = (e: PointerEvent) => {
      if ((e.target as Element).closest('.close')) return;
      from = { id: e.pointerId, x: e.clientX - place.current.x, y: e.clientY - place.current.y };
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (from?.id === e.pointerId) moveTo({ x: e.clientX - from.x, y: e.clientY - from.y });
    };
    const up = () => (from = undefined);
    // The keyboard or a turned phone can leave it outside.
    const fit = () => moveTo(place.current);
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    addEventListener('resize', fit);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      removeEventListener('resize', fit);
    };
  }, [isShown]);

  if (!isShown) return null;
  const close = () => {
    localStorage.setItem(CLOSED, 'yes');
    setClosed(true);
  };
  const nudge = (e: KeyboardEvent) => {
    const by = ARROWS[e.key];
    if (!by) return;
    e.preventDefault();
    moveTo({ x: at.x + by.x, y: at.y + by.y });
  };
  return (
    <div className="hint-anchor">
      <div ref={card} className="silent-hint" role="note" style={{ translate: `${at.x}px ${at.y}px` }}>
        <Button className="grip" aria-label="Move this hint with the arrow keys" onKeyDown={nudge}><span aria-hidden="true" /></Button>
        <p><b>No sound?</b> Turn off silent mode on your {device}. {howTo(device)}</p>
        <Button className="close" aria-label="Close" onClick={close}><Icon name="close" /></Button>
      </div>
    </div>
  );
}
