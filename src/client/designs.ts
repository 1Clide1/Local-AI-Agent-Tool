import type { Settings } from '../shared/types.js';
import { lookOf } from './device.js';

/** The looks to choose from on a computer, in the order of the menu. The terminal is a setting of its own, because phones have it too. */
export const DESIGNS = [
  { id: 'neo', name: 'Neobrutalism', words: 'Thick edges, hard shadows and flat colours.' },
  { id: 'y2k', name: 'Y2K', words: 'Chrome, shiny gel buttons and stars, like around the year 2000.' },
  { id: 'classic', name: 'Soft purple', words: 'Calm, with thin lines and rounded corners.' },
  { id: 'terminal', name: 'Terminal', words: 'Plain lines like in a classic terminal, with animations made of signs.' },
] as const;
export type DesignId = (typeof DESIGNS)[number]['id'];

export const designOf = ({ design, terminalStyle }: Pick<Settings, 'design' | 'terminalStyle'>): DesignId => (terminalStyle ? 'terminal' : design);
/** What to save for a choice. The look behind the terminal stays as it was. */
export const settingsFor = (id: DesignId): Partial<Settings> => (id === 'terminal' ? { terminalStyle: true } : { design: id, terminalStyle: false });

/** The next place in a circle, forwards or backwards. */
export const turn = (index: number, by: number, count: number): number => (((index + by) % count) + count) % count;
/** How far a card is from the middle, on the shorter way around. */
export function placeOf(index: number, middle: number, count: number): number {
  const steps = turn(index, -middle, count);
  return steps > count / 2 ? steps - count : steps;
}

export const LOOKS = ['neo', 'y2k', 'classic', 'glass', 'galaxy'] as const;
/** Phones and tablets have the look of their system, whatever is chosen for the computer. */
export const lookNow = (design: Settings['design'], device: string | undefined): (typeof LOOKS)[number] => (device === undefined ? design : lookOf(device));
