import { useState, type SyntheticEvent } from 'react';
import type { ModelList, Status } from '../shared/types.js';
import { Icon } from './ui/Icon.js';
import { Button, Input } from './ui/index.js';
import { api } from './api.js';

/** Folders on any drive whose models the app always reads. */
function Folders({ folders, onChanged, onError }: { folders: string[]; onChanged: () => void; onError: (e: Error) => void }) {
  const [folder, setFolder] = useState('');
  const add = (e: SyntheticEvent) => {
    e.preventDefault();
    api.addModelsFolder(folder.trim()).then(() => { setFolder(''); onChanged(); }, onError);
  };
  return (
    <div className="model-folders">
      <b className="small">Folders that the app reads</b>
      <p className="small muted">Every model in them is listed, also what you put there later.</p>
      <ul className="notes small">
        {folders.map((path) => (
          <li key={path}><span>{path}</span><Button className="small" aria-label={`Stop reading ${path}`} title="Stop reading this folder. The files stay." onClick={() => void api.removeModelsFolder(path).then(onChanged, onError)}><Icon name="close" /></Button></li>
        ))}
      </ul>
      <form className="pair" onSubmit={add}>
        <Input type="text" aria-label="Folder with models" value={folder} maxLength={400} placeholder="For example D:\\AI\\Models" onChange={(e) => setFolder(e.target.value)} />
        <Button type="button" variant="outline" className="small" onClick={() => void api.pickFolder().then((picked) => { if (picked.folder) setFolder(picked.folder); }, onError)}><Icon name="folder" /> Choose</Button>
        <Button variant="outline" className="small" disabled={!folder.trim()}>Add folder</Button>
      </form>
    </div>
  );
}

interface Props {
  status: Status;
  list: ModelList | undefined;
  onChanged: () => void;
  onError: (e: Error) => void;
}

/** Shows where models are kept and opens that folder, so that downloaded models can be dropped in. */
export function ModelsField({ status, list, onChanged, onError }: Props) {
  return (
    <div className="field stack">
      <div className="heading">
        <span>Models folder</span>
        <Button variant="outline" onClick={() => void api.openModelsFolder().catch(onError)}>Open folder</Button>
      </div>
      <code className="path">{status.modelsFolder}</code>
      <p className="small muted">
        Drop .gguf files in this folder, or in a folder inside it. They appear in the list above within a few seconds, once copying
        is done. Models from the Hugging Face download folder are listed too.
      </p>
      {list && <Folders folders={list.folders} onChanged={onChanged} onError={onError} />}
      {list?.drives.map(({ root, freeGb }) => (
        <p className="small muted" key={root}>
          Models use {list.models.filter((m) => m.drive === root).reduce((sum, m) => sum + m.sizeGb, 0).toFixed(1)} GB on {root} and {freeGb.toFixed(1)} GB is free.
        </p>
      ))}
    </div>
  );
}
