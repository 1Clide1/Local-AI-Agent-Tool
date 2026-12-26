import { modelDownloads } from './hub/modelDownloads.js';
import { modelsDirAt, rememberModelsDir } from './modelFolders.js';
import { deleteFiles, planMove, type StoredModel } from './modelList.js';

interface Options {
  /** Lets the app look for its models again. */
  onChange?: () => void;
  isLoaded?: () => boolean;
}

/**
 * Moves a model to another drive or folder in the background. The original is only deleted once the copy was read back and is the same.
 * Returns the new folder when it has begun, and throws if it cannot.
 */
export async function moveModel(model: StoredModel, place: string, { onChange = () => undefined, isLoaded = () => false }: Options = {}): Promise<string> {
  if (modelDownloads.isBusy) throw new Error('Another model is still being downloaded or moved');
  const moves = await planMove(model, place);
  const dir = modelsDirAt(place);
  void modelDownloads.move(model.name, moves, async () => {
    rememberModelsDir(dir);
    onChange();
    if (isLoaded()) throw new Error('The model was started during the move. It is in both places now.');
    await deleteFiles(model.files);
    onChange();
  });
  return dir;
}
