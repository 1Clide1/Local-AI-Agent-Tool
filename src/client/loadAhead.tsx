import { lazy, useState, type ComponentType } from 'react';
import { whenQuiet } from './later.js';

/**
 * A part of the app that is not needed at once. It is loaded when the page is quiet, and from then on it opens without any waiting. With
 * `lazy` alone, React would show nothing for a third of a second, even if everything is there.
 */
export function loadAhead<P extends object>(load: () => Promise<ComponentType<P>>): ComponentType<P> {
  let ready: ComponentType<P> | undefined;
  const get = () => load().then((part) => ({ default: (ready = part) }));
  const Waiting = lazy(get) as unknown as ComponentType<P>;
  void whenQuiet().then(get).catch(() => undefined); // asked for again when it is needed
  return function LoadedAhead(props: P) {
    // It stays the same for as long as it is shown, so nothing starts anew.
    const [Part] = useState(() => ready ?? Waiting);
    return <Part {...props} />;
  };
}
