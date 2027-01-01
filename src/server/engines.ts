import type { EngineId, MediaKind, MediaSettings } from '../shared/media.js';
import { isLowSpec } from '../shared/lowSpec.js';
import { HELPER_CONTEXT, helperModels } from '../shared/agents.js';
import type { Settings, Status } from '../shared/types.js';
import { contextFor } from '../shared/types.js';
import type { LlamaServer } from './llama/llamaServer.js';
import { modelToUse } from './llama/describe.js';
import type { Model } from './llama/models.js';
import { familyOf, kindOf, mediaChoices, nameOf, usualModel, type MediaModel } from './media/mediaModels.js';
import type { MediaServer, Progress } from './media/mediaServer.js';

/** The conversation and the work space of the small model. */
const HELPER_EXTRA_GB = 2;

type Chat = Pick<LlamaServer, 'state' | 'detail' | 'model' | 'contextTokens' | 'start' | 'stop'> & Partial<Pick<LlamaServer, 'isShortOfMemory' | 'hasEyes'>>;
type Media = Pick<MediaServer, 'state' | 'detail' | 'model' | 'start' | 'stop' | 'create'>;

/**
 * Runs one engine at a time, because two do not fit on the graphics card.
 * How each engine was set up is in the settings, so switching back restores it.
 */
export class Engines {
  active: EngineId = 'chat';
  /** The one used last comes back when the user returns to pictures or videos. */
  private readonly lastMedia: Partial<Record<MediaKind, MediaModel>> = {};

  /** The user picked this one in the menu, so messages are wishes for it. */
  picked?: MediaModel;

  /** Agents work with the chat model, or did so last. They need a larger context than a chat. */
  isForAgents = false;

  constructor(
    readonly chat: Chat,
    private readonly media: Media,
    private readonly installed: () => Promise<Model[]>,
    private readonly settings: () => Settings,
    /** Runs a small model for the sub-agents, if the user chose one. */
    readonly helper?: Chat,
    /** Its files can be deleted outside the app while it runs. */
    private readonly isThere: (model: MediaModel) => boolean = (model) => mediaChoices().some(({ id }) => id === model),
  ) {}

  /** The active engine and the model it runs. */
  status(): Status['model'] {
    const detail = this.current.detail ? { detail: this.current.detail } : {};
    if (this.active !== 'chat') return { state: this.media.state, id: this.media.model && nameOf(this.media.model), ...detail };
    return { state: this.chat.state, id: this.chat.model?.id, contextTokens: this.chat.contextTokens, ...(this.chat.isShortOfMemory ? { isShortOfMemory: true } : {}), ...detail };
  }

  /** Turns off whatever runs and starts a chat model. */
  async startChat(model: Model, signal?: AbortSignal, hasEyes = false): Promise<void> {
    this.picked = undefined;
    await this.stop();
    if (signal?.aborted) return;
    this.active = 'chat';
    // The small one goes first, because the engine then fits the large one into what is left.
    const reservedGb = await this.startHelper(model, signal);
    if (signal?.aborted) return;
    this.chat.start(model, contextFor(model, this.settings(), this.isForAgents), reservedGb, hasEyes);
  }

  /** Starts the model of the sub-agents, if they have their own. Returns the graphics memory that it needs. */
  private async startHelper(main: Model, signal?: AbortSignal): Promise<number> {
    const { helper } = this;
    const settings = this.settings();
    const model = helperModels(await this.installed(), settings, main.id).find((m) => m.id === settings.agents.helperModel);
    if (!helper || !model) return 0;
    helper.start(model, HELPER_CONTEXT);
    while (helper.state === 'starting' && !signal?.aborted) await new Promise((resolve) => setTimeout(resolve, 200));
    return helper.state === 'ready' ? model.sizeGb + HELPER_EXTRA_GB : 0;
  }

  isLoaded(model: MediaModel): boolean {
    return this.active !== 'chat' && this.media.model === model && this.media.state === 'ready';
  }

  /** Turns off the running engine and starts another one the way it ran last time. */
  async switchTo(id: EngineId, signal?: AbortSignal): Promise<void> {
    // A picture model from before is no wish for a video.
    if (this.picked && (!this.isThere(this.picked) || kindOf(familyOf(this.picked)) !== id)) this.picked = undefined;
    const { state } = this.current;
    if (this.active === id && (state === 'ready' || state === 'starting')) return;
    if (id === 'chat') {
      const model = modelToUse(await this.installed(), this.settings());
      if (model) return this.startChat(model, signal);
    }
    const last = id === 'chat' ? undefined : this.lastMedia[id];
    if (id !== 'chat') return this.startMedia(id, (last && this.isThere(last) ? last : undefined) ?? usualModel(id) ?? (id === 'image' ? 'image' : 'silentVideo'), signal);
    await this.stop();
    if (!signal?.aborted) this.active = 'chat';
  }

  /** Loads the running chat model again with the part that looks at pictures, if it has one and it is not loaded yet. */
  async openEyes(signal: AbortSignal): Promise<void> {
    const { model } = this.chat;
    // Low-spec mode never loads that part, so starting again would change nothing.
    if (!model?.vision || this.chat.hasEyes || isLowSpec(this.settings())) return;
    await this.startChat(model, signal, true);
    while (this.current.state === 'starting') {
      signal.throwIfAborted();
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    if (this.current.state !== 'ready') throw new Error(this.current.detail ?? 'The model could not be loaded to look at the picture.');
  }

  /** Brings the chat model back if a picture or nothing was loaded, and waits until it can answer. */
  async readyForChat(onProgress: (text: string) => void, signal: AbortSignal): Promise<void> {
    if (this.active === 'chat' && this.chat.state === 'ready') return;
    onProgress(`Loading ${modelToUse(await this.installed(), this.settings())?.id ?? 'the chat model'} for a text answer`);
    await this.switchTo('chat', signal);
    while (this.current.state === 'starting') {
      signal.throwIfAborted();
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    signal.throwIfAborted();
    if (this.current.state !== 'ready') throw new Error(this.current.detail ?? 'Choose a chat model at the top first.');
  }

  /** Loads the picture or video model that the user picked in the menu. */
  async pickMedia(kind: MediaKind, model: MediaModel): Promise<void> {
    if (!this.isLoaded(model)) await this.startMedia(kind, model);
    this.picked = model;
  }

  /** Loads a picture or video model after everything else has left the graphics card. */
  private async startMedia(kind: MediaKind, model: MediaModel, signal?: AbortSignal): Promise<void> {
    await this.stop();
    // The user may have stopped everything meanwhile.
    if (signal?.aborted) return;
    this.active = kind;
    // The model for references is only a guest. Pictures without them go on with the usual one.
    if (model !== 'reference') this.lastMedia[kind] = model;
    this.media.start(model);
  }

  async stop(): Promise<void> {
    await Promise.all([this.chat.stop(), this.media.stop(), this.helper?.stop()]);
  }

  /** Makes a picture or video, loading the model for it first if needed. */
  async create(
    kind: MediaKind,
    model: MediaModel,
    prompt: string,
    onProgress: (p: Progress) => void,
    onReady: () => void,
    signal: AbortSignal,
    references: Buffer[] = [],
    /** Another size than the one in the settings. */
    size?: [width: number, height: number],
    /** How much a picture may change from the one it starts with. */
    strength?: number,
  ): Promise<Buffer> {
    if (!this.isLoaded(model)) {
      onProgress({ text: `Turning off ${this.status().id ?? 'the current model'} and loading ${nameOf(model)}` });
      await this.startMedia(kind, model, signal);
      while (this.media.state === 'starting') {
        signal.throwIfAborted();
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      signal.throwIfAborted();
      if (!this.isLoaded(model)) throw new Error(`${nameOf(model)} could not start: ${this.media.detail ?? 'it was stopped'}`);
    }
    onReady();
    return this.media.create(prompt, size ? { ...this.mediaSettings, image: { ...this.mediaSettings.image, size } } : this.mediaSettings, onProgress, signal, references, strength);
  }

  private get mediaSettings(): MediaSettings {
    return this.settings().media;
  }

  private get current(): Pick<Chat, 'state' | 'detail'> {
    return this.active === 'chat' ? this.chat : this.media;
  }
}
