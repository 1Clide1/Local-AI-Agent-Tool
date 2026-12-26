import { useEffect, useRef } from 'react';
import { callForAnswer, isAway, notify } from './notifications.js';

const TITLE = 'Local AI Agent';

/** Shows in the browser tab what the agent is doing, for when the user is in another tab. */
export function useAttention(needsAnswer: boolean, working: boolean): void {
  useEffect(() => {
    document.title = needsAnswer ? `Needs your answer · ${TITLE}` : working ? `Working · ${TITLE}` : TITLE;
  }, [needsAnswer, working]);
  const wasWorking = useRef(false);
  useEffect(() => {
    if (needsAnswer) void callForAnswer().catch(() => undefined);
    else if (isAway() && wasWorking.current && !working) void notify('Finished', 'The model has finished its work.').catch(() => undefined);
    wasWorking.current = working;
  }, [needsAnswer, working]);
}
