import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, rename, rm, statfs } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import type { Computer, PackId, SetupInfo, SetupPack, SuggestedModel } from '../../shared/types.js';
import { DATA_DIR, MODELS_DIR, ROOT, loadSettings, saveSettings } from '../config.js';
import { listFiles, lookUpFile, partsOf, type HubFile } from '../hub/huggingFace.js';
import { modelDownloads, type ModelDownloads } from '../hub/modelDownloads.js';
import { bestVersion, suggestModels, type Machine } from '../hub/suggest.js';
import { SYSTEM, SYSTEM_NAMES, programName } from '../platform.js';
import { readGraphics, readRam } from '../llama/hardware.js';
import { downloadReliably } from '../web/fetcher.js';
import { ENGINES, PACKS, llamaArchives, type Archive, type Engine, type ModelFile, type Pack } from './packs.js';

const run = promisify(execFile);
const GB = 1024 ** 3;
const RESERVE_GB = 2;
/** Windows' own version also unpacks .zip files, unlike the one that comes with Git. */
const TAR = SYSTEM === 'windows' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32\\tar.exe') : 'tar';
/** The app's own choices, largest first. The first one that fits this computer is preselected. */
const DEFAULTS: { repo: string; note: string; isSmall?: boolean }[] = [
  { repo: 'unsloth/Qwen4-35B-A3B-GGUF', note: 'The app is tuned for it. Best for long coding sessions.' },
  { repo: 'unsloth/Inkling-2-Mini-GGUF', note: 'Strong at code, and needs half the memory of Qwen 4.' },
  { repo: 'unsloth/Ornith-1.0-9B-GGUF', note: 'A small model made for coding.', isSmall: true },
  { repo: 'unsloth/Qwen3.5-4B-GGUF', note: 'For laptops with 8 GB of RAM. Good for questions and small scripts.', isSmall: true },
  { repo: 'unsloth/Qwen3.5-2B-GGUF', note: 'For laptops with 4 GB of RAM. Good for simple questions and short scripts.', isSmall: true },
  { repo: 'unsloth/Qwen3.5-0.8B-GGUF', note: 'The smallest. Quick, but makes many mistakes.', isSmall: true },
];
/** How many of them to offer. */
const MAX_DEFAULTS = 2;
const MAX_SUGGESTIONS = 6;

/** Reads what this computer has and remembers it. */
export async function readComputer(): Promise<Computer> {
  const graphics = await readGraphics();
  const computer: Computer = {
    system: SYSTEM_NAMES[SYSTEM],
    ...(graphics ? { gpu: graphics.name } : {}),
    ...(graphics?.isShared ? { isShared: true } : {}),
    gpuGb: Math.round(graphics?.gb ?? 0),
    ramGb: Math.round(readRam().totalGb),
    cpu: os.cpus()[0]?.model.trim() ?? 'Unknown processor',
  };
  const settings = loadSettings();
  if (JSON.stringify(settings.computer) !== JSON.stringify(computer)) saveSettings({ ...settings, computer });
  return computer;
}

const hasNvidia = ({ gpu, isShared }: Computer) => !!gpu && !isShared;

/** The ready-made engines are built on Ubuntu 24.04 and need its system library or a later one. */
const GLIBC = [2, 38] as const;

/** Whether a Linux system is too old for the ready-made engines. Other systems have no version here. */
export function isTooOld(version = (process.report.getReport() as { header?: { glibcVersionRuntime?: string } }).header?.glibcVersionRuntime): boolean {
  if (!version) return false;
  const [major = 0, minor = 0] = version.split('.').map(Number);
  return major < GLIBC[0] || (major === GLIBC[0] && minor < GLIBC[1]);
}

/** Why a feature cannot be downloaded on this computer, if so. */
function blockedPack({ engines, systems }: Pack, computer: Computer): SetupPack['blocked'] {
  if (systems && !systems.includes(SYSTEM)) return { reason: `Only on Windows so far`, url: ENGINES[engines[0]!].help };
  if (SYSTEM === 'linux' && isTooOld()) return { reason: 'The ready-made engine needs a newer Linux, such as Ubuntu 24.04. You can build it yourself', url: ENGINES[engines[0]!].help };
  const missing = engines.find((e) => !(e === 'llama' ? llamaArchives(hasNvidia(computer)) : (ENGINES[e] as Engine).archives));
  return missing && { reason: `${ENGINES[missing].name} has no ready-made version for ${computer.system} on this processor`, url: ENGINES[missing].help };
}

/** What this computer has, what is installed, and what can be added. */
export async function setupInfo(hasChatModel: boolean): Promise<SetupInfo> {
  const [computer, disk] = await Promise.all([readComputer(), statfs(ROOT)]);
  return {
    computer,
    freeGb: (disk.bavail * disk.bsize) / GB,
    needsModel: !hasChatModel,
    packs: Object.values(PACKS).map((pack) => {
      const { id, name, detail, sizeGb, gpuGb, licenses, isInstalled } = pack;
      const blocked = blockedPack(pack, computer);
      return { id, name, detail, sizeGb, licenses, ...(gpuGb ? { gpuGb } : {}), ...(blocked ? { blocked } : {}), isInstalled: isInstalled() };
    }),
  };
}

/** Looks for a good version of the defaults, and stops once enough of them fit. */
async function findDefaults(machine: Machine, signal?: AbortSignal): Promise<SuggestedModel[]> {
  const found: SuggestedModel[] = [];
  for (const { repo, note, isSmall } of DEFAULTS) {
    // Tries twice, because a short hiccup must not change which model is preselected.
    const files = await listFiles(repo, signal).catch(() => listFiles(repo, signal));
    const version = bestVersion({ id: repo, downloads: 0, createdAt: '', architecture: isSmall ? 'dense' : 'moe', usesTools: true }, files, machine);
    if (version) found.push({ ...version, note, ...(isSmall ? { isSmall } : {}) });
    if (found.length === MAX_DEFAULTS) break;
  }
  return found;
}

/** Chat models for this computer: the defaults that fit, then what Hugging Face offers for code, and one for finance. */
export async function recommendModels(machine: Machine, signal?: AbortSignal): Promise<SuggestedModel[]> {
  const answers = await Promise.allSettled([findDefaults(machine, signal), suggestModels('coding', machine, signal), suggestModels('finance', machine, signal)]);
  const lists: SuggestedModel[][] = answers.map((a) => (a.status === 'fulfilled' ? a.value : []));
  if (answers.some((a) => a.status === 'rejected' && (a.reason as { status?: number }).status === 429)) {
    throw new Error('Hugging Face got too many requests from this internet connection. Try again in five minutes.');
  }
  if (answers.every((a) => a.status === 'rejected')) throw new Error('Could not reach Hugging Face. Check the internet connection and try again.');
  if (lists.every((l) => l.length === 0)) throw new Error('No model that can use tools fits in the memory of this computer.');
  const [first = [], coding = [], finance = []] = lists;
  const forCode = [...first, ...coding.filter((c) => !first.some((f) => f.repo === c.repo))];
  return [...forCode.slice(0, MAX_SUGGESTIONS - 1), ...finance.slice(0, 1)];
}

const releaseSchema = z.object({
  assets: z.array(z.object({ name: z.string(), size: z.number(), digest: z.string().nullish(), browser_download_url: z.string() })),
});

/** The downloads for an engine, looked up first if the maker replaces them often. */
async function archivesOf(engine: Engine, signal: AbortSignal): Promise<Archive[]> {
  const { name, help } = engine;
  const archives = engine === ENGINES.llama ? llamaArchives(hasNvidia(await readComputer())) : engine.archives;
  if (!archives) throw new Error(`There is no ready-made ${name} for this computer. See ${help}`);
  if (Array.isArray(archives)) return archives;
  const { body } = await downloadReliably(`https://api.github.com/repos/${archives.repo}/releases/tags/${archives.tag}`, signal);
  const asset = releaseSchema.parse(JSON.parse(body)).assets.find((a) => a.name === archives.file);
  const sha256 = /^sha256:([0-9a-f]{64})$/.exec(asset?.digest ?? '')?.[1];
  if (!asset || !sha256) throw new Error(`Could not find ${name} on GitHub`);
  return [{ url: asset.browser_download_url, bytes: asset.size, sha256 }];
}

/** Unpacks archives into an engine's folder. The folder only appears once everything is in it. */
export async function unpackEngine({ folder, program, onlyProgram }: Pick<Engine, 'folder' | 'program' | 'onlyProgram'>, zips: string[]): Promise<void> {
  const unfinished = `${folder}.new`;
  const unpacked = `${folder}.unpacked`;
  await rm(unfinished, { recursive: true, force: true });
  await mkdir(unfinished, { recursive: true });
  try {
    for (const zip of zips) {
      await rm(unpacked, { recursive: true, force: true });
      await mkdir(unpacked, { recursive: true });
      await run(TAR, ['-xf', zip, '-C', unpacked], { windowsHide: true });
      const entries = (await readdir(unpacked, { recursive: true, withFileTypes: true })).filter((e) => e.isFile() || e.isSymbolicLink());
      // An archive without the program only holds libraries for it, in any folder.
      const home = entries.find((e) => e.name === program)?.parentPath;
      for (const entry of entries) {
        if (home && (entry.parentPath !== home || (onlyProgram && entry.name !== program))) continue;
        await rename(path.join(entry.parentPath, entry.name), path.join(unfinished, entry.name));
      }
    }
    if (!existsSync(path.join(unfinished, program))) throw new Error(`${program} is not in the download`);
    await rm(folder, { recursive: true, force: true });
    await rename(unfinished, folder);
  } finally {
    await Promise.all([unfinished, unpacked].map((dir) => rm(dir, { recursive: true, force: true })));
  }
}

export interface ChatModelChoice {
  repo: string;
  file: string;
}

/** Downloads everything that the chosen packs still need. Runs in the background and reports to the download status. */
export async function installPacks(ids: PackId[], model: ChatModelChoice | undefined, downloads: ModelDownloads = modelDownloads): Promise<void> {
  const packs = ids.map((id) => PACKS[id]);
  const engines = [...new Set(packs.flatMap((p) => p.engines))].map((id): Engine => ENGINES[id]).filter((e) => !e.isInstalled());
  const files = packs.flatMap((p) => p.files).filter((f) => !existsSync(f.convertTo ?? f.to));
  await downloads.run('install', 'Looking up the downloads', 0, async (status, signal) => {
    const [zips, sources, chatFiles] = await Promise.all([
      Promise.all(engines.map(async (engine) => ({ engine, archives: await archivesOf(engine, signal) }))),
      Promise.all(files.map(async (f) => ({ ...f, source: await lookUpFile(f.repo, f.path, signal) }))),
      model ? listFiles(model.repo, signal).then((all) => partsOf(all, model.file)) : [],
    ]);
    if (model && chatFiles.length === 0) throw new Error('That model is no longer on Hugging Face');
    const all: { bytes: number }[] = [...zips.flatMap((z) => z.archives), ...sources.map((s) => s.source), ...chatFiles];
    status.totalBytes = all.reduce((sum, f) => sum + f.bytes, 0);
    const disk = await statfs(ROOT);
    // Archives take their space twice while they are unpacked.
    const neededGb = (status.totalBytes + zips.flatMap((z) => z.archives).reduce((sum, a) => sum + 2 * a.bytes, 0)) / GB + RESERVE_GB;
    if ((disk.bavail * disk.bsize) / GB < neededGb) throw new Error(`This needs ${neededGb.toFixed(0)} GB of free space`);

    const temporary = path.join(DATA_DIR, 'downloads');
    try {
      for (const { engine, archives } of zips) {
        status.name = engine.name;
        const saved: string[] = [];
        for (const archive of archives) {
          const target = path.join(temporary, path.posix.basename(archive.url));
          await rm(target, { force: true });
          await mkdir(temporary, { recursive: true });
          await downloads.fetchFile({ ...archive, path: archive.url }, target, status, signal);
          saved.push(target);
        }
        await unpackEngine(engine, saved);
        await Promise.all(saved.map((zip) => rm(zip, { force: true })));
      }
    } finally {
      await rm(temporary, { recursive: true, force: true });
    }
    for (const { source, to, convertTo } of sources) await fetchModelFile(downloads, source, { to, convertTo }, status, signal);
    const folder = model && path.join(MODELS_DIR, path.posix.basename(model.repo));
    for (const part of chatFiles) await fetchModelFile(downloads, part, { to: path.join(folder!, path.posix.basename(part.path)) }, status, signal);
    status.name = 'Setup';
  });
}

/** Downloads one model file, and shrinks it if there is no small version to download. */
async function fetchModelFile(downloads: ModelDownloads, source: HubFile, { to, convertTo }: Pick<ModelFile, 'to' | 'convertTo'>, status: { name: string; receivedBytes: number }, signal: AbortSignal): Promise<void> {
  status.name = path.basename(convertTo ?? to);
  // Left by an earlier setup that was cancelled later on.
  if (existsSync(to)) status.receivedBytes += source.bytes;
  else {
    await mkdir(path.dirname(to), { recursive: true });
    await downloads.fetchFile(source, to, status, signal);
  }
  if (!convertTo) return;
  status.name = `Shrinking ${path.basename(convertTo)}`;
  const unfinished = convertTo.replace(/\.gguf$/, '.unfinished.gguf');
  try {
    await run(path.join(ENGINES.media.folder, programName('sd-cli')), ['-M', 'convert', '--diffusion-model', to, '--type', 'q8_0', '-o', unfinished], { windowsHide: true, signal, maxBuffer: 64 * 1024 * 1024 });
    await rename(unfinished, convertTo);
    await rm(to, { force: true });
  } finally {
    await rm(unfinished, { force: true });
  }
}
