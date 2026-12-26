import { useContext, useEffect, useState, type SyntheticEvent } from 'react';
import { Abilities } from './abilities.js';
import { isInUse, type ListedModel, type ModelList, type Status } from '../shared/types.js';
import { Icon } from './ui/Icon.js';
import { Button, Input, Table } from './ui/index.js';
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
  const [place, setPlace] = useState('');
  const { id, name, use, sizeGb, drive, folder, source, isShared } = model;
  const shared = isShared ? '\n\nIt is in the Hugging Face folder, so other programs may use it too.' : '';
  const remove = () => {
    if (!confirm(`Move ${name} (${gb(sizeGb)}) to the recycle bin of this computer?${shared}`)) return;
    api.deleteModel(id).then(async ({ isDone, reason }) => {
      if (!isDone) {
        if (!confirm(`${reason ?? 'The recycle bin cannot take it.'}\n\nDelete ${name} for good instead? This cannot be undone.`)) return;
        await api.deleteModel(id, true);
      }
      onDeleted();
    }).catch(onError);
  };
  const move = (place: string) => {
    if (!confirm(`Move ${name} (${gb(sizeGb)}) from ${folder} to ${place}? The original is deleted once the copy has been checked.${shared}`)) return;
    setMoving(false);
    api.moveModel(id, place).then(() => setPlace(''), onError);
  };
  const others = targets.filter((t) => t.root !== drive);
  return (
    <>
      <tr>
        <td>
          {name}
          {source && <span className="small source"><Icon name="done" /> <a href={`https://huggingface.co/${source}`} target="_blank" rel="noreferrer">{source}</a></span>}
        </td>
        <td className="muted">{use}</td>
        <td>{gb(sizeGb)}</td>
        <td title={folder}>{drive}<span className="small muted where">{folder}</span></td>
        <td className="actions">
          <Button variant="outline" className="small" aria-label={`Move ${name}`} aria-expanded={isMoving} title={blocked} disabled={!!blocked} onClick={() => setMoving(!isMoving)}>Move</Button>
          <Button variant="outline" className="small" aria-label={`Delete ${name}`} title={blocked} disabled={!!blocked} onClick={remove}>Delete</Button>
        </td>
      </tr>
      {isMoving && !blocked && (
        <tr>
          <td colSpan={5}>
            <div className="move-to">
              <span>Move to</span>
              {others.map(({ root, freeGb }) => (
                <Button key={root} variant="outline" className="small" disabled={freeGb < sizeGb + 1} onClick={() => move(root)}>
                  {root}Models <span className="muted">{gb(freeGb)} free</span>
                </Button>
              ))}
            </div>
            <form className="pair" onSubmit={(e) => { e.preventDefault(); move(place.trim()); }}>
              <Input type="text" aria-label="Folder to move to" value={place} maxLength={400} placeholder="Or any folder, such as D:\AI\Models" onChange={(e) => setPlace(e.target.value)} />
              <Button type="button" variant="outline" className="small" onClick={() => void api.pickFolder().then((picked) => { if (picked.folder) setPlace(picked.folder); }, onError)}><Icon name="folder" /> Choose</Button>
              <Button variant="primary" className="small" disabled={!place.trim()}>Move here</Button>
            </form>
            <p className="small muted">Models load fastest from an SSD. From a hard disk, large models start and write much more slowly.</p>
          </td>
        </tr>
      )}
    </>
  );
}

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

/** Every installed model with its size and drive. Models can be moved to another drive or deleted here. */
export function ModelListField({ status, onError }: { status: Status; onError: (e: Error) => void }) {
  const can = useContext(Abilities);
  const [list, setList] = useState<ModelList>();
  const [deleted, setDeleted] = useState(0);
  // The status notices new chat models and finished moves, and then the full list is read again.
  const changes = `${status.models.map((m) => m.id).join('|')} ${status.download?.id} ${status.download?.state} ${deleted}`;
  useEffect(() => {
    api.allModels().then(setList, onError);
  }, [changes, onError]);

  return (
    <div className="field stack">
      <span>
        Model list
        <p className="small muted">A check mark shows the model ID on Hugging Face that a model was downloaded from, after its fingerprint was compared. You can also ask in Chat{can.agents && ' or Agents'} to find, download, move or delete a model.</p>
      </span>
      {list && (
        <>
          <Table className="small model-table">
            <thead>
              <tr><th>Model</th><th>Used for</th><th>Size</th><th>Drive</th><th><span className="visually-hidden">Actions</span></th></tr>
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
          </Table>
          <Folders folders={list.folders} onChanged={() => setDeleted((n) => n + 1)} onError={onError} />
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
