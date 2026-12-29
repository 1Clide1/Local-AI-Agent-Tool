import { useId, type ReactNode } from 'react';
import { Button } from './ui/index.js';

/** A small question mark. It explains something as long as the mouse, the keyboard or a finger is on it. */
export function HintBubble({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  return (
    <span className="hint-bubble">
      <Button type="button" className="small" aria-label={label} aria-describedby={id} onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.blur()}>?</Button>
      <span role="tooltip" id={id}>{children}</span>
    </span>
  );
}
