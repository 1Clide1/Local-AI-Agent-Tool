import type { PackId, Status, VoiceModel } from '../shared/types.js';

/** What has to be downloaded for a voice model. */
export const packOf = (model: VoiceModel): PackId => (model === 'kokoro' ? 'speaker' : 'speakerLight');
/** Whether the chosen voice model still has to be downloaded. Until then, the other one speaks if it is here. */
export const isMissing = ({ settings, voiceModels }: Pick<Status, 'settings' | 'voiceModels'>): boolean => settings.speaker.voice !== 'sam' && !voiceModels.includes(settings.speaker.model);
