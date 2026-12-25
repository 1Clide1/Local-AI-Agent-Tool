import { flushSync } from 'react-dom';

/** Cross-fades a change of screen in browsers that support view transitions; others switch at once. */
export function withTransition(change: () => void): void {
  if (!('startViewTransition' in document) || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    change();
    return;
  }
  document.startViewTransition(() => flushSync(change));
}
