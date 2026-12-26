import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { memo, useMemo } from 'react';

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  }
  // Long lines scroll, and people with a keyboard have to get there.
  if (node.tagName === 'PRE') node.setAttribute('tabindex', '0');
});

/** One paragraph, list, table or piece of code. It fades in once, when it appears. */
const Block = memo(function Block({ text }: { text: string }) {
  // Remote images are dropped: model output could use them to leak data.
  const html = useMemo(() => DOMPurify.sanitize(marked.parse(text, { async: false }), { FORBID_TAGS: ['img', 'style', 'form'] }), [text]);
  return <div className="block" dangerouslySetInnerHTML={{ __html: html }} />;
});

/** Links that are explained at the end of the text need the whole text. */
const HAS_REFERENCES = /^\s{0,3}\[[^\]]+\]:\s*\S/m;

/** Splits a text into its blocks. While it is being written, only the last one changes, so the others are not worked on again. */
export function blocksOf(text: string): string[] {
  if (HAS_REFERENCES.test(text)) return [text];
  return marked.lexer(text).filter((token) => token.type !== 'space').map((token) => token.raw);
}

/** Text with formatting, as models write it. */
export const MarkdownText = memo(function MarkdownText({ text }: { text: string }) {
  const blocks = useMemo(() => blocksOf(text), [text]);
  return (
    <div className="md">
      {blocks.map((block, i) => <Block key={i} text={block} />)}
    </div>
  );
});
