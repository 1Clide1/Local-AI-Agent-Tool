import { fullTime } from '../shared/chatGroups.js';
import { englishLocale } from '../shared/understanding.js';

/** At the end of a chat or goal: when something last changed in it. */
export function LastUpdated({ time }: { time: number }) {
  return <p className="last-updated small muted">Last updated: <time dateTime={new Date(time).toISOString()}>{fullTime(time, englishLocale(navigator.language))}</time></p>;
}
