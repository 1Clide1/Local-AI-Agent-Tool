import { MEDIA_WORDS, type MediaKind } from '../shared/media.js';

const CHAT = [
  { title: 'Explain something', text: 'Explain in simple words how ' },
  { title: 'Look something up', text: 'Search the web and tell me ' },
  { title: 'Work with files', text: 'Look at the files in this folder and tell me what this project does.' },
];
const MEDIA: Record<MediaKind, { title: string; text: string }[]> = {
  image: [
    { title: 'Landscape', text: 'A quiet mountain lake at sunrise with light fog, realistic photo' },
    { title: 'Logo', text: 'A simple flat logo of a fox head, orange and white, on a plain background' },
    { title: 'Painting', text: 'A small harbor town in the evening, oil painting with warm colors' },
  ],
  video: [
    { title: 'Nature', text: 'Slow waves rolling onto a sandy beach at sunset, calm camera' },
    { title: 'City', text: 'Rain on a street at night with neon lights reflecting in puddles' },
  ],
};

/** One sentence about the section, and examples that fill the message box. */
export function Examples({ media, onPick }: { media?: MediaKind; onPick: (text: string) => void }) {
  return (
    <>
      <p className="muted">{media ? `Describe the ${MEDIA_WORDS[media]} you want in one or two sentences.` : 'Ask a question, attach files, or choose a folder to work in.'}</p>
      <div className="examples">
        {(media ? MEDIA[media] : CHAT).map(({ title, text }) => <button key={title} className="outline small" title={text} onClick={() => onPick(text)}>{title}</button>)}
      </div>
    </>
  );
}
