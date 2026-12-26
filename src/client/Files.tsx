import { useEffect, useState } from 'react';
import type { FileEntry } from '../shared/types.js';
import { Icon } from './ui/Icon.js';
import { Pre } from './Pre.js';
import { Button } from './ui/index.js';
import { api } from './api.js';
import { errorText } from '../shared/errors.js';

interface FolderProps {
  chatId: string;
  path: string;
  onOpen: (file: FileEntry) => void;
}

/** One folder of the tree. Its content is only loaded when it is opened. */
function Folder({ chatId, path, onOpen }: FolderProps) {
  const [entries, setEntries] = useState<FileEntry[]>();
  const [error, setError] = useState('');
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    let current = true;
    api.tree(chatId, path).then(
      (list) => current && setEntries(list),
      (e: unknown) => current && setError(errorText(e)),
    );
    return () => {
      current = false;
    };
  }, [chatId, path]);

  const toggle = (entry: FileEntry) => {
    const next = new Set(open);
    if (!next.delete(entry.path)) next.add(entry.path);
    setOpen(next);
  };

  if (error) return <p className="small error">{error}</p>;
  if (entries?.length === 0) return <p className="small muted">Empty folder</p>;
  return (
    <ul>
      {entries?.map((entry) => (
        <li key={entry.path}>
          <Button
            title={entry.name}
            aria-expanded={entry.isDirectory ? open.has(entry.path) : undefined}
            onClick={() => (entry.isDirectory ? toggle(entry) : onOpen(entry))}
          >
            <Icon name={!entry.isDirectory ? 'file' : open.has(entry.path) ? 'folderOpen' : 'folder'} />{' '}
            {entry.name}
          </Button>
          {open.has(entry.path) && <Folder chatId={chatId} path={entry.path} onOpen={onOpen} />}
        </li>
      ))}
    </ul>
  );
}

/** The files of the chat's folder, with a preview. Reads them again when `version` changes. */
export function Files({ chatId, version }: { chatId: string; version: number }) {
  const [preview, setPreview] = useState<{ name: string; text: string }>();
  const open = (file: FileEntry) => {
    api.preview(chatId, file.path).then(
      ({ text }) => setPreview({ name: file.name, text }),
      (e: unknown) => setPreview({ name: file.name, text: errorText(e) }),
    );
  };
  return (
    <aside className="files" aria-label="Files">
      <header>Files</header>
      <div className="tree">
        <Folder key={version} chatId={chatId} path="." onOpen={open} />
      </div>
      {preview && (
        <div className="preview">
          <div>
            <b>{preview.name}</b>
            <Button onClick={() => setPreview(undefined)}>Close</Button>
          </div>
          <Pre label="Content of the file">{preview.text}</Pre>
        </div>
      )}
    </aside>
  );
}
