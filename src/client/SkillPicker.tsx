import { useCallback, useId, useRef, useState } from 'react';
import { SKILL_KINDS, type SkillKind } from '../shared/skillKind.js';
import type { Settings, Skill, SkillSource } from '../shared/types.js';
import { Icon } from './ui/Icon.js';
import { Button, Check, Input } from './ui/index.js';
import { api } from './api.js';

interface Props {
  skills: Settings['skills'];
  /** What the model or the agents can use. Other skills are not shown. */
  kinds: SkillKind[];
  onChange: (skills: Settings['skills']) => void;
  onError: (e: Error) => void;
}

/** The skills from GitHub for the model that runs, right in the message box: turn them on and off, and add more. */
export function SkillPicker({ skills, kinds, onChange, onError }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [sources, setSources] = useState<SkillSource[]>([]);
  const [link, setLink] = useState('');
  const [found, setFound] = useState<Skill[]>();
  const [busy, setBusy] = useState('');
  const purpose = kinds.map((kind) => SKILL_KINDS[kind].toLowerCase()).join(', ');
  const reload = useCallback(() => api.skills().then(setSources, onError), [onError]);
  const open = () => {
    const box = panel.current;
    const at = button.current?.getBoundingClientRect();
    if (!box || !at) return;
    box.showPopover();
    // Above the message box, and inside the window.
    box.style.left = `${Math.max(8, Math.min(at.left, innerWidth - box.offsetWidth - 8))}px`;
    box.style.bottom = `${innerHeight - at.top + 8}px`;
    void reload();
  };
  const work = async (label: string, task: () => Promise<void>) => {
    setBusy(label);
    await task().catch((error: unknown) => onError(error as Error));
    setBusy('');
  };
  const lookUp = () => {
    if (link.trim() && !busy) void work('Looking for skills…', async () => setFound(await api.findSkills(link)));
  };
  const add = () => work('Adding…', async () => {
    await api.addSkills(link);
    setFound(undefined);
    setLink('');
    if (!skills.isOn) onChange({ ...skills, isOn: true });
    await reload();
  });
  const kindOf = (skill: Skill) => skills.kinds?.[skill.id] ?? skill.kind;
  // What the app brings itself works without a button.
  const fitting = sources.filter(({ url }) => url).flatMap((source) => source.skills).filter((skill) => kinds.includes(kindOf(skill)));
  const isOn = (skill: Skill) => skills.isOn && !skills.off.includes(skill.id);
  const toggle = (skill: Skill, next: boolean) => {
    // The first one that is turned on also turns on the feature, but not all the others with it.
    const others = skills.isOn ? skills.off : sources.flatMap((source) => source.skills.map((s) => s.id));
    onChange({ ...skills, isOn: skills.isOn || next, off: next ? others.filter((x) => x !== skill.id) : [...new Set([...others, skill.id])] });
  };
  return (
    <>
      <Button ref={button} type="button" className="small" title={`Skills for ${purpose}`} aria-haspopup="dialog" aria-controls={id} onClick={open}><Icon name="skills" /> Skills</Button>
      <div ref={panel} id={id} popover="auto" className="menu skill-picker" role="dialog" aria-label="Skills">
        <b>Skills from GitHub for {purpose}</b>
        <p className="small muted">{!kinds.includes('text') ? 'The one that fits your words best shapes the description that the model gets.' : 'The model picks one when it fits.'}</p>
        <ul>
          {fitting.map((skill) => (
            <li key={skill.id}>
              <label className="skill">
                <Check type="checkbox" checked={isOn(skill)} onChange={(e) => toggle(skill, e.target.checked)} />
                <span>{skill.name} <span className="small muted">{skill.description.slice(0, 140)}</span></span>
              </label>
            </li>
          ))}
        </ul>
        {fitting.length === 0 && <p className="small">There are none yet. Paste a link to add some. What the app knows itself is always used.</p>}
        {/* No form, because the button also stands in the form for a goal. */}
        <div className="add-skills">
          <Input type="text" aria-label="GitHub link with skills" placeholder="https://github.com/owner/skills" value={link} onChange={(e) => { setLink(e.target.value); setFound(undefined); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); lookUp(); } }} />
          <Button type="button" variant="outline" className="small" disabled={!link.trim() || !!busy} onClick={lookUp}>Find</Button>
        </div>
        {busy && <p className="small muted" role="status">{busy}</p>}
        {found && !busy && (
          <div className="found-skills">
            <ul className="small">{found.map((s) => <li key={s.id}><b>{s.name}</b> <span className="muted">({SKILL_KINDS[kindOf(s)]})</span></li>)}</ul>
            <p className="small muted">{found.length === 0 ? 'The models cannot use any skill there.' : 'The model follows what a skill says, so only add skills from people you trust.'}</p>
            {found.length > 0 && <Button type="button" variant="primary" className="small" onClick={() => void add()}>Add {found.length === 1 ? 'it' : `all ${found.length}`}</Button>}
          </div>
        )}
      </div>
    </>
  );
}
