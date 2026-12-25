import { createContext } from 'react';
import type { Settings } from '../shared/types.js';

/** The user's choice about links to other search engines, and a way to change it from within a message. */
export const BrowserLinks = createContext<{ choice: Settings['browserLinks']; choose: (choice: 'on' | 'off') => void }>({
  choice: 'off',
  choose: () => undefined,
});
