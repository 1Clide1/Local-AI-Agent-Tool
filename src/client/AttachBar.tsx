import { useRef, type ReactNode } from 'react';
import type { Attachment } from '../shared/types.js';
import { PICTURE_FILE, VIDEO_FILE } from '../shared/media.js';
import { Icon } from './ui/Icon.js';
import { Button } from './ui/index.js';

const MOST_MEDIA = 4;
const MOST_TEXTS = 20;
const LARGEST_TEXT = 200_000;
const TEXT_FILE = /\.(?:txt|md|csv|tsv|json|ya?ml|toml|xml|html?|css|scss|[cm]?[jt]sx?|py|java|kt|go|rs|c|h|cpp|hpp|cs|php|rb|swift|sql|sh|ps1|bat|vue|svelte|ini|log|pdf|docx)$/i;
const NOT_WANTED = /(?:^|\/)(?:node_modules|\.git|dist|build|vendor|\.next|coverage)\/|package-lock\.json$/i;

/** What helps most in a folder: the newest photos and videos, because models can only look at a few, and texts and code that are not too large. */
export function pickFromFolder(files: File[]): File[] {
  const wanted = files.filter((file) => !NOT_WANTED.test(file.webkitRelativePath || file.name)).sort((a, b) => b.lastModified - a.lastModified);
  const media = wanted.filter(({ name }) => PICTURE_FILE.test(name) || VIDEO_FILE.test(name)).slice(0, MOST_MEDIA);
  const texts = wanted.filter(({ name, size }) => TEXT_FILE.test(name) && (size <= LARGEST_TEXT || /\.(?:pdf|docx)$/i.test(name))).slice(0, MOST_TEXTS);
  return [...media, ...texts];
}

/** The buttons for adding files or a whole folder, in Chat and Agents. */
export function AttachButtons({ onFiles, children }: { onFiles: (files: File[]) => void; children?: ReactNode }) {
  const picker = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={picker} type="file" multiple hidden aria-label="Files to attach" onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
      <Button type="button" className="small" onClick={() => picker.current?.click()}><Icon name="attach" /> Attach files</Button>
      <input ref={folder} type="file" multiple hidden aria-label="Folder to attach" {...{ webkitdirectory: '' }} onChange={(e) => { onFiles(pickFromFolder([...(e.target.files ?? [])])); e.target.value = ''; }} />
      <Button type="button" className="small" title={`Adds up to ${MOST_MEDIA} photos and videos and ${MOST_TEXTS} texts of a folder, the newest first`} onClick={() => folder.current?.click()}><Icon name="folder" /> Folder</Button>
      {children}
    </>
  );
}

/** The files that go along with the next message. */
export function AttachedFiles({ files, onChange }: { files: Attachment[]; onChange: (files: Attachment[]) => void }) {
  if (files.length === 0) return null;
  return (
    <div className="chips">
      {files.map((file) => (
        <span className="chip" key={file.path}>
          {file.name}
          <Button type="button" aria-label={`Remove ${file.name}`} onClick={() => onChange(files.filter((x) => x !== file))}><Icon name="close" /></Button>
        </span>
      ))}
    </div>
  );
}
