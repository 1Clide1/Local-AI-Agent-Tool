import type { Status } from '../shared/types.js';
import { Button } from './ui/index.js';

const EXAMPLES = [
  { title: 'Explain something', text: 'Explain in simple words how ' },
  { title: 'Look something up', text: 'Search the web and tell me ' },
  { title: 'Work with files', text: 'Look at the files in this folder and tell me what this project does.' },
];
const PICTURE = { title: 'Make a picture', text: 'Make a picture of a quiet mountain lake at sunrise with light fog, realistic photo' };
const VIDEO = { title: 'Make a video', text: 'Make a video of slow waves rolling onto a sandy beach at sunset, calm camera' };

/** One sentence about the section, and examples that fill the message box. */
export function Examples({ status, onPick }: { status?: Status; onPick: (text: string) => void }) {
  const { image = false, video = false } = status?.mediaInstalled ?? {};
  return (
    <>
      <p className="muted">Ask a question, attach files, or choose a folder to work in.{(image || video) && ' For a picture or video, just describe it.'}</p>
      <div className="examples">
        {[...EXAMPLES, ...(image ? [PICTURE] : []), ...(video ? [VIDEO] : [])].map(({ title, text }) => <Button key={title} variant="outline" className="small" title={text} onClick={() => onPick(text)}>{title}</Button>)}
      </div>
    </>
  );
}
