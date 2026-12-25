import { useEffect, useState, type SyntheticEvent } from 'react';
import type { Settings, Skill, SkillSource } from '../shared/types.js';
import { api } from './api.js';

interface Props {
  skills: Settings['skills'];
  onChange: (skills: Settings['skills']) => void;
  onError: (e: Error) => void;
}

/** Turns skills on and off, and adds more from GitHub. */
export function SkillsField({ skills, onChange, onError }: Props) {
  const [sources, setSources] = useState<SkillSource[]>([]);
  const [link, setLink] = useState('');
  const [found, setFound] = useState<Skill[]>();
  const [busy, setBusy] = useState('');
  const reload = () => api.skills().then(setSources, onError);
  useEffect(() => {
    api.skills().then(setSources, onError);
  }, [onError]);

  const work = async (label: string, task: () => Promise<void>) => {
    setBusy(label);
    try {
      await task();
    } catch (error) {
      onError(error as Error);
    } finally {
      setBusy('');
    }
  };
  const lookUp = (e: SyntheticEvent) => {
    e.preventDefault();
    void work('Looking for skills…', async () => setFound(await api.findSkills(link)));
  };
  const add = () =>
    work('Adding…', async () => {
      await api.addSkills(link);
      setFound(undefined);
      setLink('');
      await reload();
    });
  const remove = ({ id, name }: SkillSource) => {
    if (confirm(`Remove all skills from ${name}?`)) void work('Removing…', () => api.removeSkills(id).then(reload));
  };
  const toggle = (ids: string[], isOn: boolean) =>
    onChange({ ...skills, off: isOn ? skills.off.filter((id) => !ids.includes(id)) : [...new Set([...skills.off, ...ids])] });

  return (
    <div className="field stack">
      <label className="heading">
        <span>Skills</span>
        <input type="checkbox" checked={skills.isOn} onChange={(e) => onChange({ ...skills, isOn: e.target.checked })} />
      </label>
      <p className="small muted">
        Skills are written instructions for certain kinds of work, such as finding bugs. The model picks one when it fits, and asks you
        first. Every skill that is on makes the first answer of a new chat a little slower.
      </p>
      {skills.isOn && (
        <>
          <form className="add-skills" onSubmit={lookUp}>
            <input
              type="text"
              aria-label="GitHub link with skills"
              placeholder="Paste a GitHub link, such as https://github.com/owner/skills"
              value={link}
              onChange={(e) => { setLink(e.target.value); setFound(undefined); }}
            />
            <button className="outline" disabled={!link.trim() || !!busy}>Find skills</button>
          </form>
          {busy && <p className="small muted" role="status">{busy}</p>}
          {found && !busy && (
            <div className="found-skills">
              <b>{found.length === 0 ? 'The model cannot use any skill there' : `Add ${found.length === 1 ? 'this skill' : `these ${found.length} skills`}?`}</b>
              <p className="small muted">The model follows what a skill says, so only add skills from people you trust. Every action still asks you.</p>
              <ul className="small">
                {found.map((s) => <li key={s.id}><b>{s.name}</b> <span className="muted">{s.description}</span></li>)}
              </ul>
              {found.length > 0 && <button className="primary" onClick={() => void add()}>Add</button>}
              <button className="outline" onClick={() => setFound(undefined)}>Cancel</button>
            </div>
          )}
          {sources.map((source) => {
            const ids = source.skills.map((s) => s.id);
            const count = ids.filter((id) => !skills.off.includes(id)).length;
            return (
              <details key={source.id} className="skills">
                <summary><b>{source.name}</b> <span className="muted">{count} of {ids.length} on</span></summary>
                <div className="skill-actions">
                  <button className="outline small" onClick={() => toggle(ids, true)}>All on</button>
                  <button className="outline small" onClick={() => toggle(ids, false)}>All off</button>
                  {source.url && <button className="outline small" onClick={() => remove(source)}>Remove</button>}
                  {source.url && <a className="small" href={source.url} target="_blank" rel="noopener noreferrer">GitHub</a>}
                </div>
                {source.skills.map((s) => (
                  <label key={s.id} className="skill">
                    <input type="checkbox" checked={!skills.off.includes(s.id)} onChange={(e) => toggle([s.id], e.target.checked)} />
                    <span>{s.name} <span className="small muted">{s.description}</span></span>
                  </label>
                ))}
              </details>
            );
          })}
        </>
      )}
    </div>
  );
}
