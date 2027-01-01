import { useRef, useState, type MouseEvent } from 'react';
import { MEDIA_WORDS } from '../shared/media.js';
import type { MessagePart } from '../shared/types.js';
import { Button } from './ui/index.js';
import { Icon } from './ui/Icon.js';
import { api } from './api.js';

interface Props {
  part: Extract<MessagePart, { type: 'media' }>;
  chatId: string;
  /** Ask whether it is what the user wanted. Not while the answer is still being made. */
  canRate: boolean;
  /** Missing while the answer is still being made. */
  onSave?: (name: string, save: boolean) => void;
  /** Makes the same video without sound. Missing if there is one already. */
  onMute?: (name: string) => Promise<void>;
}

/** A picture or video in the chat. Shows the original file, asks whether to save it, and offers that on a right click too. */
export function Creation({ part: { kind, name, prompt, hasSound, source, isBlurred, madeBy, saved, isGood }, chatId, canRate, onSave, onMute }: Props) {
  const url = `/previews/${chatId}/${encodeURIComponent(name)}`;
  const word = source ? 'screenshot' : MEDIA_WORDS[kind];
  const [isHidden, setHidden] = useState(!!isBlurred);
  const [isMuting, setMuting] = useState(false);
  const [liked, setLiked] = useState(isGood);
  const rate = (next: boolean) => {
    const before = liked;
    setLiked(next);
    api.likeCreation(chatId, name, next).catch(() => setLiked(before));
    if (!next) document.querySelector<HTMLElement>('.composer textarea, .composer input')?.focus();
  };
  const menu = useRef<HTMLDivElement>(null);
  const inline = useRef<HTMLVideoElement>(null);
  const full = useRef<HTMLDialogElement>(null);
  const [isFull, setFull] = useState(false);
  const openFull = () => {
    closeMenu();
    // The large video goes on where the small one was, and only one of them is heard.
    inline.current?.pause();
    setFull(true);
    full.current?.showModal();
  };
  const openMenu = (e: MouseEvent) => {
    e.preventDefault();
    const box = menu.current;
    if (!box) return;
    box.showPopover();
    // Measured after opening, so that it stays inside the window.
    box.style.left = `${Math.min(e.clientX, innerWidth - box.offsetWidth - 8)}px`;
    box.style.top = `${Math.min(e.clientY, innerHeight - box.offsetHeight - 8)}px`;
  };
  const closeMenu = () => menu.current?.hidePopover();
  return (
    <figure className={source ? 'creation screenshot' : 'creation'}>
      <div className={isHidden ? 'shown blurred' : 'shown'} onContextMenu={openMenu}>
        {kind === 'image'
          ? <button type="button" className="zoom" title="Full screen" disabled={isHidden} onClick={openFull}><img src={url} alt={prompt} /></button>
          : <video ref={inline} src={url} controls={!isHidden} loop aria-label={prompt} />}
        {!isHidden && <Button className="expand" title="Full screen" aria-label={`Show the ${word} in full screen`} onClick={openFull}><Icon name="expand" /></Button>}
        {isHidden && <Button variant="primary" onClick={() => setHidden(false)}>Show {word}</Button>}
      </div>
      <div ref={menu} popover="auto" className="menu">
        {onSave && (
          <Button onClick={() => { closeMenu(); onSave(name, true); }}>Save {word}</Button>
        )}
        {!isHidden && <Button onClick={openFull}>Full screen</Button>}
        <a href={url} download={name} onClick={closeMenu}>Download {word}</a>
      </div>
      {/* Made only while open, so that the chat does not load every video twice. Escape closes it too. */}
      <dialog ref={full} className="full-view" aria-label={prompt} onClose={() => setFull(false)}>
        {isFull && (
          <>
            {kind === 'image'
              ? <img src={url} alt={prompt} />
              : <video src={url} controls autoPlay loop aria-label={prompt} onLoadedMetadata={(e) => { e.currentTarget.currentTime = inline.current?.currentTime ?? 0; }} />}
            <Button variant="primary" onClick={() => full.current?.close()}>Close</Button>
          </>
        )}
      </dialog>
      <figcaption className="small">
        {source && <a className="muted" href={source} target="_blank" rel="noreferrer">{new URL(source).hostname}</a>}
        {madeBy && madeBy.length > 0 && <span className="muted">Made by {madeBy.join(', then ')}</span>}
        {hasSound !== undefined && <span className="muted">{hasSound ? 'With sound' : 'Without sound'}</span>}
        {isBlurred && !isHidden && <Button variant="outline" className="small" onClick={() => setHidden(true)}>Blur</Button>}
        {hasSound && onMute && (
          <Button variant="outline" className="small" disabled={isMuting} onClick={() => { setMuting(true); void onMute(name).finally(() => setMuting(false)); }}>
            Also without sound
          </Button>
        )}
        {!source && canRate && liked === undefined && (
          <>
            <span>Is this what you wanted?</span>
            <Button variant="outline" className="small" title="The app remembers how it described this and does it the same way for similar wishes" onClick={() => rate(true)}>Yes, like that</Button>
            <Button variant="outline" className="small" onClick={() => rate(false)}>Not quite</Button>
          </>
        )}
        {!source && canRate && liked !== undefined && (
          <>
            <span role="status">{liked ? 'Remembered for similar wishes.' : 'Write below what should be different. It is made again and remembered.'}</span>
            <Button variant="outline" className="small" onClick={() => rate(!liked)}>{liked ? 'Not quite' : 'It is good after all'}</Button>
          </>
        )}
        {saved === undefined && onSave && (
          <>
            <span>Save this {word}?</span>
            <Button variant="outline" className="small" onClick={() => onSave(name, true)}>Save</Button>
            <Button variant="outline" className="small" onClick={() => onSave(name, false)}>No thanks</Button>
          </>
        )}
        {saved === false && <span className="muted">Not saved. Right-click the {word} to save it.</span>}
        {saved && (
          <>
            <span className="muted">Saved in the creations folder</span>
            <Button variant="outline" className="small" onClick={() => void api.openCreationsFolder().catch(console.error)}>Open folder</Button>
          </>
        )}
      </figcaption>
    </figure>
  );
}
