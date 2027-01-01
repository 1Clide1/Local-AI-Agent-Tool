import { useCallback, useEffect, useState } from 'react';
import { RECYCLE_HOURS, type RecycleBin, type RecycledChat } from '../shared/types.js';
import { Button } from './ui/index.js';
import { Icon } from './ui/Icon.js';
import { api } from './api.js';
import { formatBytes } from './formatBytes.js';

/** Below this, emptying it is not worth the user's time. */
const WARN_BYTES = 1_000_000;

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
  const empty = () => {
    if (confirm('Delete everything in the recycle bin for good? This cannot be undone. Your own words from the chats are kept in short form, unless Memory is off.')) api.emptyRecycleBin().then(refresh, onError);
  };
  return (
    <section className="page bin">
      <h1>Recycle bin</h1>
      <p className="muted">
        Deleted chats stay here for {RECYCLE_HOURS} hours. Until then the model can still look things up in them.
        It holds chats and agent work together.
      </p>
      {bin && bin.bytes >= WARN_BYTES && (
        <p className="notice">It takes {formatBytes(bin.bytes)} on your drive. <Button variant="outline" className="small" onClick={empty}>Empty it</Button></p>
      )}
      {bin?.chats.length === 0 && <p className="empty"><Icon name="trash" /> The recycle bin is empty.</p>}
      {bin?.chats.map((c) => (
        <div className="field" key={c.id}>
          <span>
            <span className="tag">{c.isMission ? 'Agents' : 'Chat'}</span> {c.title}
            <p className="small muted">Removed for good in {timeLeft(c.removedAt)}</p>
          </span>
          <div className="bar">
            <Button variant="outline" onClick={() => void restore(c.id)}>Restore</Button>
            <Button variant="outline" onClick={() => removeNow(c)}>Delete now</Button>
          </div>
        </div>
      ))}
    </section>
  );
}
