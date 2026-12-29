import type { ChatSummary } from './types.js';

export interface ChatGroup<T> {
  name: string;
  chats: T[];
}

const startOfDay = (d: Date, daysBefore = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - daysBefore).getTime();

/** Pinned chats first, and the others under the day or month when they last changed. Groups without chats are left out. */
export function groupChats<T extends Pick<ChatSummary, 'updatedAt' | 'isPinned'>>(chats: T[], now = new Date(), locale = 'en-US'): ChatGroup<T>[] {
  const nameOf = ({ isPinned, updatedAt }: T): string => {
    if (isPinned) return 'Pinned';
    if (updatedAt >= startOfDay(now)) return 'Today';
    if (updatedAt >= startOfDay(now, 1)) return 'Yesterday';
    if (updatedAt >= startOfDay(now, 7)) return 'Last 7 days';
    if (updatedAt >= startOfDay(now, 30)) return 'Last 30 days';
    return new Date(updatedAt).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  };
  const groups = new Map<string, T[]>();
  for (const chat of [...chats].sort((a, b) => Number(!!b.isPinned) - Number(!!a.isPinned) || b.updatedAt - a.updatedAt)) {
    const name = nameOf(chat);
    groups.set(name, [...(groups.get(name) ?? []), chat]);
  }
  return [...groups].map(([name, list]) => ({ name, chats: list }));
}

const NEW_GROUPS = ['Pinned', 'Today', 'Yesterday', 'Last 7 days'];
/** Older groups are closed until the user opens them, so that the list stays short. */
export const startsOpen = (name: string): boolean => NEW_GROUPS.includes(name);

/** A short time for a list: only the time for today, and the day as well for everything before. */
export function shortTime(time: number, now = new Date(), locale = 'en-US'): string {
  const date = new Date(time);
  const clock = { hour: 'numeric', minute: '2-digit' } as const;
  if (time >= startOfDay(now)) return date.toLocaleTimeString(locale, clock);
  return date.toLocaleString(locale, { month: 'short', day: 'numeric', ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }), ...clock });
}

/** The day and the time in full. */
export const fullTime = (time: number, locale = 'en-US'): string => new Date(time).toLocaleString(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
