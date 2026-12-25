import type { EngineId, MediaKind, MediaSettings } from '../shared/media.js';
import { HELPER_CONTEXT, helperModels } from '../shared/agents.js';
import type { Settings, Status } from '../shared/types.js';
import { contextFor } from '../shared/types.js';
import type { LlamaServer } from './llama/llamaServer.js';
import type { Model } from './llama/models.js';
import { MODEL_NAMES, isModelInstalled, type MediaModel } from './media/mediaModels.js';
import type { MediaServer, Progress } from './media/mediaServer.js';

type Chat = Pick<LlamaServer, 'state' | 'detail' | 'model' | 'contextTokens' | 'start' | 'stop'> & Partial<Pick<LlamaServer, 'isShortOfMemory'>>;
type Media = Pick<MediaServer, 'state' | 'detail' | 'model' | 'start' | 'stop' | 'create'>;

/**
 * Runs one engine at a time, because two do not fit on the graphics card.
 * How each engine was set up is in the settings, so switching back restores it.
 */
export class Engines {
  active: EngineId = 'chat';
  /** Video has two models. The one used last comes back when the user returns to video. */
  private readonly lastMedia: Record<MediaKind, MediaModel> = {
    image: 'image',
    video: isModelInstalled('silentVideo') ? 'silentVideo' : 'soundVideo',
  };

  constructor(
    readonly chat: Chat,
    private readonly media: Media,
    private readonly installed: () => Promise<Model[]>,
    private readonly settings: () => Settings,
    /** Runs a small model for the sub-agents, if the user chose one. */
    readonly helper?: Chat,
  ) {}

  /** The active engine and the model it runs. */
  status(): Status['model'] {
    const detail = this.current.detail ? { detail: this.current.detail } : {};
    if (this.active !== 'chat') return { state: this.media.state, id: this.media.model && MODEL_NAMES[this.media.model], ...detail };
    return { state: this.chat.state, id: this.chat.model?.id, contextTokens: this.chat.contextTokens, ...(this.chat.isShortOfMemory ? { isShortOfMemory: true } : {}), ...detail };
  }

  /** Turns off whatever runs and starts a chat model. */
  async startChat(model: Model, signal?: AbortSignal): Promise<void> {
    await this.stop();
    if (signal?.aborted) return;
    this.active = 'chat';
    // The small one goes first, because the engine then fits the large one into what is left.
    await this.startHelper(model, signal);
    if (signal?.aborted) return;
    this.chat.start(model, contextFor(model, this.settings()));
  }

  private async startHelper(main: Model, signal?: AbortSignal): Promise<void> {
    const { helper } = this;
    const settings = this.settings();
    const model = helperModels(await this.installed(), settings, main.id).find((m) => m.id === settings.agents.helperModel);
    if (!helper || !model) return;
    helper.start(model, HELPER_CONTEXT);
    while (helper.state === 'starting' && !signal?.aborted) await new Promise((resolve) => setTimeout(resolve, 200));
  }

  isLoaded(model: MediaModel): boolean {
    return this.active !== 'chat' && this.media.model === model && this.media.state === 'ready';
  }

  /** Turns off the running engine and starts another one the way it ran last time. */
  async switchTo(id: EngineId, signal?: AbortSignal): Promise<void> {
    const { state } = this.current;
    if (this.active === id && (state === 'ready' || state === 'starting')) return;
    if (id === 'chat') {
      const { lastModel } = this.settings();
      const model = (await this.installed()).find((m) => m.id === lastModel);
      if (model) return this.startChat(model, signal);
    }
    if (id !== 'chat') return this.startMedia(id, this.lastMedia[id], signal);
    await this.stop();
    if (!signal?.aborted) this.active = 'chat';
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
  ): Promise<Buffer> {
    if (!this.isLoaded(model)) {
      onProgress({ text: `Turning off ${this.status().id ?? 'the current model'} and loading ${MODEL_NAMES[model]}` });
      await this.startMedia(kind, model, signal);
      while (this.media.state === 'starting') {
        signal.throwIfAborted();
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      signal.throwIfAborted();
      if (!this.isLoaded(model)) throw new Error(`${MODEL_NAMES[model]} could not start: ${this.media.detail ?? 'it was stopped'}`);
    }
    onReady();
    return this.media.create(prompt, this.mediaSettings, onProgress, signal, references);
  }

  private get mediaSettings(): MediaSettings {
    return this.settings().media;
  }

  private get current(): Pick<Chat, 'state' | 'detail'> {
    return this.active === 'chat' ? this.chat : this.media;
  }
}
