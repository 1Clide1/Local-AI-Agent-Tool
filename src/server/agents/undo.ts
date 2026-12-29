import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { UndoPoint } from '../../shared/types.js';
import { isInside } from '../agent/guardrails.js';
import { DATA_DIR } from '../config.js';

const run = promisify(execFile);
const MAX_FILES = 20_000;
const MAX_BYTES = 1_000_000_000;
const TIMEOUT_MS = 60_000;
/** Can be made again, and may hold hundreds of thousands of files. */
const SKIPPED = ['node_modules', '.git', 'dist', 'build', 'target', '.venv', 'venv', '__pycache__', '.next', '.cache', '*.gguf', '*.safetensors'];

const LOCK = 'index.lock';

/** Holds the folder that the copies are from. */
const PLACE = 'place';
function placeOf(store: string): string | undefined {
  try {
    return readFileSync(path.join(store, PLACE), 'utf8');
  } catch {
    return undefined; // no copies yet
  }
}

/** Whether a folder is small enough to keep copies of. Stops counting as soon as it is not. */
async function isSmallEnough(folder: string): Promise<boolean> {
  let files = 0;
  let bytes = 0;
  const waiting = [folder];
  for (let dir = waiting.pop(); dir !== undefined; dir = waiting.pop()) {
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (SKIPPED.includes(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) waiting.push(full);
      else if (entry.isFile()) bytes += await stat(full).then((s) => s.size, () => 0);
      if (++files > MAX_FILES || bytes > MAX_BYTES) return false;
    }
  }
  return true;
}

/**
 * Keeps copies of a mission's folder, so that the user can go back to before the agents' changes. Uses git with its data in
 * the app's own folder, so a git project of the user stays untouched. Files that the project ignores are not kept.
 */
export class UndoPoints {
  private readonly store: string;
  private canSave?: Promise<boolean>;
  /** Several agents may need a copy at the same moment, and git allows only one at a time. */
  private queue: Promise<unknown> = Promise.resolve();

  /** Agents can move to another folder during a mission. Every folder has copies of its own, so that they never get mixed up. */
  constructor(id: string, private readonly folder: string, base = path.join(DATA_DIR, 'undo')) {
    const first = path.join(base, id);
    const place = placeOf(first);
    this.store = place === undefined || place === path.resolve(folder) ? first : path.join(first, `at-${createHash('sha256').update(path.resolve(folder).toLowerCase()).digest('hex').slice(0, 12)}`);
  }

  /** Saves the folder if something changed. Returns false if this folder cannot be kept. */
  save(label: string): Promise<boolean> {
    const saved = this.queue.then(() => this.saveNow(label));
    this.queue = saved.catch(() => undefined);
    return saved;
  }

  /** Keeps copies of files and folders as they are now. Returns false if one cannot be kept, such as what the project ignores. */
  async keepCopies(files: string[]): Promise<boolean> {
    const names = files.map((file) => path.relative(this.folder, path.resolve(this.folder, file)).replaceAll('\\', '/')).filter((name) => name !== '' && existsSync(path.join(this.folder, name)));
    if (!files.every((file) => isInside(this.folder, path.resolve(this.folder, file)))) return false;
    if (names.length === 0) return true; // nothing is there yet
    if (!(await this.save(`Before replacing ${names[0] ?? ''}`))) return false;
    for (const name of names) {
      const place = `:(literal)${name}`;
      const isFolder = (await stat(path.join(this.folder, name))).isDirectory();
      // Files in a folder that are not kept would be lost.
      const isKept = isFolder ? (await this.git('ls-files', '--others', '--', place)) === '' : await this.git('ls-files', '--error-unmatch', '--', place).then(() => true, () => false);
      if (!isKept) return false;
    }
    return true;
  }

  private async saveNow(label: string): Promise<boolean> {
    this.canSave ??= this.prepare();
    if (!(await this.canSave)) return false;
    try {
      await this.git('add', '--all', '--', '.', ...SKIPPED.map((name) => `:(exclude,glob)**/${name}`));
    } catch (error) {
      // It was cut off after a minute. Without this, no later point could be saved either.
      await rm(path.join(this.store, LOCK), { force: true });
      throw error;
    }
    const isSame = await this.git('diff', '--cached', '--quiet', 'HEAD').then(() => true, () => false);
    if (!isSame) await this.git('commit', '--quiet', '--allow-empty', '--no-verify', '-m', label);
    return true;
  }

  /** The newest point. */
  async latest(): Promise<string> {
    return (await this.git('rev-parse', 'HEAD')).trim();
  }

  /** Files that changed since a point, whoever did it and in whatever way. */
  async changedSince(id: string): Promise<string[]> {
    return (await this.git('-c', 'core.quotePath=false', 'diff', '--name-only', '--diff-filter=d', id, 'HEAD')).split('\n').filter(Boolean);
  }

  /** Newest first. */
  async list(): Promise<UndoPoint[]> {
    const text = await this.git('log', '--format=%H%x09%cI%x09%s', '-n', '100').catch(() => '');
    return text.split('\n').filter(Boolean).map((line) => {
      const [id = '', time = '', ...label] = line.split('\t');
      return { id, time, label: label.join('\t') };
    });
  }

  /** Brings the folder back to a point. The state before is saved first, so this can be undone as well. */
  async restore(id: string): Promise<void> {
    if (!/^[0-9a-f]{40}$/.test(id)) throw new Error('That point does not exist');
    if (!(await this.save('Before going back'))) throw new Error('This folder has no saved points');
    const added = (await this.git('diff', '--name-only', '-z', '--no-renames', '--diff-filter=A', id, 'HEAD')).split('\0').filter(Boolean);
    await this.git('checkout', '--force', id, '--', '.').catch(async (error: unknown) => {
      // An empty folder has nothing to check out.
      if ((await this.git('ls-tree', '-r', '--name-only', id)).trim()) throw error;
    });
    for (const name of added) {
      const file = path.join(this.folder, name);
      if (isInside(this.folder, file)) await rm(file, { force: true });
    }
    await this.save('Went back');
  }

  private async prepare(): Promise<boolean> {
    const isWholePlace = [os.homedir(), path.parse(this.folder).root].some((place) => path.resolve(place) === path.resolve(this.folder));
    if (isWholePlace || !(await isSmallEnough(this.folder))) return false;
    if (await stat(path.join(this.store, 'HEAD')).then(() => true, () => false)) {
      // Left by a save that was cut off, such as by a crash. Nobody else uses this store, and with it nothing could ever be saved again.
      await rm(path.join(this.store, LOCK), { force: true });
      await this.leaveOut();
      if (placeOf(this.store) === undefined) await writeFile(path.join(this.store, PLACE), path.resolve(this.folder));
      return true;
    }
    try {
      await mkdir(this.store, { recursive: true });
      await run('git', ['init', '--quiet', '--bare', this.store], { windowsHide: true, timeout: TIMEOUT_MS });
      await writeFile(path.join(this.store, 'no-settings'), '');
      await writeFile(path.join(this.store, PLACE), path.resolve(this.folder));
      await this.leaveOut();
      await this.git('commit', '--quiet', '--allow-empty', '--no-verify', '-m', 'Empty');
      return true;
    } catch {
      await rm(this.store, { recursive: true, force: true });
      return false; // git is not installed
    }
  }

  /** Otherwise git walks through all of node_modules every time, which can take longer than it may. */
  private async leaveOut(): Promise<void> {
    await mkdir(path.join(this.store, 'info'), { recursive: true });
    await writeFile(path.join(this.store, 'info', 'exclude'), `${SKIPPED.join('\n')}\n`);
  }

  private async git(...args: string[]): Promise<string> {
    const fixed = ['core.bare=false', 'core.autocrlf=false', 'core.safecrlf=false', 'core.longpaths=true', 'core.hooksPath=/dev/null', 'core.fsmonitor=false', 'commit.gpgsign=false', 'user.name=Local AI Agent', 'user.email=agent@localhost', 'gc.auto=0'];
    // Settings of the user or of the folder must not run programs here.
    const env = { ...process.env, GIT_DIR: this.store, GIT_WORK_TREE: this.folder, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(this.store, 'no-settings'), GIT_TERMINAL_PROMPT: '0' };
    const { stdout } = await run('git', [...fixed.flatMap((c) => ['-c', c]), ...args], { cwd: this.folder, env, windowsHide: true, timeout: TIMEOUT_MS, maxBuffer: 50_000_000 });
    return stdout;
  }
}
