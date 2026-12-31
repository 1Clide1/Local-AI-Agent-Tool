import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { accuracyOf, type Accuracy } from '../shared/reliability.js';
import { performanceOf } from '../shared/modelAdvice.js';
import { loadOf } from '../shared/load.js';
import type { ModelInfo, Settings, Speed } from '../shared/types.js';
import { scrollToMiddle } from './menuScroll.js';
import { Icon } from './ui/Icon.js';
import { Button } from './ui/index.js';

/** One line of the menu: a model for text, or one for pictures or videos. */
export interface MenuEntry {
  id: string;
  name: string;
  accuracy?: { tone: Accuracy; text: string };
  /** Whether it can use tools and skills. */
  tools?: string;
  speed?: { tone: Speed; text: string };
  /** How much of the computer it takes. */
  load?: { usage: 'light' | 'medium' | 'heavy'; text: string } | undefined;
  /** How many sub-agents it can lead, in the menu of the agents. */
  team?: { isPossible: boolean; text: string };
  facts?: string[];
  text: string;
  /** A short mark next to the name, such as Possible NSFW. */
  mark?: string;
}

/** A part of the menu with a title of its own. Without models it only says something. */
export interface ModelGroup {
  title?: string;
  note?: string;
  entries: MenuEntry[];
}

/** What the menu says about a model for text. */
export function entryOf(model: ModelInfo, computer: Settings['computer']): MenuEntry {
  const { facts: [speed = '', ...facts], goodFor, drawback } = performanceOf(model);
  return {
    id: model.id, name: model.id, load: loadOf(model, computer), accuracy: accuracyOf(model.reliability), speed: { tone: model.speed, text: speed.replace('tokens per second', 'tok/s') }, facts,
    tools: model.canUseTools ? 'Uses tools and skills' : 'Only talks: no files, web or skills', text: `${goodFor} ${drawback}`,
  };
}

interface Props {
  /** Shows the titles of the groups at the top as well, to jump there. */
  hasTabs?: boolean;
  /** The best choice comes first. */
  groups: ModelGroup[];
  /** The model that is chosen now. */
  current?: string;
  /** What is written next to the chosen one. */
  tag: string;
  /** Shown while no model runs. */
  label: string;
  isDisabled: boolean;
  onPick: (id: string) => void;
  /** Opens the search on Hugging Face and the list of all models. */
  onFindMore: () => void;
}

/** The menu at the top for changing the model. Says below every model how it performs on this computer. */
export function ModelMenu({ hasTabs = false, groups, current, tag, label, isDisabled, onPick, onFindMore }: Props) {
  const models = groups.flatMap((group) => group.entries);
  const [isOpen, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  /** Jumps to a kind of model that may be far below. */
  const goTo = (title: string, first: MenuEntry | undefined) => {
    if (first) setActive(models.indexOf(first));
    const group = [...(list.current?.children ?? [])].find((el) => (el as HTMLElement).dataset.title === title);
    if (group && list.current) list.current.scrollTo({ top: (group as HTMLElement).offsetTop - list.current.offsetTop, behavior: 'smooth' });
  };
  const chosen = models.find((m) => m.id === current);
  useEffect(() => {
    if (!isOpen) return;
    const close = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    addEventListener('pointerdown', close);
    return () => removeEventListener('pointerdown', close);
  }, [isOpen]);
  /** Opens at the chosen model, before the first picture, so that nobody has to look for it. Only the list scrolls, never the page. */
  useLayoutEffect(() => {
    const line = list.current?.querySelector('[aria-selected="true"]');
    if (!isOpen || !list.current || !line) return;
    const { top, height } = list.current.getBoundingClientRect();
    list.current.scrollTop = scrollToMiddle({ top, height, scrolled: list.current.scrollTop }, line.getBoundingClientRect());
  }, [isOpen]);
  const open = () => {
    setActive(Math.max(0, models.findIndex((m) => m.id === current)));
    setOpen(true);
  };
  const pick = (model: MenuEntry | undefined) => {
    setOpen(false);
    if (model && model.id !== current) onPick(model.id);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (move !== undefined) {
      e.preventDefault();
      if (isOpen) setActive((active + move + models.length) % models.length);
      else open();
    } else if (e.key === 'Escape' && isOpen) {
      e.stopPropagation();
      setOpen(false);
    } else if ((e.key === 'Enter' || e.key === ' ') && isOpen) {
      e.preventDefault();
      pick(models[active]);
    } else if (e.key === 'Tab') setOpen(false);
  };
  return (
    <div className="model-menu" ref={box}>
      <Button
        onKeyDown={onKeyDown}
        type="button" variant="outline" role="combobox" aria-label="Model" aria-haspopup="listbox" aria-expanded={isOpen} aria-controls={id}
        aria-activedescendant={isOpen ? `${id}-${active}` : undefined} disabled={isDisabled} onClick={() => (isOpen ? setOpen(false) : open())}
      >
        <span>{chosen?.name ?? label}</span>
        {chosen?.mark && <span className="tag">{chosen.mark}</span>}
        <Icon name="down" />
      </Button>
      {isOpen && (
        <div className="options">
          {hasTabs && (
            <div className="menu-tabs">
              {groups.filter(({ entries }) => entries.length > 0).map(({ title = '', entries }) => (
                <Button type="button" key={title} className={`small ${entries.some((entry) => entry === models[active]) ? 'on' : ''}`} onClick={() => goTo(title, entries[0])}>{title}</Button>
              ))}
            </div>
          )}
          <div id={id} className="menu-list" role="listbox" aria-label="Models on this computer" ref={list}>
          {groups.filter(({ entries, note }) => entries.length > 0 || note).map((group) => (
            <div key={group.title ?? 'all'} data-title={group.title} role="group" aria-label={group.title ?? 'Models'}>
              {group.title && <p className={group.entries.length > 0 ? 'small' : 'small info'}><b>{group.title}</b> <span className="muted">{group.note}</span></p>}
              {group.entries.map((entry) => {
                const i = models.indexOf(entry);
                const { id: own, name, accuracy, tools, speed, team, load, facts = [], text, mark } = entry;
                return (
                  <Button type="button" tabIndex={-1} key={own} id={`${id}-${i}`} role="option" aria-selected={own === current} className={i === active ? 'active' : undefined} onPointerMove={() => setActive(i)} onClick={() => pick(entry)}>
                    <b>{name}</b>{mark && <span className="tag">{mark}</span>}{own === current && <span className="tag">{tag}</span>}
                    {accuracy && speed && (
                      <span className="ratings small">
                        <span className={`rating ${accuracy.tone}`}>{accuracy.text}</span>
                        <span className={`rating ${speed.tone}`} title="Tokens per second">{speed.text}</span>
                        {team && <span className={`rating ${team.isPossible ? 'good' : 'unknown'}`}>{team.text}</span>}
                        {load && <span className={`rating ${{ light: 'good', medium: 'fair', heavy: 'poor' }[load.usage]}`}>{load.text}</span>}
                      </span>
                    )}
                    {tools && <span className="small muted">{[tools, ...facts].join(' · ')}</span>}
                    <span className="small muted">{text}</span>
                  </Button>
                );
              })}
            </div>
          ))}
          </div>
          <Button type="button" className="small more-models" onClick={() => { setOpen(false); onFindMore(); }}><Icon name="add" /> Find, move or delete models</Button>
        </div>
      )}
    </div>
  );
}
