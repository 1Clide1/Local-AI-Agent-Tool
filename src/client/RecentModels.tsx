import type { Status } from '../shared/types.js';
import { englishLocale } from '../shared/understanding.js';

/** The models used most recently, also those that have been deleted since. */
export function RecentModels({ status }: { status: Status }) {
  const recent = status.settings.recentModels;
  if (recent.length === 0) return null;
  const installed = new Set(status.models.map((m) => m.id));
  return (
    <div className="field stack">
      <span>Last used models</span>
      <ul className="small">
        {recent.map(({ id, usedAt }) => (
          <li key={id}>
            {id} {!installed.has(id) && <span className="muted">(deleted) </span>}
            <span className="muted">{new Date(usedAt).toLocaleString(englishLocale(navigator.language), { dateStyle: 'medium', timeStyle: 'short' })}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
