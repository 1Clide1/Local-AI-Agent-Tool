import type { Status } from '../shared/types.js';

/** A message can be sent or queued. Nothing has to run yet, because the app loads the model that a message needs. */
export function canSend(status: Status | undefined, isBusy: boolean): boolean {
  if (!status) return false;
  const { model, models, mediaInstalled } = status;
  if (isBusy || model.state === 'ready' || model.state === 'starting') return true;
  return models.length > 0 || mediaInstalled.image || mediaInstalled.video;
}
