import type { ModelInfo, Status } from '../shared/types.js';
import { api } from './api.js';

/** Shows where models are kept, opens that folder so that downloaded models can be dropped in, and deletes models. */
export function ModelsField({ status, onError }: { status: Status; onError: (e: Error) => void }) {
  const isLoaded = (id: string) => status.model.id === id && status.model.state !== 'stopped';
  const remove = ({ id, sizeGb, isShared }: ModelInfo) => {
    const shared = isShared ? '\n\nIt is in the Hugging Face folder, so other programs may use it too.' : '';
    if (!confirm(`Delete ${id} (${sizeGb.toFixed(1)} GB) from this computer? This cannot be undone.${shared}`)) return;
    api.deleteModel(id).catch(onError);
  };
  return (
    <div className="field stack">
      <div className="heading">
        <span>Models folder</span>
        <button className="outline" onClick={() => void api.openModelsFolder().catch(onError)}>Open folder</button>
      </div>
      <code className="path">{status.modelsFolder}</code>
      <p className="small muted">
        Drop .gguf files in this folder, or in a folder inside it. They appear in the model list within a few seconds, once copying
        is done. Models from the Hugging Face download folder are listed too.
      </p>
      <ul className="small models-list">
        {status.models.map((m) => (
          <li key={m.id}>
            <span>{m.id} <span className="muted">({m.sizeGb.toFixed(1)} GB)</span></span>
            <button
              className="outline small"
              aria-label={`Delete ${m.id}`}
              title={isLoaded(m.id) ? 'Stop the model before deleting it' : undefined}
              disabled={isLoaded(m.id)}
              onClick={() => remove(m)}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
