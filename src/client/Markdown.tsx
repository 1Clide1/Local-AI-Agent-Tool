import { Suspense } from 'react';
import { loadAhead } from './loadAhead.js';

const MarkdownText = loadAhead(() => import('./MarkdownText.js').then((m) => m.MarkdownText));

/** Text with formatting, as models write it. Until the formatter is loaded, the plain text shows. */
export const Markdown = ({ text }: { text: string }) => (
  <Suspense fallback={<div className="md plain">{text}</div>}>
    <MarkdownText text={text} />
  </Suspense>
);
