import { useEffect, useState } from 'react';
import { isLowSpec } from '../shared/lowSpec.js';
import type { Computer, PackId, SetupInfo, SetupPack, Status, SuggestedModel } from '../shared/types.js';
import { Button, Check, Fieldset } from './ui/index.js';
import { DownloadProgress } from './DownloadProgress.js';
import { ModelFacts, modelName } from './ModelFacts.js';
import { api } from './api.js';
import { errorText } from '../shared/errors.js';
import { accuracyOf } from '../shared/reliability.js';

const GB = 1024 ** 3;
const describe = ({ system, gpu, gpuGb, ramGb, cpu, isShared }: Computer) =>
  `${system}, ${gpu ? (isShared ? '' : `${gpu} (${gpuGb} GB), `) : 'no NVIDIA graphics card, '}${cpu}, ${ramGb} GB of RAM`;

/** Why a feature cannot be downloaded here, if so. */
const obstacle = (computer: Computer, { blocked, gpuGb = 0 }: SetupPack) =>
  blocked?.reason ?? (computer.gpuGb < gpuGb ? `Needs an NVIDIA graphics card with ${gpuGb} GB` : undefined);

const NEEDS_POWER = new Set<PackId>(['speaker', 'eyes', 'image', 'reference', 'silentVideo', 'soundVideo']);
/** What a computer is too weak for is not shown at all. With instructions, the user can still do something about it. */
const canUse = (computer: Computer, pack: SetupPack, isLight: boolean): boolean =>
  !(isLight && NEEDS_POWER.has(pack.id)) && (pack.isInstalled || pack.blocked !== undefined || computer.gpuGb >= (pack.gpuGb ?? 0));

function Licenses({ packs }: { packs: SetupPack[] }) {
  const licenses = [...new Map(packs.flatMap((p) => p.licenses).map((l) => [l.name, l])).values()];
  if (licenses.length === 0) return null;
  return (
    <p className="small muted">
      By downloading you accept the licences of{' '}
      {licenses.map(({ name, url }, i) => <span key={name}>{i > 0 && ', '}<a href={url} target="_blank" rel="noreferrer">{name}</a></span>)}.
    </p>
  );
}

/** Loads what is installed, and again whenever a download ends. */
function useSetup(status: Status, onError: (e: Error) => void): SetupInfo | undefined {
  const [info, setInfo] = useState<SetupInfo>();
  const download = `${status.download?.id} ${status.download?.state}`;
  useEffect(() => {
    api.setup().then(setInfo, onError);
  }, [download, onError]);
  return info;
}

interface ModelChoiceProps {
  model: SuggestedModel;
  computer: Computer;
  isRecommended?: boolean;
  isChosen: boolean;
  onChoose: (repo: string) => void;
}

/** One model to pick, with its size, speed and what it is good for. */
function ModelChoice({ model, computer, isRecommended, isChosen, onChoose }: ModelChoiceProps) {
  const { repo, note } = model;
  return (
    <label>
      <Check type="radio" name="model" checked={isChosen} onChange={() => onChoose(repo)} />
      <span>
        <b>{modelName(repo)}</b> {isRecommended && <span className="tag">Recommended for this computer</span>}
        {note && <span className="small muted">{note} {model.reliability && model.reliability.of > 0 && `${accuracyOf(model.reliability).text}.`}</span>}
        <ModelFacts model={model} computer={computer} />
      </span>
    </label>
  );
}

/** Shown on a new computer: one click downloads the engine, a chat model that fits and the features the user picks. */
export function Setup({ status, onError }: { status: Status; onError: (e: Error) => void }) {
  const info = useSetup(status, onError);
  const [models, setModels] = useState<SuggestedModel[]>();
  const [problem, setProblem] = useState('');
  const [chosen, setChosen] = useState('');
  const [picked, setPicked] = useState<PackId[]>(['chat', 'voice', isLowSpec(status.settings) ? 'speakerLight' : 'speaker']);
  const needsModel = info?.needsModel;
  useEffect(() => {
    if (!needsModel) return;
    api.recommendedModels().then((found) => {
      setModels(found);
      setChosen(found[0]?.repo ?? '');
    }, (e: unknown) => setProblem(errorText(e)));
  }, [needsModel]);

  if (!info) return null;
  if (status.download?.state === 'running') {
    return (
      <div className="setup">
        <p className="muted">Setting up. You can leave this window open and do something else. The chat opens when everything is ready.</p>
        <DownloadProgress download={status.download} onError={onError} />
      </div>
    );
  }
  const missing = info.packs.filter((p) => !p.isInstalled && canUse(info.computer, p, isLowSpec(status.settings)));
  const packs = missing.filter((p) => picked.includes(p.id) && !p.blocked);
  const model = models?.find((m) => m.repo === chosen);
  const total = packs.reduce((sum, p) => sum + p.sizeGb, 0) + (model?.bytes ?? 0) / GB;
  const toggle = (id: PackId) => setPicked((ids) => (ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]));
  const isLooking = info.needsModel && !models && !problem;
  return (
    <div className="setup">
      <p className="muted">Let’s download what the app needs. This computer has: {describe(info.computer)}.</p>
      {info.needsModel && (
        <Fieldset>
          <legend>Chat model</legend>
          {isLooking && <p className="small muted" role="status">Looking on Hugging Face for models that fit…</p>}
          {problem && <p className="small error">{problem}</p>}
          {models?.[0]?.isSmall && (
            <p className="small notice">
              Qwen 4 and Inkling 2 need more memory than this computer has, so these are three small, quick models. They are less
              capable. The first start takes about two minutes, later ones a few seconds. Close other programs while you use them.
            </p>
          )}
          {models?.filter((m) => m.note).map((m, i) => <ModelChoice key={m.repo} model={m} computer={info.computer} isRecommended={i === 0} isChosen={chosen === m.repo} onChoose={setChosen} />)}
          {models?.some((m) => !m.note) && <p className="small muted">Other models for code and finance</p>}
          {models?.filter((m) => !m.note).map((m) => <ModelChoice key={m.repo} model={m} computer={info.computer} isChosen={chosen === m.repo} onChoose={setChosen} />)}
          <label>
            <Check type="radio" name="model" checked={chosen === ''} onChange={() => setChosen('')} />
            <span><b>I add my own</b><span className="small muted">Put a .gguf file in {status.modelsFolder}</span></span>
          </label>
        </Fieldset>
      )}
      <Fieldset>
        <legend>Features</legend>
        {missing.map((p) => (
          <label key={p.id}>
            <Check type="checkbox" checked={picked.includes(p.id)} disabled={p.id === 'chat' || !!obstacle(info.computer, p)} onChange={() => toggle(p.id)} />
            <span>
              <b>{p.name}</b>
              <span className="small muted">
                {obstacle(info.computer, p) ?? `${p.detail}. ${p.sizeGb} GB`}.{' '}
                {p.modelId && <>Model ID: <a href={`https://huggingface.co/${p.modelId}`} target="_blank" rel="noreferrer">{p.modelId}</a>{' '}</>}
                {p.blocked && <a href={p.blocked.url} target="_blank" rel="noreferrer">Official instructions</a>}
              </span>
            </span>
          </label>
        ))}
        {missing.length === 0 && <p className="small muted">Everything is installed.</p>}
      </Fieldset>
      <Licenses packs={packs} />
      <Button
        variant="primary"
        disabled={isLooking || (packs.length === 0 && !model) || total > info.freeGb}
        onClick={() => void api.install(packs.map((p) => p.id), model && { repo: model.repo, file: model.file }).catch(onError)}
      >
        Download {total.toFixed(1)} GB
      </Button>
      <p className="small muted">{info.freeGb.toFixed(0)} GB is free on this drive.{status.download?.state === 'error' && ` The last try failed: ${status.download.error}`}</p>
    </div>
  );
}

/** The features and what they still need, for Settings. */
export function SetupField({ status, onError }: { status: Status; onError: (e: Error) => void }) {
  const info = useSetup(status, onError);
  if (!info) return null;
  const add = (pack: SetupPack) => {
    const licenses = pack.licenses.length ? `\n\nYou accept the licences of ${pack.licenses.map((l) => `${l.name} (${l.url})`).join(' and ')}.` : '';
    if (confirm(`Download ${pack.name} (about ${pack.sizeGb} GB)?${licenses}`)) api.install([pack.id]).catch(onError);
  };
  return (
    <div className="field stack">
      <span>Features on this computer</span>
      <p className="small muted">{describe(info.computer)}</p>
      <ul className="packs">
        {info.packs.filter((p) => canUse(info.computer, p, isLowSpec(status.settings))).map((p) => (
          <li key={p.id}>
            <span>{p.name} <span className="small muted">{p.detail}</span></span>
            {p.isInstalled
              ? <span className="small muted">Installed</span>
              : p.blocked ? <a className="small" href={p.blocked.url} target="_blank" rel="noreferrer" title={p.blocked.reason}>Instructions</a>
              : <Button variant="outline" className="small" disabled={status.download?.state === 'running' || !!obstacle(info.computer, p)} title={obstacle(info.computer, p)} onClick={() => add(p)}>Download {p.sizeGb} GB</Button>}
          </li>
        ))}
      </ul>
    </div>
  );
}
