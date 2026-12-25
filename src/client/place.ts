import type { View } from './Sidebar.js';

/** Kept per window. The app reloads itself after a break in the connection, and should then show the same page again. */
const KEY = 'place';

export interface Place {
  view: View;
  missionId?: string;
  chatId?: string;
}

export const savePlace = (place: Place): void => sessionStorage.setItem(KEY, JSON.stringify(place));

/** Where the user was before the reload. Only counts once. */
export function takePlace(): Place | undefined {
  const text = sessionStorage.getItem(KEY);
  sessionStorage.removeItem(KEY);
  try {
    return text === null ? undefined : (JSON.parse(text) as Place);
  } catch {
    return undefined;
  }
}
