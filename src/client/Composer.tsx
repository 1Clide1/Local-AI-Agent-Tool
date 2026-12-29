import { useState, type ClipboardEvent, type DragEvent, type KeyboardEvent } from 'react';
import type { MediaKind, MediaSettings } from '../shared/media.js';
import type { Attachment, Settings, Status } from '../shared/types.js';
import { AttachButtons, AttachedFiles } from './AttachBar.js';
import { SkillPicker } from './SkillPicker.js';
import { Button, TextArea } from './ui/index.js';
import { canSend } from './canSend.js';
import { MediaOptions } from './MediaOptions.js';
import { MicButton } from './MicButton.js';
import { setDraft, useDraft } from './draft.js';

interface Props {
  status?: Status;
  /** Set while the picture or video engine is on instead of the chat model. */
  media?: MediaKind;
  attachments: Attachment[];
  /** The chat on screen is being answered. */
  isAnswering: boolean;
  /** Any chat is being answered. */
  isBusy: boolean;
  onAttachments: (attachments: Attachment[]) => void;
  onUpload: (files: File[]) => void;
  onSkills: (skills: Settings['skills']) => void;
  onSend: (text?: string, isSpoken?: boolean) => void;
  onStop: () => void;
  /** The last answer was stopped or interrupted, and can go on. */
  onContinue?: () => void;
  onMediaSettings: (settings: MediaSettings) => void;
  onError: (e: Error) => void;
}

/** The message box: typing, dropping and pasting files, speaking, and the picture and video options. */
export function Composer(props: Props) {
  const { status, media, attachments, isAnswering, isBusy, onAttachments, onUpload, onSend, onStop, onContinue, onMediaSettings, onSkills, onError } = props;
  const draft = useDraft();
  const [isDropping, setDropping] = useState(false);
  const isReady = canSend(status, isBusy);
  /** The message has to wait for the current answer or for the model to load. */
  const mustWait = isBusy || status?.model.state === 'starting';

  const onSpoken = (said: string) => {
    const text = draft.trim() ? `${draft.trimEnd()} ${said}` : said;
    setDraft(text); // stays in the box if it cannot be sent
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
        <AttachedFiles files={attachments} onChange={onAttachments} />
        <TextArea
          aria-label="Message"
          placeholder={status && (status.mediaInstalled.image || status.mediaInstalled.video) ? 'Ask anything, or describe a picture or video' : 'Ask anything, or drop files here'}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
        />
        <div className="bar">
          <AttachButtons onFiles={onUpload} />
          {status && (media !== undefined || status.engine === 'chat') && <SkillPicker skills={status.settings.skills} kinds={[media ?? 'text']} onChange={onSkills} onError={onError} />}
          {media && status && <MediaOptions kind={media} settings={status.settings.media} onChange={onMediaSettings} />}
          {status?.speech && status.settings.voice && <MicButton onText={onSpoken} onError={onError} />}
          <span className="grow" />
          {isAnswering && <Button variant="outline" onClick={onStop}>Stop</Button>}
          {onContinue && !isAnswering && !draft.trim() && attachments.length === 0 ? (
            <Button variant="primary" title="Goes on where the last answer ended" onClick={onContinue}>Continue</Button>
          ) : (!isAnswering || draft.trim()) && (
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
