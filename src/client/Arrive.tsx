import { useLayoutEffect, type RefObject } from 'react';
import type { View } from './Sidebar.js';
import { openPage } from './sectionMotion.js';

const isPage = (view: View): boolean => view !== 'chat' && view !== 'agents';
let before: View | undefined;

/** Moves the content when a page opens or closes. Stands next to the page, so it waits until the page is loaded. Chat and Agents have a movement of their own. */
export function Arrive({ view, target }: { view: View; target: RefObject<HTMLElement | null> }) {
  useLayoutEffect(() => {
    const from = before;
    before = view;
    if (from === undefined || from === view || !target.current || !(isPage(view) || isPage(from))) return;
    openPage(target.current, !isPage(view));
  }, [view, target]);
  return null;
}
