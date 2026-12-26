import { useContext, useEffect, useState, type SyntheticEvent } from 'react';
import { Abilities } from './abilities.js';
import type { MemoryInfo } from '../shared/types.js';
import { Icon } from './ui/Icon.js';
import { Button, Check, Input } from './ui/index.js';
import { api } from './api.js';
import { formatBytes } from './formatBytes.js';
import { englishLocale } from '../shared/understanding.js';

interface Props {
  isOn: boolean;
  onChange: (isOn: boolean) => void;
  onError: (e: Error) => void;
}

/** What the models remember about the user, in chats and agents. Every note can be removed. */
export function MemoryField({ isOn, onChange, onError }: Props) {
  const can = useContext(Abilities);
  const [memory, setMemory] = useState<MemoryInfo>();
  useEffect(() => {
    api.memory().then(setMemory, onError);
  }, [onError]);
  const [rule, setRule] = useState('');
  const addRule = (e: SyntheticEvent) => {
    e.preventDefault();
    api.addRule(rule).then((next) => { setMemory(next); setRule(''); }, onError);
  };
  const rules = memory?.notes.filter(({ kind }) => kind === 'rule') ?? [];
  const facts = memory?.notes.filter(({ kind }) => kind !== 'rule') ?? [];
  const line = (note: MemoryInfo['notes'][number]) => (
    <li key={note.id}>
      <span>{note.text} <span className="muted">{note.folder !== undefined && `only in ${note.folder.split(/[\\/]/).at(-1) ?? note.folder}, `}{new Date(note.date).toLocaleDateString(englishLocale(navigator.language))}, {note.from}</span></span>
      <Button className="small" aria-label={`Forget "${note.text}"`} title="Forget this" onClick={() => void api.forget(note.id).then(setMemory, onError)}><Icon name="close" /></Button>
    </li>
  );
  const forgetAll = () => {
    if (confirm('Forget everything about you? This cannot be undone. Your chats stay.')) api.forgetEverything().then(setMemory, onError);
  };
  return (
    <div className="field stack">
      <label className="heading">
        <span>
          Memory
          <p className="small muted">
            {can.agents ? 'Chats and agents share' : 'All chats share'} short notes about you and your projects, so you do not have to repeat yourself. When you empty the recycle bin, your own
            words from those chats are kept in short form. Everything stays on this computer and takes at most 5 MB.
          </p>
        </span>
        <Check type="checkbox" checked={isOn} onChange={(e) => onChange(e.target.checked)} />
      </label>
      {memory && (
        <>
          <form className="rules" onSubmit={addRule}>
            <label htmlFor="new-rule"><b>Your rules</b> <span className="small muted">They always apply{can.agents && ', in Chat and for all agents'}. You can also just tell the model, such as: from now on, always answer in short sentences. Or: in this project, use tabs.</span></label>
            <div className="pair"><Input id="new-rule" type="text" value={rule} maxLength={300} disabled={!isOn} placeholder="For example: Answer in short sentences." onChange={(e) => setRule(e.target.value)} /><Button variant="outline" disabled={!isOn || !rule.trim()}>Add</Button></div>
          </form>
          {rules.length > 0 && <ul className="notes small">{rules.map(line)}</ul>}
          <p className="small">
            {facts.length} {facts.length === 1 ? 'note' : 'notes'}, words from {memory.pastChats} deleted {memory.pastChats === 1 ? 'chat' : 'chats'}, {formatBytes(memory.bytes)}{' '}
            {(memory.notes.length > 0 || memory.pastChats > 0) && <Button variant="outline" className="small" onClick={forgetAll}>Forget everything</Button>}
          </p>
          {facts.length > 0 && <ul className="notes small">{facts.map(line)}</ul>}
        </>
      )}
    </div>
  );
}
