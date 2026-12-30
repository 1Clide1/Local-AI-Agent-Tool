import { agentModel, byReliability, canWorkTogether, isTooWeak, mostHelpers } from '../shared/agents.js';
import type { MediaChoice } from '../shared/media.js';
import { provenText } from '../shared/reliability.js';
import { byDefault } from '../shared/modelAdvice.js';
import type { ModelInfo, Status } from '../shared/types.js';
import { entryOf, type MenuEntry, type ModelGroup } from './ModelMenu.js';

/** The model that the agents will use: their own, or the one that runs in the chat. */
export const modelOfAgents = (status: Status): ModelInfo | undefined =>
  agentModel(status.models, status.settings) ?? status.models.find((m) => m.id === (status.model.id ?? status.settings.lastModel));

const namesOf = (choices: MediaChoice[], kind: MediaChoice['kind']): string => choices.filter((c) => c.kind === kind).map(({ name }) => name).join(' or ');

/** The models for the agents: the most accurate first, apart by whether they work as a team. Models that are too weak cannot be chosen. */
export function agentGroups({ models, settings, mediaModels }: Status): ModelGroup[] {
  const isTeam = (model: ModelInfo) => canWorkTogether(settings, model);
  const best = byReliability(models.filter((m) => !isTooWeak(m)), settings);
  const weak = models.filter(isTooWeak).map(({ id, canUseTools, reliability }) => `${id} (${canUseTools ? provenText(reliability) : 'cannot use tools'})`);
  const first = agentModel(models, { ...settings, agents: {} });
  const team = best.filter(isTeam);
  const alone = best.filter((model) => !isTeam(model));
  /** Every line says how many sub-agents are possible, from none to the most. */
  const lineOf = (model: ModelInfo): MenuEntry => {
    const most = mostHelpers(settings, model);
    return { ...entryOf(model, settings.computer), team: { isPossible: most > 0, text: most === 0 ? '0 sub-agents' : `0 to ${most} sub-agents` } };
  };
  const groups: ModelGroup[] = [
    { title: 'Main agent with sub-agents', note: 'They work at the same time, which is best for code with several parts.', entries: team.map(lineOf) },
    { title: 'Main agent alone', note: 'No sub-agents, because the model does not leave enough room for them.', entries: alone.map(lineOf) },
  ];
  const pictures = [namesOf(mediaModels, 'image') && `pictures with ${namesOf(mediaModels, 'image')}`, namesOf(mediaModels, 'video') && `videos with ${namesOf(mediaModels, 'video')}`].filter(Boolean).join(' and ');
  return [
    // The group with the model that the app would choose comes first.
    ...(first && !isTeam(first) ? groups.toReversed() : groups).filter(({ entries }) => entries.length > 0),
    ...(weak.length > 0 ? [{ title: 'Too weak for agents', note: `${weak.join(', ')}. You can still use ${weak.length === 1 ? 'it' : 'them'} in the Chat.`, entries: [] }] : []),
    ...(pictures ? [{ title: 'Pictures and videos', note: `The main agent makes ${pictures} by itself when a goal needs them. Everybody else waits meanwhile, because the models do not fit together.`, entries: [] }] : []),
  ];
}

/** Marks the models for pictures and videos in the menu of the chat. */
const MEDIA = 'media:';
export const mediaOf = ({ mediaModels }: Status, entry: string): MediaChoice | undefined => mediaModels.find(({ id }) => entry === MEDIA + id);
const mediaEntry = ({ id, name, detail, isMature }: MediaChoice): MenuEntry => ({ id: MEDIA + id, name, text: detail, ...(isMature ? { mark: 'Possible NSFW' } : {}) });

/** The models for the chat. Text comes first, because the chat is made for it. */
export function chatGroups({ models, settings, mediaModels }: Status): ModelGroup[] {
  const text = byDefault(models).map((model) => entryOf(model, settings.computer));
  if (mediaModels.length === 0) return [{ entries: text }];
  return [
    { title: 'Text', note: 'Answers, code, files and the web. They also start a picture or video when you ask for one.', entries: text },
    { title: 'Pictures', note: 'Describe what you want to see.', entries: mediaModels.filter(({ kind }) => kind === 'image').map(mediaEntry) },
    { title: 'Videos', note: 'Describe a short scene.', entries: mediaModels.filter(({ kind }) => kind === 'video').map(mediaEntry) },
  ].filter(({ entries }) => entries.length > 0);
}
/** The line of the menu that runs now. */
export const chatEntry = ({ engine, model, mediaModels }: Status): string | undefined =>
  model.state === 'stopped' ? undefined : engine === 'chat' ? model.id : MEDIA + (mediaModels.find(({ name }) => name === model.id)?.id ?? '');
