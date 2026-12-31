import type { Status } from '../shared/types.js';
import { englishLocale } from '../shared/understanding.js';

/** The models used most recently, as long as they are on this computer. */
export function RecentModels({ status }: { status: Status }) {
  const installed = new Set(status.models.map((m) => m.id));
  const recent = status.settings.recentModels.filter(({ id }) => installed.has(id));
  if (recent.length === 0) return null;
  return (
    <div className="field stack">
      <span>Last used models</span>
      <ul className="small">
        {recent.map(({ id, usedAt }) => (
          <li key={id}>
            {id}{' '}
            <span className="muted">{new Date(usedAt).toLocaleString(englishLocale(navigator.language), { dateStyle: 'medium', timeStyle: 'short' })}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
