import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, rename, rm, statfs } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { isLowSpec } from '../../shared/lowSpec.js';
import type { Computer, PackId, SetupInfo, SetupPack, SuggestedModel } from '../../shared/types.js';
import { DATA_DIR, MODELS_DIR, ROOT, loadSettings, saveSettings } from '../config.js';
import { latestRevision, listFiles, fileUrl, lookUpFile, pageOf, type HubFile } from '../hub/huggingFace.js';
import { modelLinks } from '../hub/modelLinks.js';
import { modelDownloads, modelIdOf, type ModelDownloads } from '../hub/modelDownloads.js';
import { bestFirst } from '../../shared/modelAdvice.js';
import type { Reliability } from '../../shared/reliability.js';
import { estimateTokens, speedFor, type Machine } from '../hub/speed.js';
import { measuredSpeed } from '../llama/speeds.js';
import { reliabilityOf, statistics } from '../statistics.js';
import { TESTED_SMALL, bestVersion, smallModels, suggestModels, tooLarge } from '../hub/suggest.js';
import { SYSTEM, SYSTEM_NAMES } from '../platform.js';
import { readGraphics, readRam } from '../llama/hardware.js';
import { HttpStatusError, downloadReliably } from '../web/fetcher.js';
import { ENGINES, PACKS, llamaArchives, type Archive, type Engine, type Pack } from './packs.js';

const run = promisify(execFile);
const GB = 1024 ** 3;
const RESERVE_GB = 2;
/** Windows' own version also unpacks .zip files, unlike the one that comes with Git. */
const TAR = SYSTEM === 'windows' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32\\tar.exe') : 'tar';
/** The app's own choices for computers with enough memory, best first. The first one that fits this computer is preselected. */
const DEFAULTS: { repo: string; architecture: string; context: number; note: string; only?: RegExp }[] = [
  { repo: 'unsloth/Qwen4-35B-A3B-GGUF', architecture: 'moe', context: 262_144, note: 'The best results, and what the app is tuned for. Slower, and needs most of the memory.' },
  { repo: 'unsloth/Qwen3.5-9B-GGUF', only: /-Q4_K_M\.gguf$/, architecture: 'qwen35', context: 262_144, note: 'Accurate and quick: it got every job of our tests right. Remembers less than Qwen 4.' },
  { repo: 'unsloth/Qwen3.5-4B-GGUF', only: /-Q4_K_M\.gguf$/, architecture: 'qwen35', context: 262_144, note: 'Quick, with a large context: about 95 tokens per second on an 8 GB card. Makes more mistakes on hard tasks.' },
  { repo: 'unsloth/Inkling-2-Mini-GGUF', architecture: 'inkling2_loop', context: 1_048_576, note: 'Strong at code, and needs half the memory of Qwen 4. The slowest of the three.' },
];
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

/** What this computer can run, with the user's choice about low-spec mode. */
export async function readMachine(): Promise<Computer & Machine> {
  const computer = await readComputer();
  return { ...computer, isLowSpec: isLowSpec(loadSettings()) };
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
  const { help } = ENGINES[engines[0] ?? 'llama'];
  if (systems && !systems.includes(SYSTEM)) return { reason: `Only on Windows so far`, url: help };
  if (SYSTEM === 'linux' && isTooOld()) return { reason: 'The ready-made engine needs a newer Linux, such as Ubuntu 24.04. You can build it yourself', url: help };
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
      const modelId = pack.files[0]?.repo;
      return { id, ...(modelId ? { modelId } : {}), name, detail, sizeGb, licenses, ...(gpuGb ? { gpuGb } : {}), ...(blocked ? { blocked } : {}), isInstalled: isInstalled() };
    }),
  };
}

/** The defaults that fit, with checked links. */
async function findDefaults(machine: Machine, signal?: AbortSignal): Promise<SuggestedModel[]> {
  const found = await Promise.all(DEFAULTS.map(async ({ repo, note, context, architecture, only }): Promise<SuggestedModel | undefined> => {
    const revision = await latestRevision(repo, signal);
    const model = { id: repo, revision, downloads: 0, createdAt: '', architecture, parameters: 0, topics: [], isUsable: true, context };
    const version = bestVersion(model, (await listFiles(repo, signal, revision)).filter((f) => !only || only.test(f.path)), machine);
    if (!version) return undefined;
    await modelLinks.resolve(repo, version.file, { signal, revision });
    return { ...version, note };
  }));
  return found.filter((m) => m !== undefined);
}

/** Three quick models with about 2 billion parameters, for laptops with little RAM and no graphics card. */
async function findSmall(machine: Machine, signal?: AbortSignal): Promise<SuggestedModel[]> {
  return (await smallModels(machine, signal)).map((model) => ({ ...model, note: TESTED_SMALL.get(model.repo) ?? 'Popular on Hugging Face. Not tested in this app yet.', isSmall: true }));
}

/** Models that were downloaded here before, also if they were deleted since. */
async function findKnown(machine: Machine, signal?: AbortSignal): Promise<SuggestedModel[]> {
  const found = await Promise.all(statistics.downloads().map(async ({ repo, file, bytes }): Promise<SuggestedModel | undefined> => {
    try {
      if (tooLarge(bytes, machine)) return undefined;
      await modelLinks.resolve(repo, file, { signal });
    } catch {
      return undefined; // no longer there
    }
    const tokensPerSecond = estimateTokens({ id: repo, parameters: 0 }, bytes, machine);
    return { repo, file, bytes, quantizedBy: repo.split('/')[0] ?? repo, page: pageOf(repo), tokensPerSecond, speed: speedFor(tokensPerSecond), parameters: 0, downloads: 0, uploaded: '', note: 'You had this model before.' };
  }));
  return found.filter((m) => m !== undefined);
}

/** What the app knows about a model from tests and from work on this computer. A measured speed is better than an estimate. */
function withFacts(model: SuggestedModel): SuggestedModel & { modelId: string; reliability: Reliability } {
  const modelId = modelIdOf(model.file), tokensPerSecond = measuredSpeed(modelId) ?? model.tokensPerSecond;
  return { ...model, modelId, tokensPerSecond, speed: speedFor(tokensPerSecond), reliability: reliabilityOf(modelId) };
}

/** Chat models for this computer, the best for it first: what the app and the user know already, then what Hugging Face offers for code and finance. */
export async function recommendModels(machine: Computer & Machine, signal?: AbortSignal): Promise<SuggestedModel[]> {
  const searches = machine.isLowSpec
    ? [findSmall(machine, signal), findKnown(machine, signal)]
    : [findDefaults(machine, signal), findKnown(machine, signal), suggestModels('coding', machine, signal), suggestModels('finance', machine, signal)];
  const answers = await Promise.allSettled(searches);
  if (answers.some((a) => a.status === 'rejected' && a.reason instanceof HttpStatusError && a.reason.status === 429)) {
    throw new Error('Hugging Face got too many requests from this internet connection. Try again in five minutes.');
  }
  const lists: SuggestedModel[][] = answers.map((a) => (a.status === 'fulfilled' ? a.value : []));
  if (lists.every((list) => list.length === 0) && answers.some((a) => a.status === 'rejected')) throw new Error('Could not reach Hugging Face. Check the internet connection and try again.');
  const [chosen = [], had = [], coding = [], finance = []] = lists;
  const own = [...new Map([...had, ...chosen].map((m) => [m.repo, m])).values()];
  // Without a graphics card, a middling computer has enough memory for larger models, but they would be slow.
  const known = own.length > 0 ? own : await findSmall(machine, signal);
  // On a weak computer, the order of the small models comes from a test of their own.
  const first = machine.isLowSpec ? known.map(withFacts) : bestFirst(known.map(withFacts), machine);
  const others = [...coding.slice(0, 2), ...finance.slice(0, 1)].filter((m) => !first.some(({ repo }) => repo === m.repo)).map(withFacts);
  const models = [...first.slice(0, MAX_SUGGESTIONS - others.length), ...others];
  if (models.length === 0) throw new Error('No model that can use tools fits in the memory of this computer.');
  return models;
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
export const installPacks = (ids: PackId[], model: ChatModelChoice | undefined, downloads?: ModelDownloads): Promise<void> => install(ids.map((id) => PACKS[id]), model, downloads);

/** The same for engines and files of any kind. */
export async function install(packs: Pick<Pack, 'engines' | 'files'>[], model: ChatModelChoice | undefined, downloads: ModelDownloads = modelDownloads, name = 'Setup'): Promise<void> {
  const engines = [...new Set(packs.flatMap((p) => p.engines))].map((id): Engine => ENGINES[id]).filter((e) => !e.isInstalled());
  const files = packs.flatMap((p) => p.files).filter((f) => !existsSync(f.to));
  await downloads.run('install', 'Looking up the downloads', 0, async (status, signal) => {
    const [zips, sources, chatFiles] = await Promise.all([
      Promise.all(engines.map(async (engine) => ({ engine, archives: await archivesOf(engine, signal) }))),
      Promise.all(files.map(async (f) => ({ ...f, source: f.known ? { path: f.path, bytes: f.known.bytes, sha256: f.known.sha256, url: fileUrl(f.repo, f.known.revision, f.path) } : await lookUpFile(f.repo, f.path, signal) }))),
      // Checked again right before the download, however new the saved link is.
      model ? modelLinks.resolve(model.repo, model.file, { signal, isStrict: true }) : [],
    ]);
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
    for (const { source, to } of sources) await fetchModelFile(downloads, source, to, status, signal);
    const folder = path.join(MODELS_DIR, model ? path.posix.basename(model.repo) : '');
    for (const part of chatFiles) await fetchModelFile(downloads, part, path.join(folder, path.posix.basename(part.path)), status, signal);
    status.name = name;
  });
}

/** Downloads one model file, unless an earlier setup that was cancelled later on already did. */
async function fetchModelFile(downloads: ModelDownloads, source: HubFile, to: string, status: { name: string; receivedBytes: number }, signal: AbortSignal): Promise<void> {
  status.name = path.basename(to);
  if (existsSync(to)) {
    status.receivedBytes += source.bytes;
    return;
  }
  await mkdir(path.dirname(to), { recursive: true });
  await downloads.fetchFile(source, to, status, signal);
}
