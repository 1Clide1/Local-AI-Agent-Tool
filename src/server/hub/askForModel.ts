import type { FoundMedia } from '../../shared/media.js';
import { MATURE_WARNING } from '../../shared/media.js';
import { freeLimit, ramLeft } from '../../shared/load.js';
import type { FoundModel, PromptOption } from '../../shared/types.js';
import type { Run } from '../agent/run.js';
import { MODELS_DIR } from '../config.js';
import { readMachine } from '../setup/setup.js';
import { downloadModel, freeBytes, hasRoom, roomNeeded } from './downloadModel.js';
import { downloadMediaModel, findMedia } from './findMedia.js';
import { modelDownloads } from './modelDownloads.js';
import { searchAny } from './searchAny.js';
import type { Machine } from './speed.js';
import { findModels } from './suggest.js';

const GIB = 1024 ** 3;
const MOST_CHAT = 4;
const MOST_MEDIA = 3;
const gb = (bytes: number) => (bytes / 1e9).toFixed(1);

type Offer = { kind: 'text'; model: FoundModel } | { kind: 'image' | 'video'; model: FoundMedia };
const KINDS = { text: 'Text model', image: 'Picture model', video: 'Video model' } as const;

/** Whether it runs on the graphics card, and how much RAM stays free while it works. */
export function fitOf({ kind, model }: { kind: Offer['kind']; model: { bytes: number } }, { gpuGb, ramGb, isShared }: Pick<Machine, 'gpuGb' | 'ramGb' | 'isShared'>): string {
  const card = isShared ? 0 : gpuGb;
  const sizeGb = model.bytes / GIB;
  // The parts of a picture or video model that rest are kept in RAM.
  const onCard = kind === 'text' && card > 0 && sizeGb + 1.5 <= card;
  const left = kind === 'text' ? ramLeft({ sizeGb, fitsGpu: onCard }, { gpuGb: card, ramGb }) : ramLeft({ sizeGb, fitsGpu: false }, { gpuGb: 0, ramGb });
  const ram = left < 1 ? 'hardly any RAM stays free' : `about ${Math.round(left)} GB of ${Math.round(ramGb)} GB RAM stay free`;
  const place = kind === 'text' ? (onCard ? 'fits on the graphics card' : card > 0 ? 'uses the graphics card and the RAM, so it is slower' : 'runs on the processor') : 'works on the graphics card, and the chat model pauses meanwhile';
  return `${place}, ${ram}${left < freeLimit(ramGb) ? '. That is little, so close other programs while it runs' : ''}`;
}

const labelOf = ({ model }: Offer) => model.repo.split('/')[1] ?? model.repo;

/**
 * Looks for a model that the user named, whatever it makes, says whether it fits and how much RAM stays free, and downloads the one that
 * they pick. The app does this without a model, so that it works in Chat and Agents and with every model.
 */
export async function askForModel(name: string, run: Run, isAgents: boolean): Promise<string> {
  const { signal } = run.abort;
  if (modelDownloads.isBusy) return 'Another model is still being downloaded. Ask me again when it is done, the progress is at the side.';
  run.emit({ type: 'progress', text: `Looking for ${name} on Hugging Face` });
  const machine = await readMachine();
  const free = await freeBytes();
  let problem: unknown;
  const none = (error: unknown) => {
    problem = error;
    return [];
  };
  const [texts, images, videos] = await Promise.all([
    findModels(name, machine, signal, 'named').catch(none), findMedia('image', name, machine, signal, true).catch(none), findMedia('video', name, machine, signal, true).catch(none),
  ]);
  signal.throwIfAborted();
  const media = [...images.map((model): Offer => ({ kind: 'image', model })), ...videos.map((model): Offer => ({ kind: 'video', model }))].slice(0, MOST_MEDIA);
  const all: Offer[] = [...media, ...texts.slice(0, MOST_CHAT).map((model): Offer => ({ kind: 'text', model }))];
  if (all.length === 0) {
    if (problem !== undefined) return 'I could not reach Hugging Face. Check the internet connection and ask me again.';
    const others = await searchAny(name, [], signal).catch(() => []);
    return others.length === 0
      ? `I found no model called "${name}" on Hugging Face. Check the spelling, or paste its link.`
      : `I found "${name}" on Hugging Face, but nothing that runs in this app on this computer:\n${others.slice(0, 4).map((o) => `- **${o.repo}** (${o.purpose}): ${o.reason}`).join('\n')}`;
  }
  const offers = all.filter(({ model }) => hasRoom(model.bytes, free));
  if (offers.length === 0) return `${roomNeeded(Math.min(...all.map(({ model }) => model.bytes)))}, but only ${gb(free)} GB is free on the drive. Make room first, then ask me again.`;
  const options: PromptOption[] = offers.map((offer) => ({ value: offer.model.repo, label: labelOf(offer), detail: `${KINDS[offer.kind]}, ${gb(offer.model.bytes)} GB to download, by ${offer.model.quantizedBy}. It ${fitOf(offer, machine)}.` }));
  const answer = await run.ask(`Download ${offers.length === 1 ? 'this model' : 'one of these models'}?`, `For this computer: ${machine.gpu ?? 'no NVIDIA graphics card'}, ${Math.round(machine.ramGb)} GB RAM.\nFrom huggingface.co to ${MODELS_DIR}\n${gb(free)} GB are free on this drive.`, [...options, { value: 'none', label: 'None' }]);
  const picked = offers.find(({ model }) => model.repo === answer);
  if (!picked) return 'Nothing was downloaded.';
  const label = labelOf(picked);
  if (picked.kind === 'text') {
    await downloadModel(picked.model.repo, picked.model.file, machine, signal);
    return `**${label}** is being downloaded now, and the progress is at the side. Then it is in the model menu at the top. It ${fitOf(picked, machine)}.`;
  }
  if (picked.model.isMature && (await run.ask('Download a model for sexual content?', picked.model.repo, [{ value: 'yes', label: 'Download' }, { value: 'no', label: 'Cancel' }], MATURE_WARNING)) !== 'yes') return 'Nothing was downloaded.';
  await downloadMediaModel(picked.model.repo, machine, signal);
  const makes = picked.kind === 'image' ? 'pictures' : 'videos';
  return `**${label}** is being downloaded now, and the progress is at the side.${isAgents ? ` It only makes ${makes}, so it cannot work as an agent. Use it in Chat:` : ' Then'} choose it in the menu at the top, under ${picked.kind === 'image' ? 'Pictures' : 'Videos'}. It ${fitOf(picked, machine)}.`;
}
