import { useEffect, useRef } from 'react';
import { notify } from './notifications.js';

const TITLE = 'Local AI Agent';

/** Shows in the browser tab what the agent is doing, for when the user is in another tab. */
export function useAttention(needsAnswer: boolean, working: boolean): void {
  useEffect(() => {
    document.title = needsAnswer ? `Needs your answer · ${TITLE}` : working ? `Working · ${TITLE}` : TITLE;
  }, [needsAnswer, working]);
  const wasWorking = useRef(false);
  useEffect(() => {
    const isAway = document.hidden || !document.hasFocus();
    if (isAway && needsAnswer) void notify('Your approval is needed', 'Open the app to allow or refuse an action. The work waits for you.').catch(() => undefined);
    else if (isAway && wasWorking.current && !working) void notify('Finished', 'The model has finished its work.').catch(() => undefined);
    wasWorking.current = working;
  }, [needsAnswer, working]);
}
