import { useSyncExternalStore } from 'react';

/** Chrome and Edge send this when the app can be installed. It is not in TypeScript's own types. */
interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallState = 'installed' | 'ready' | 'unavailable';

const DISMISSED = 'install-dismissed';
let waiting: InstallPrompt | undefined;
let state: InstallState = matchMedia('(display-mode: standalone)').matches ? 'installed' : 'unavailable';
const listeners = new Set<() => void>();

function change(next: InstallState): void {
  state = next;
  for (const listener of listeners) listener();
}

/** Has to run at the start, because the browser sends its offer only once. */
export function watchInstall(): void {
  addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    waiting = event as InstallPrompt;
    change('ready');
  });
  addEventListener('appinstalled', () => change('installed'));
  // Missing in private windows of some browsers. The app works without it.
  navigator.serviceWorker?.register('service-worker.js').catch(console.error);
}

/** Whether the browser can install the app right now. Updates the page when that changes. */
export function useInstallState(): InstallState {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, () => state);
}

/** Opens the browser's install window. Browsers only allow this right after a click. */
export async function install(): Promise<void> {
  const offer = waiting;
  if (!offer) return;
  waiting = undefined; // each offer works once
  const { outcome } = await offer.prompt();
  if (outcome === 'dismissed') {
    dismissInstall();
    change('unavailable');
  }
}

export const wasInstallDismissed = () => localStorage.getItem(DISMISSED) !== null;
export const dismissInstall = () => localStorage.setItem(DISMISSED, 'yes');
