import { useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from 'react';
import { ENGINE_LABELS, MEDIA_WORDS, type MediaKind, type MediaSettings } from '../shared/media.js';
import type { Attachment, Status } from '../shared/types.js';
import { MediaOptions } from './MediaOptions.js';
import { MicButton } from './MicButton.js';

interface Props {
  status?: Status;
  /** Set while the picture or video engine is on instead of the chat model. */
  media?: MediaKind;
  draft: string;
  attachments: Attachment[];
  /** The chat on screen is being answered. */
  isAnswering: boolean;
  /** Any chat is being answered. */
  isBusy: boolean;
  onDraft: (text: string) => void;
  onAttachments: (attachments: Attachment[]) => void;
  onUpload: (files: File[]) => void;
  onSend: (text?: string) => void;
  onStop: () => void;
  onMediaSettings: (settings: MediaSettings) => void;
  onBackToChat: () => void;
  onError: (e: Error) => void;
}

/** The message box: typing, dropping and pasting files, speaking, and the picture and video options. */
export function Composer(props: Props) {
  const { status, media, draft, attachments, isAnswering, isBusy, onDraft, onAttachments, onUpload, onSend, onStop, onMediaSettings, onBackToChat, onError } = props;
  const [isDropping, setDropping] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const isReady = status?.model.state === 'ready';
  /** The message has to wait for the current answer or for the model to load. */
  const mustWait = isBusy || status?.model.state === 'starting';

  const onSpoken = (said: string, sendNow: boolean) => {
    const text = draft.trim() ? `${draft.trimEnd()} ${said}` : said;
    onDraft(text); // stays in the box if it cannot be sent yet
    if (sendNow) onSend(text);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      onSend();
    }
  };
  /** Pasted screenshots and files become attachments; pasted text is left to the browser. */
  const onPaste = (e: ClipboardEvent) => {
    const files = [...e.clipboardData.files];
    if (files.length === 0) return;
    e.preventDefault();
    onUpload(files);
  };
  const onDragOver = (e: DragEvent) => {
    e.preventDefault();
    setDropping(true);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDropping(false);
    onUpload([...e.dataTransfer.files]);
  };

  return (
    <div className="composer">
      {media && (isReady || status?.model.state === 'starting') && !isBusy && (
        <p className="small muted engine-note">
          Messages make {MEDIA_WORDS[media]}s now. The chat model is off.
          <button className="small outline" onClick={onBackToChat}>Switch back to {ENGINE_LABELS.chat.toLowerCase()}</button>
        </p>
      )}
      <div className={isDropping ? 'box drop' : 'box'} onDragOver={onDragOver} onDragLeave={() => setDropping(false)} onDrop={onDrop}>
        {attachments.length > 0 && (
          <div className="chips">
            {attachments.map((a) => (
              <span className="chip" key={a.path}>
                {a.name}
                <button aria-label={`Remove ${a.name}`} onClick={() => onAttachments(attachments.filter((x) => x !== a))}>✕</button>
              </span>
            ))}
          </div>
        )}
        <textarea
          aria-label="Message"
          placeholder={media ? `Describe the ${MEDIA_WORDS[media]} you want` : 'Ask anything, or drop files here'}
          value={draft}
          onChange={(e) => onDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
        />
        <div className="bar">
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              onUpload([...(e.target.files ?? [])]);
              e.target.value = '';
            }}
          />
          {media && status ? (
            <MediaOptions kind={media} settings={status.settings.media} onChange={onMediaSettings} />
          ) : (
            <button className="small" onClick={() => picker.current?.click()}>Attach files</button>
          )}
          {status?.speech && status.settings.voice && <MicButton onText={onSpoken} onError={onError} />}
          <span className="grow" />
          {isAnswering && <button className="outline" onClick={onStop}>Stop</button>}
          {(!isAnswering || draft.trim()) && (
            <button
              className="primary"
              title={mustWait ? 'Sent when the model is free' : undefined}
              disabled={!draft.trim() || !(isReady || mustWait)}
              onClick={() => onSend()}
            >
              {mustWait ? 'Queue' : media ? 'Create' : 'Send'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
