import { useSyncExternalStore } from 'react';
import { isInstalled } from './device.js';

/** Chrome and Edge send this when the app can be installed. It is not in TypeScript's own types. */
interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallState = 'installed' | 'ready' | 'unavailable';

let waiting: InstallPrompt | undefined;
let state: InstallState = isInstalled() ? 'installed' : 'unavailable';
const listeners = new Set<() => void>();

function change(next: InstallState): void {
  state = next;
  for (const listener of listeners) listener();
}

/** Has to run at the start, because the browser sends its offer only once. */
export function watchInstall(): void {
  addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    // Some browsers also offer it inside of the app's own window, where there is nothing left to install.
    if (state === 'installed') return;
    waiting = event as InstallPrompt;
    change('ready');
  });
  addEventListener('appinstalled', () => change('installed'));
  // Missing in private windows of some browsers. The app works without it.
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('service-worker.js').catch(console.error);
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
  if (outcome === 'dismissed') change('unavailable');
}
