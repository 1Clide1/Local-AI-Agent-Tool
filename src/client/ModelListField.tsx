import { useEffect, useState } from 'react';
import { isInUse, type ListedModel, type ModelList, type Status } from '../shared/types.js';
import { api } from './api.js';

const gb = (size: number) => `${size.toFixed(1)} GB`;

interface RowProps {
  model: ListedModel;
  targets: ModelList['targets'];
  /** Why the model has to stay as it is right now. */
  blocked?: string;
  onError: (e: Error) => void;
  onDeleted: () => void;
}

/** One model with its Move and Delete buttons. */
function Row({ model, targets, blocked, onError, onDeleted }: RowProps) {
  const [isMoving, setMoving] = useState(false);
  const { id, name, use, sizeGb, drive, isShared } = model;
  const shared = isShared ? '\n\nIt is in the Hugging Face folder, so other programs may use it too.' : '';
  const remove = () => {
    if (!confirm(`Delete ${name} (${gb(sizeGb)}) from this computer? This cannot be undone.${shared}`)) return;
    api.deleteModel(id).then(onDeleted, onError);
  };
  const move = (root: string) => {
    if (!confirm(`Move ${name} (${gb(sizeGb)}) from ${drive} to ${root}? The original is deleted once the copy has been checked.${shared}`)) return;
    setMoving(false);
    api.moveModel(id, root).catch(onError);
  };
  const others = targets.filter((t) => t.root !== drive);
  return (
    <>
      <tr>
        <td>{name}</td>
        <td className="muted">{use}</td>
        <td>{gb(sizeGb)}</td>
        <td>{drive}</td>
        <td className="actions">
          <button className="outline small" aria-label={`Move ${name}`} aria-expanded={isMoving} title={blocked} disabled={!!blocked} onClick={() => setMoving(!isMoving)}>Move</button>
          <button className="outline small" aria-label={`Delete ${name}`} title={blocked} disabled={!!blocked} onClick={remove}>Delete</button>
        </td>
      </tr>
      {isMoving && !blocked && (
        <tr>
          <td colSpan={5}>
            <div className="move-to">
              <span>Move to</span>
              {others.map(({ root, freeGb }) => (
                <button key={root} className="outline small" disabled={freeGb < sizeGb + 1} onClick={() => move(root)}>
                  {root} <span className="muted">{gb(freeGb)} free</span>
                </button>
              ))}
              {others.length === 0 && <span className="muted">There is no other drive.</span>}
            </div>
            <p className="small muted">Models load fastest from an SSD. From a hard disk, large models start and write much more slowly.</p>
          </td>
        </tr>
      )}
    </>
  );
}

/** Every installed model with its size and drive. Models can be moved to another drive or deleted here. */
export function ModelListField({ status, onError }: { status: Status; onError: (e: Error) => void }) {
  const [list, setList] = useState<ModelList>();
  const [deleted, setDeleted] = useState(0);
  // The status notices new chat models and finished moves, and then the full list is read again.
  const changes = `${status.models.map((m) => m.id).join('|')} ${status.download?.id} ${status.download?.state} ${deleted}`;
  useEffect(() => {
    api.allModels().then(setList, onError);
  }, [changes, onError]);

  return (
    <div className="field stack">
      <span>Model list</span>
      {list && (
        <>
          <table className="small model-table">
            <thead>
              <tr><th>Model</th><th>Used for</th><th>Size</th><th>Drive</th><th aria-label="Actions" /></tr>
            </thead>
            <tbody>
              {list.models.map((m) => (
                <Row
                  key={m.id}
                  model={m}
                  targets={list.targets}
                  blocked={isInUse(m, status) ? 'Stop the model first' : status.download?.state === 'running' ? 'Wait until the other model is done' : undefined}
                  onError={onError}
                  onDeleted={() => setDeleted((n) => n + 1)}
                />
              ))}
            </tbody>
          </table>
          {list.drives.map(({ root, freeGb }) => (
            <p className="small muted" key={root}>
              Models use {gb(list.models.filter((m) => m.drive === root).reduce((sum, m) => sum + m.sizeGb, 0))} on {root} and {gb(freeGb)} is free.
            </p>
          ))}
        </>
      )}
    </div>
  );
}
