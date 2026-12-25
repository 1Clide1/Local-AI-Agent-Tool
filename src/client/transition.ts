import { flushSync } from 'react-dom';

/** Cross-fades a change of screen in browsers that support view transitions; others switch at once. */
export function withTransition(change: () => void): void {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return change();
  document.startViewTransition(() => flushSync(change));
}
