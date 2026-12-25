import { useEffect, useState } from 'react';
import type { MemoryInfo } from '../shared/types.js';
import { api } from './api.js';
import { formatBytes } from './formatBytes.js';

interface Props {
  isOn: boolean;
  onChange: (isOn: boolean) => void;
  onError: (e: Error) => void;
}

/** What the models remember about the user, in chats and agents. Every note can be removed. */
export function MemoryField({ isOn, onChange, onError }: Props) {
  const [memory, setMemory] = useState<MemoryInfo>();
  useEffect(() => {
    api.memory().then(setMemory, onError);
  }, [onError]);
  const forgetAll = () => {
    if (confirm('Forget everything about you? This cannot be undone. Your chats stay.')) api.forgetEverything().then(setMemory, onError);
  };
  return (
    <div className="field stack">
      <label className="heading">
        <span>
          Memory
          <p className="small muted">
            Chats and agents share short notes about you and your projects, so you do not have to repeat yourself. When you empty the recycle bin, your own
            words from those chats are kept in short form. Everything stays on this computer and takes at most 5 MB.
          </p>
        </span>
        <input type="checkbox" checked={isOn} onChange={(e) => onChange(e.target.checked)} />
      </label>
      {memory && (
        <>
          <p className="small">
            {memory.notes.length} {memory.notes.length === 1 ? 'note' : 'notes'}, words from {memory.pastChats} deleted {memory.pastChats === 1 ? 'chat' : 'chats'}, {formatBytes(memory.bytes)}{' '}
            {(memory.notes.length > 0 || memory.pastChats > 0) && <button className="small outline" onClick={forgetAll}>Forget everything</button>}
          </p>
          <ul className="notes small">
            {memory.notes.map((note) => (
              <li key={note.id}>
                <span>{note.text} <span className="muted">{new Date(note.date).toLocaleDateString()}, {note.from}</span></span>
                <button className="small" aria-label={`Forget "${note.text}"`} title="Forget this" onClick={() => void api.forget(note.id).then(setMemory, onError)}>✕</button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
