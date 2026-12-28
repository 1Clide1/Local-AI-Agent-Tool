import { createContext } from 'react';

/** What this computer can do. Whatever it cannot do is not mentioned anywhere, so that the app looks complete on every device. */
export interface Abilities {
  agents: boolean;
  media: boolean;
  /** Off while a model takes nearly all RAM, so that it gets everything that animations would use. */
  motion: boolean;
}

export const Abilities = createContext<Abilities>({ agents: true, media: true, motion: true });
