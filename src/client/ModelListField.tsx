import { useEffect, useState } from 'react';
import type { ListedModel, ModelList, Status } from '../shared/types.js';
import { api } from './api.js';

const gb = (size: number) => `${size.toFixed(1)} GB`;

/** Every installed model with its size and drive. Chat models can be deleted here. */
export function ModelListField({ status, onError }: { status: Status; onError: (e: Error) => void }) {
  const [list, setList] = useState<ModelList>();
  // The status notices added and deleted chat models, and then the full list is read again.
  const ids = status.models.map((m) => m.id).join('|');
  useEffect(() => {
    api.allModels().then(setList, onError);
  }, [ids, onError]);

  const isLoaded = (id: string) => status.engine === 'chat' && status.model.id === id && status.model.state !== 'stopped';
  const remove = ({ name, sizeGb }: ListedModel, isShared: boolean) => {
    const shared = isShared ? '\n\nIt is in the Hugging Face folder, so other programs may use it too.' : '';
    if (!confirm(`Delete ${name} (${gb(sizeGb)}) from this computer? This cannot be undone.${shared}`)) return;
    api.deleteModel(name).catch(onError);
  };
  return (
    <div className="field stack">
      <span>Model list</span>
      {list && (
        <>
          <table className="small model-table">
            <thead>
              <tr><th>Model</th><th>Used for</th><th>Size</th><th>Drive</th><th aria-label="Delete" /></tr>
            </thead>
            <tbody>
              {list.models.map((m) => {
                const chatModel = m.use === 'Chat' ? status.models.find((c) => c.id === m.name) : undefined;
                return (
                  <tr key={m.use + m.name}>
                    <td>{m.name}</td>
                    <td className="muted">{m.use}</td>
                    <td>{gb(m.sizeGb)}</td>
                    <td>{m.drive}</td>
                    <td>
                      {chatModel && (
                        <button
                          className="outline small"
                          aria-label={`Delete ${m.name}`}
                          title={isLoaded(m.name) ? 'Stop the model before deleting it' : undefined}
                          disabled={isLoaded(m.name)}
                          onClick={() => remove(m, chatModel.isShared)}
                        >
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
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
