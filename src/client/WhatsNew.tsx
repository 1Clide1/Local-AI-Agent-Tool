import { useEffect, useRef, useState } from 'react';
import { Button, Dialog } from './ui/index.js';
import { api } from './api.js';
import { Markdown } from './Markdown.js';

interface Props {
  version: string;
  onClose: () => void;
  onError: (e: Error) => void;
}

/** Shows once after an update what changed. */
export function WhatsNew({ version, onClose, onError }: Props) {
  const [text, setText] = useState<string>();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    api.news().then((news) => setText(news.text), onError);
  }, [onError]);
  useEffect(() => {
    if (text === undefined) return;
    // The intro comes first.
    const timer = setInterval(() => {
      if (document.querySelector('.splash')) return;
      clearInterval(timer);
      if (dialog.current && !dialog.current.open) dialog.current.showModal();
    }, 300);
    return () => clearInterval(timer);
  }, [text]);
  if (text === undefined) return null;
  return (
    <Dialog ref={dialog} className="offer news" aria-labelledby="news-title" onClose={onClose}>
      <h2 id="news-title">Updated to version {version}</h2>
      <div className="news-text">{text ? <Markdown text={text} /> : <p>Small improvements.</p>}</div>
      <Button variant="primary" autoFocus onClick={() => dialog.current?.close()}>Continue</Button>
    </Dialog>
  );
}
