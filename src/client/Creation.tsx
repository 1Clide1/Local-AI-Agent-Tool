import { useRef, useState, type MouseEvent } from 'react';
import { MEDIA_WORDS } from '../shared/media.js';
import type { MessagePart } from '../shared/types.js';
import { api } from './api.js';

interface Props {
  part: Extract<MessagePart, { type: 'media' }>;
  chatId: string;
  /** Missing while the answer is still being made. */
  onSave?: (name: string, save: boolean) => void;
  /** Makes the same video without sound. Missing if there is one already. */
  onMute?: (name: string) => Promise<void>;
}

/** A picture or video in the chat. Shows the original file, asks whether to save it, and offers that on a right click too. */
export function Creation({ part: { kind, name, prompt, hasSound, source, isBlurred, saved }, chatId, onSave, onMute }: Props) {
  const url = `/previews/${chatId}/${encodeURIComponent(name)}`;
  const word = source ? 'screenshot' : MEDIA_WORDS[kind];
  const [isHidden, setHidden] = useState(!!isBlurred);
  const [isMuting, setMuting] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const openMenu = (e: MouseEvent) => {
    e.preventDefault();
    const { style } = menu.current!;
    menu.current!.showPopover();
    // Measured after opening, so that it stays inside the window.
    style.left = `${Math.min(e.clientX, innerWidth - menu.current!.offsetWidth - 8)}px`;
    style.top = `${Math.min(e.clientY, innerHeight - menu.current!.offsetHeight - 8)}px`;
  };
  const closeMenu = () => menu.current!.hidePopover();
  return (
    <figure className={source ? 'creation screenshot' : 'creation'}>
      <div className={isHidden ? 'blurred' : undefined} onContextMenu={openMenu}>
        {kind === 'image' ? <img src={url} alt={prompt} /> : <video src={url} controls={!isHidden} loop aria-label={prompt} />}
        {isHidden && <button className="primary" onClick={() => setHidden(false)}>Show {word}</button>}
      </div>
      <div ref={menu} popover="auto" className="menu">
        {onSave && (
          <button onClick={() => { closeMenu(); onSave(name, true); }}>Save {word}</button>
        )}
        <a href={url} download={name} onClick={closeMenu}>Download {word}</a>
      </div>
      <figcaption className="small">
        {source && <a className="muted" href={source} target="_blank" rel="noreferrer">{new URL(source).hostname}</a>}
        {hasSound !== undefined && <span className="muted">{hasSound ? 'With sound' : 'Without sound'}</span>}
        {isBlurred && !isHidden && <button className="outline small" onClick={() => setHidden(true)}>Blur</button>}
        {hasSound && onMute && (
          <button className="outline small" disabled={isMuting} onClick={() => { setMuting(true); void onMute(name).finally(() => setMuting(false)); }}>
            Also without sound
          </button>
        )}
        {saved === undefined && onSave && (
          <>
            <span>Save this {word}?</span>
            <button className="outline small" onClick={() => onSave(name, true)}>Save</button>
            <button className="outline small" onClick={() => onSave(name, false)}>No thanks</button>
          </>
        )}
        {saved === false && <span className="muted">Not saved. Right-click the {word} to save it.</span>}
        {saved && (
          <>
            <span className="muted">Saved in the creations folder</span>
            <button className="outline small" onClick={() => void api.openCreationsFolder().catch(console.error)}>Open folder</button>
          </>
        )}
      </figcaption>
    </figure>
  );
}
