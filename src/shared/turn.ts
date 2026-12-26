/** Where the model is with a request. Chat and Agents use the same phases, so the app always knows whose turn it is. */
export type Phase = 'loading' | 'answering' | 'checking' | 'asks' | 'finished' | 'stopped';
export type Section = 'chat' | 'agents';

export interface Turn {
  section: Section;
  /** The chat or goal that it belongs to. */
  id: string;
  phase: Phase;
  /** How long the model worked, without loading and without waiting for the user. */
  workedMs: number;
}

const lasted = (ms: number): string => (ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))} s` : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`);

/** Each section says it in its own words. */
const WORDS: Record<Section, Record<Phase, (time: string) => string>> = {
  chat: {
    loading: () => 'Loading the model', answering: () => 'Answering', checking: () => 'Checking its own answer', asks: () => 'Waits for your answer',
    finished: (time) => `Answered in ${time}. Your turn.`, stopped: () => 'Stopped. Your turn.',
  },
  agents: {
    loading: () => 'Loading the model', answering: () => 'The agents are working', checking: () => 'Checking whether everything is done', asks: () => 'The agents wait for your answer',
    finished: (time) => `The agents finished in ${time} and wait for you.`, stopped: () => 'The agents stopped and wait for you.',
  },
};
/** The status arrives a moment later than the message was sent. Until then the last answer must not look like the current one. */
export const turnNow = (turn: Turn, isWorking: boolean): Turn => (isWorking && (turn.phase === 'finished' || turn.phase === 'stopped') ? { ...turn, phase: 'answering' } : turn);
export const turnText = ({ section, phase, workedMs }: Turn): string => WORDS[section][phase](lasted(workedMs));
