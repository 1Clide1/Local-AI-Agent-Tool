import { useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from 'react';
import type { MediaKind, MediaSettings } from '../shared/media.js';
import type { Attachment, Status } from '../shared/types.js';
import { Icon } from './ui/Icon.js';
import { Button, TextArea } from './ui/index.js';
import { canSend } from './canSend.js';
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
  onSend: (text?: string, isSpoken?: boolean) => void;
  onStop: () => void;
  onMediaSettings: (settings: MediaSettings) => void;
  onError: (e: Error) => void;
}

/** The message box: typing, dropping and pasting files, speaking, and the picture and video options. */
export function Composer(props: Props) {
  const { status, media, draft, attachments, isAnswering, isBusy, onDraft, onAttachments, onUpload, onSend, onStop, onMediaSettings, onError } = props;
  const [isDropping, setDropping] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const isReady = canSend(status, isBusy);
  /** The message has to wait for the current answer or for the model to load. */
  const mustWait = isBusy || status?.model.state === 'starting';

  const onSpoken = (said: string) => {
    const text = draft.trim() ? `${draft.trimEnd()} ${said}` : said;
    onDraft(text); // stays in the box if it cannot be sent
    onSend(text, true);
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
      <div className={isDropping ? 'box drop' : 'box'} onDragOver={onDragOver} onDragLeave={() => setDropping(false)} onDrop={onDrop}>
        {attachments.length > 0 && (
          <div className="chips">
            {attachments.map((a) => (
              <span className="chip" key={a.path}>
                {a.name}
                <Button aria-label={`Remove ${a.name}`} onClick={() => onAttachments(attachments.filter((x) => x !== a))}><Icon name="close" /></Button>
              </span>
            ))}
          </div>
        )}
        <TextArea
          aria-label="Message"
          placeholder={status && (status.mediaInstalled.image || status.mediaInstalled.video) ? 'Ask anything, or describe a picture or video' : 'Ask anything, or drop files here'}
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
          <Button className="small" onClick={() => picker.current?.click()}><Icon name="attach" /> Attach files</Button>
          {media && status && <MediaOptions kind={media} settings={status.settings.media} onChange={onMediaSettings} />}
          {status?.speech && status.settings.voice && <MicButton onText={onSpoken} onError={onError} />}
          <span className="grow" />
          {isAnswering && <Button variant="outline" onClick={onStop}>Stop</Button>}
          {(!isAnswering || draft.trim()) && (
            <Button
              variant="primary"
              title={mustWait ? 'Sent when the model is free' : undefined}
              disabled={!draft.trim() || !(isReady || mustWait)}
              onClick={() => onSend()}
            >
              {mustWait ? 'Queue' : 'Send'}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
