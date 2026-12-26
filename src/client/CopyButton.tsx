import { useState } from 'react';
import { toError } from '../shared/errors.js';
import { Icon } from './ui/Icon.js';
import { Button } from './ui/index.js';

const SHOWN_MS = 1_500;

/** Copies a text. The page of a phone on the Wi-Fi has no clipboard of its own, so there an invisible field helps. */
async function copy(text: string): Promise<void> {
  // Not there on pages without HTTPS, whatever the types say.
  const { clipboard } = navigator as { clipboard?: Clipboard };
  if (clipboard) return clipboard.writeText(text);
  const field = document.createElement('textarea');
  field.value = text;
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.append(field);
  field.select();
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- the only way without HTTPS
  const isCopied = document.execCommand('copy');
  field.remove();
  if (!isCopied) throw new Error('This browser does not allow copying here. Select the text instead.');
}

interface Props {
  /** The text, or how to get it. */
  text: string | (() => Promise<string>);
  label: string;
  className: string;
  onError?: (e: Error) => void;
}

/** A small button that copies a prompt and says that it did. */
export function CopyButton({ text, label, className, onError }: Props) {
  const [isDone, setDone] = useState(false);
  const click = async () => {
    try {
      await copy(typeof text === 'string' ? text : await text());
      setDone(true);
      setTimeout(() => setDone(false), SHOWN_MS);
    } catch (error) {
      onError?.(toError(error));
    }
  };
  return (
    <Button type="button" className={className} aria-label={label} title={isDone ? 'Copied' : label} onClick={() => void click()}>
      {isDone ? <Icon name="check" /> : <Icon name="copy" />}
      <span className="visually-hidden" role="status">{isDone ? 'Copied' : ''}</span>
    </Button>
  );
}
