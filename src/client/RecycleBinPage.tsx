import { useCallback, useEffect, useState } from 'react';
import { RECYCLE_HOURS, type RecycleBin, type RecycledChat } from '../shared/types.js';
import { api } from './api.js';
import { formatBytes } from './formatBytes.js';

function timeLeft(until: number): string {
  const hours = Math.max(0, (until - Date.now()) / 3_600_000);
  return hours < 1 ? 'less than an hour' : `${Math.round(hours)} ${Math.round(hours) === 1 ? 'hour' : 'hours'}`;
}

/** Deleted chats with the time they have left. Each can be restored or deleted for good. */
export function RecycleBinPage({ onError, onRestored }: { onError: (e: Error) => void; onRestored: () => void }) {
  const [bin, setBin] = useState<RecycleBin>();
  const refresh = useCallback(() => api.recycleBin().then(setBin, onError), [onError]);
  useEffect(() => void refresh(), [refresh]);

  const restore = (id: string) => api.restoreChat(id).then(onRestored).then(refresh, onError);
  const removeNow = (chat: RecycledChat) => {
    if (confirm(`Delete "${chat.title}" for good? This cannot be undone.`)) api.removeRecycled(chat.id).then(refresh, onError);
  };
  return (
    <section className="page">
      <h1>Recycle bin</h1>
      <p className="muted">
        Deleted chats stay here for {RECYCLE_HOURS} hours. Until then the model can still look things up in them.
        {bin && ` They take ${formatBytes(bin.bytes)}. To empty the bin, right-click it in the sidebar.`}
      </p>
      {bin?.chats.length === 0 && <p className="muted">The recycle bin is empty.</p>}
      {bin?.chats.map((c) => (
        <div className="field" key={c.id}>
          <span>
            {c.title}
            <p className="small muted">Removed for good in {timeLeft(c.removedAt)}</p>
          </span>
          <div className="bar">
            <button className="outline" onClick={() => void restore(c.id)}>Restore</button>
            <button className="outline" onClick={() => removeNow(c)}>Delete now</button>
          </div>
        </div>
      ))}
    </section>
  );
}
