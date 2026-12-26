import path from 'node:path';
import { MODELS_DIR, loadSettings, saveSettings } from './config.js';

/** The folder for models on another drive, if the user names only the drive. */
export const MODELS_FOLDER = 'Models';
/** Its name before version 1.3.0. Models that are there are still found. */
export const OLD_FOLDER = 'LocalAIAgentModels';

const isSame = (a: string, b: string): boolean => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const isDrive = (place: string): boolean => path.parse(place).root.toLowerCase() === place.toLowerCase();

/** Where models go: the folder that the user names, or a folder "Models" if it is only a drive. The drive of the app has one already. */
export function modelsDirAt(place: string): string {
  const whole = path.resolve(/^[a-z]:$/i.test(place) ? `${place}\\` : place);
  if (!isDrive(whole)) return whole;
  return path.parse(MODELS_DIR).root.toLowerCase() === whole.toLowerCase() ? MODELS_DIR : path.join(whole, MODELS_FOLDER);
}

/** Every folder of the app that holds models. A drive can be missing for now, such as an external one. */
export function modelDirs(): string[] {
  const { modelDrives, modelFolders } = loadSettings();
  return [MODELS_DIR, ...modelDrives.map((root) => path.join(root, OLD_FOLDER)), ...modelFolders];
}

/** From now on, the app looks for models there too. */
export function rememberModelsDir(dir: string): void {
  if (modelDirs().some((known) => isSame(known, dir))) return;
  const settings = loadSettings();
  saveSettings({ ...settings, modelFolders: [...settings.modelFolders, path.resolve(dir)] });
}

/** Stops looking there. The files stay where they are. */
export function forgetModelsDir(dir: string): void {
  const settings = loadSettings();
  saveSettings({ ...settings, modelFolders: settings.modelFolders.filter((known) => !isSame(known, dir)) });
}
