import path from 'node:path';
import { MODELS_DIR, loadSettings } from './config.js';

/** Folder on other drives that the user moved models to. */
export const MOVED_FOLDER = 'LocalAIAgentModels';

/** Where models belong on a drive. */
export function modelsDirOn(root: string): string {
  return path.parse(MODELS_DIR).root.toLowerCase() === root.toLowerCase() ? MODELS_DIR : path.join(root, MOVED_FOLDER);
}

/** Every folder of the app that holds models. A drive can be missing for now, such as an external one. */
export function modelDirs(): string[] {
  return [MODELS_DIR, ...loadSettings().modelDrives.map((root) => path.join(root, MOVED_FOLDER))];
}
