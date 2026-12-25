const KEY = 'minutes-used';
const MINUTE = 60_000;

/** How long the app's window was open and visible so far. */
export const minutesUsed = (): number => Number(localStorage.getItem(KEY)) || 0;

/** Counts the minutes. Runs once, when the page starts. */
export function countMinutes(): void {
  setInterval(() => {
    if (!document.hidden) localStorage.setItem(KEY, String(minutesUsed() + 1));
  }, MINUTE);
}
