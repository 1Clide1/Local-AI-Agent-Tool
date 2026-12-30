import { useEffect, useRef, useState } from 'react';
import type { MediaKind } from '../shared/media.js';

export type Mode = 'text' | MediaKind;
const WORDS: Record<Mode, string> = { text: 'Text mode', image: 'Photo mode', video: 'Video mode' };
/** What the voice says when the mode changes. It takes turns, so that it does not sound like a machine. */
const ALOUD: Record<Mode, string[]> = {
  text: ['Back to text. Ask me anything.', 'I am back to words now.', 'Text mode again. What is next?'],
  image: ['Photo mode. Tell me what you want to see.', 'I switched to pictures. Describe your scene.', 'The camera is ready. What shall I make?'],
  video: ['Video mode. Describe a short scene.', 'I switched to videos. What should move?', 'Film is rolling. What happens in it?'],
};
let said = 0;
export const modeAloud = (mode: Mode): string => ALOUD[mode][said++ % ALOUD[mode].length] ?? WORDS[mode];
const SHOWN_MS = 1_600;

/** Corners as in the finder of a camera, and a lens. */
const Finder = () => (
  <svg viewBox="0 0 400 300" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
    <path d="M20 70V20h50M330 20h50v50M380 230v50h-50M70 280H20v-50" />
    <circle cx="200" cy="150" r="62" /><circle cx="200" cy="150" r="40" />
    <path d="M200 88l35 42M255 122l-19 51M253 183l-54 7M200 212l-35-42M145 178l19-51M147 117l54-7" />
  </svg>
);

/** A strip of film. It is drawn twice as long as needed, so that it can run without a visible end. */
const Film = () => (
  <div className="film" aria-hidden="true"><i /></div>
);

/** What the transition shows next to its name. Photos have the sound of a shutter instead, because a flash over the whole page was too much. */
const Sign = ({ mode }: { mode: Mode }) => mode === 'text'
  ? <span className="mode-lines"><i /><i /><i /></span>
  : null;

/** The background of the chat while a model for pictures or videos is on, with a short transition between text, photos and videos. */
export function ModeScene({ mode, onChange }: { mode: Mode; onChange?: (mode: Mode) => void }) {
  const before = useRef(mode);
  const latest = useRef(onChange);
  const [change, setChange] = useState<{ to?: Mode; count: number }>();
  useEffect(() => {
    latest.current = onChange;
  });
  useEffect(() => {
    if (before.current === mode) return;
    before.current = mode;
    latest.current?.(mode);
    setChange((last) => ({ to: mode, count: (last?.count ?? 0) + 1 }));
    const timer = setTimeout(() => setChange((last) => last && { count: last.count }), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [mode]);
  return (
    <>
      <div className={`mode-scene ${mode}`}>
        {mode === 'image' && <Finder />}
        {mode === 'video' && <Film />}
      </div>
      {change?.to && <div key={change.count} className={`mode-change ${change.to}`} aria-hidden="true"><b><Sign mode={change.to} />{WORDS[change.to]}</b></div>}
      <span className="visually-hidden" role="status">{change?.to ? WORDS[change.to] : ''}</span>
    </>
  );
}
