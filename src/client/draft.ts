import { useSyncExternalStore } from 'react';

/** The unsent message. It lives outside of the page, so that a letter only draws the message box again, and not everything. */
let text = '';
const listeners = new Set<() => void>();
const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const readDraft = (): string => text;
export function setDraft(next: string): void {
  text = next;
  for (const listener of listeners) listener();
}
export const useDraft = (): string => useSyncExternalStore(listen, readDraft);
/** Only changes with the first letter, and when the box is empty again. */
export const useHasDraft = (): boolean => useSyncExternalStore(listen, () => text !== '');
