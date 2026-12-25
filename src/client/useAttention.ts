import { useEffect } from 'react';

const TITLE = 'Local AI Agent';

/** Shows in the browser tab what the agent is doing, for when the user is in another tab. */
export function useAttention(needsAnswer: boolean, working: boolean): void {
  useEffect(() => {
    document.title = needsAnswer ? `Needs your answer · ${TITLE}` : working ? `Working · ${TITLE}` : TITLE;
  }, [needsAnswer, working]);
}
