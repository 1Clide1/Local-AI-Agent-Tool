import type { Status } from '../shared/types.js';
import { Button } from './ui/index.js';
import { api } from './api.js';

/** Shows where models are kept and opens that folder, so that downloaded models can be dropped in. */
export function ModelsField({ status, onError }: { status: Status; onError: (e: Error) => void }) {
  return (
    <div className="field stack">
      <div className="heading">
        <span>Models folder</span>
        <Button variant="outline" onClick={() => void api.openModelsFolder().catch(onError)}>Open folder</Button>
      </div>
      <code className="path">{status.modelsFolder}</code>
      <p className="small muted">
        Drop .gguf files in this folder, or in a folder inside it. They appear in the list below within a few seconds, once copying
        is done. Models from the Hugging Face download folder are listed too.
      </p>
    </div>
  );
}
