import { useEffect, useState } from 'react';
import { isInUse, type ListedModel, type ModelList, type Status } from '../shared/types.js';
import { KIND_NAMES, drivesInWords, placeInWords, type DriveKind } from '../shared/drives.js';
import { HintBubble } from './HintBubble.js';
import { Icon } from './ui/Icon.js';
import { Button, Input } from './ui/index.js';
import { ModelsField } from './ModelsField.js';
import { api } from './api.js';

const gb = (size: number) => `${size.toFixed(1)} GB`;

interface RowProps {
  model: ListedModel;
  /** Which drives are SSDs, as far as it is known. */
  kinds: Record<string, DriveKind>;
  targets: ModelList['targets'];
  /** Why the model has to stay as it is right now. */
  blocked?: string;
  onError: (e: Error) => void;
  onDeleted: () => void;
}

/** One model with its Move and Delete buttons. */
function Row({ model, kinds, targets, blocked, onError, onDeleted }: RowProps) {
  const [isMoving, setMoving] = useState(false);
  const [place, setPlace] = useState('');
  const { id, name, use, sizeGb, drive, folder, isShared } = model;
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
    const slow = kinds[place.slice(0, 3).toUpperCase()] === 'hdd' ? `\n\n${place.slice(0, 2).toUpperCase()} is a hard disk and not an SSD. From there, only the graphics memory, the RAM and the processor work with the model. It loads slowly, and if all of it does not fit into the memory, it does not start.` : '';
    if (!confirm(`Move ${name} (${gb(sizeGb)}) from ${folder} to ${place}? The original is deleted once the copy has been checked.${slow}${shared}`)) return;
    setMoving(false);
    api.moveModel(id, place).then(() => setPlace(''), onError);
  };
  const others = targets.filter((t) => t.root !== drive);
  return (
    <li>
      <b>{name}</b>
      <span className="use muted">{use}</span>
      <span className="place" title={folder}><span>{gb(sizeGb)}</span><span>{placeInWords(drive, kinds[drive])}</span></span>
      <span className="actions">
        <Button variant="outline" className="small" aria-label={`Move ${name}`} aria-expanded={isMoving} title={blocked} disabled={!!blocked} onClick={() => setMoving(!isMoving)}>Move</Button>
        <Button variant="outline" className="small" aria-label={`Delete ${name}`} title={blocked} disabled={!!blocked} onClick={remove}>Delete</Button>
      </span>
      {isMoving && !blocked && (
        <div className="moving">
          <div className="move-to">
            <span>Move to</span>
            {others.map(({ root, freeGb }) => (
              <Button key={root} variant="outline" className="small" disabled={freeGb < sizeGb + 1} onClick={() => move(root)}>
                {root}Models <span className="muted">{kinds[root] && `${KIND_NAMES[kinds[root]]}, `}{gb(freeGb)} free</span>
              </Button>
            ))}
          </div>
          <form className="pair" onSubmit={(e) => { e.preventDefault(); move(place.trim()); }}>
            <Input type="text" aria-label="Folder to move to" value={place} maxLength={400} placeholder="Or any folder, such as D:\AI\Models" onChange={(e) => setPlace(e.target.value)} />
            <Button type="button" variant="outline" className="small" onClick={() => void api.pickFolder().then((picked) => { if (picked.folder) setPlace(picked.folder); }, onError)}><Icon name="folder" /> Choose</Button>
            <Button variant="primary" className="small" disabled={!place.trim()}>Move here</Button>
          </form>
          <p className="small muted">Models load fastest from an SSD. On a hard disk, a model only starts if all of it fits into the memory.</p>
        </div>
      )}
    </li>
  );
}

/** Every installed model with its size and drive. Models can be moved to another drive or deleted here. */
export function ModelListField({ status, onError }: { status: Status; onError: (e: Error) => void }) {
  const [list, setList] = useState<ModelList>();
  const [changed, setChanged] = useState(0);
  const [kinds, setKinds] = useState<Record<string, DriveKind>>({});
  // The status notices new chat models and finished moves, and then the full list is read again.
  const changes = `${status.models.map((m) => m.id).join('|')} ${status.download?.id} ${status.download?.state} ${changed}`;
  useEffect(() => {
    api.allModels().then(setList, onError);
  }, [changes, onError]);
  // Asked on its own, because Windows takes some seconds for it. The list works without it.
  useEffect(() => {
    api.driveKinds().then(setKinds, () => undefined);
  }, []);
  const reload = () => setChanged((n) => n + 1);

  return (
    <>
      <div className="field stack">
        <span>
          Model list{' '}
          <HintBubble label="Which drive is best for models?">
            An SSD is best. From there, a model uses the graphics card first, then the RAM with the processor, and only what is left stays on the SSD. A hard disk is too slow for that, so a model there has to fit completely into the memory, or it does not start. {drivesInWords(kinds)}
          </HintBubble>
          <p className="small muted">Every model on this computer. Deleted ones go to the recycle bin if it has room.</p>
        </span>
        <ul className="stored-models">
          {list?.models.map((m) => (
            <Row
              key={m.id}
              model={m}
              kinds={kinds}
              targets={list.targets}
              blocked={isInUse(m, status) ? 'Stop the model first' : status.download?.state === 'running' ? 'Wait until the other model is done' : undefined}
              onError={onError}
              onDeleted={reload}
            />
          ))}
        </ul>
      </div>
      <ModelsField status={status} list={list} onChanged={reload} onError={onError} />
    </>
  );
}
