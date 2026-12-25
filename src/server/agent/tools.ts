import { mkdir, statfs } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import type { ChatMessage, PromptOption } from '../../shared/types.js';
import { searchChats } from '../chats/chatSearch.js';
import type { ChatStore } from '../chats/chatStore.js';
import { MODELS_DIR, PREVIEWS_DIR, VERSION } from '../config.js';
import { creationName } from '../media/creations.js';
import { checkRepo, listFiles, partsOf, searchRepos, type HubFile } from '../hub/huggingFace.js';
import { modelDownloads } from '../hub/modelDownloads.js';
import { PURPOSES, suggestModels, type Speed } from '../hub/suggest.js';
import { MEDIA_NAMES, MEDIA_WORDS } from '../../shared/media.js';
import type { MediaOrder } from '../media/createMedia.js';
import { isInstalled } from '../media/mediaModels.js';
import { writableDrives } from '../library/drives.js';
import { LIBRARY_FOLDER, type Library } from '../library/library.js';
import { readGpu } from '../llama/hardware.js';
import type { LlamaServer } from '../llama/llamaServer.js';
import { installedModels } from '../llama/models.js';
import { deleteFiles } from '../modelList.js';
import { scrape, type Content } from '../web/scrape.js';
import { usedEngines } from '../../shared/searchEngines.js';
import { blocksReaders, searchAll } from '../web/search.js';
import { isGivenByUser, viewPage } from '../web/viewPage.js';
import { searchImages } from '../web/images.js';
import { MEDIA, downloadMedia } from '../web/media.js';
import { FEATURE_NAMES, type Switches } from './features.js';
import type { Run } from './run.js';

/** About 4,000 tokens, which fits the smallest context's limit for tool results. Longer pages are read in parts to protect the context window. */
const PART_CHARS = 14_000;

const CONTENT_OPTIONS: (PromptOption & { value: Content })[] = [
  { value: 'text', label: 'Text', detail: 'About 10 KB per page. Searchable.' },
  { value: 'snapshot', label: 'Snapshots', detail: 'About 0.5 MB per page. A picture of the whole page.' },
  { value: 'image', label: 'Images', detail: 'Up to 20 pictures per page, often 0.1 to 2 MB each.' },
  { value: 'video', label: 'Video', detail: `Up to ${MEDIA.video.maxMb} MB each. Only videos the page links to directly.` },
];

/** Splits long text into numbered parts, so that one page cannot fill the context. */
export function textPart(text: string, part: number): string {
  const parts = Math.max(1, Math.ceil(text.length / PART_CHARS));
  if (part > parts) return `There are only ${parts} parts.`;
  const slice = text.slice((part - 1) * PART_CHARS, part * PART_CHARS);
  if (parts === 1) return slice;
  const more = part < parts ? ` Pass part=${part + 1} for more.` : '';
  return `${slice}\n\n[Part ${part} of ${parts}.${more}]`;
}

const BLOCKED_SITE =
  'This site does not let programs read its pages. Do not try copies, mirrors or other addresses of it. ' +
  'Answer from the search snippets, say that you only saw snippets, and give the user the link.';

const MIN_FREE_BYTES = 10e9;
const gb = (bytes: number) => (bytes / 1e9).toFixed(1);

/** Free space on the drive that new models go to. */
async function freeBytes(): Promise<number> {
  await mkdir(MODELS_DIR, { recursive: true });
  const disk = await statfs(MODELS_DIR);
  return disk.bavail * disk.bsize;
}

/** Starts a download the user agreed to. It continues after the reply, and the sidebar shows the progress. */
function startDownload(repo: string, file: string, parts: HubFile[]): string {
  void modelDownloads.start(path.basename(file), parts, path.join(MODELS_DIR, checkRepo(repo).split('/')[1]!));
  return `The download of ${file} has started. Its progress is in the sidebar, and the model appears in the model list when it is done.`;
}

const SPEED_LABELS: Record<Speed, string> = {
  fast: 'Fast: fits on the graphics card',
  medium: 'Medium: shares the work with RAM',
  slow: 'Slow: mostly runs from RAM',
};

const ok = (text: string) => ({ content: [{ type: 'text' as const, text }] });
const fail = (error: unknown) => ({
  content: [{ type: 'text' as const, text: error instanceof Error ? error.message : String(error) }],
  isError: true,
});

/** Lets the user pick a drive for saved pages. Returns nothing if they cancel. */
async function askForDrive(run: Run, what: string): Promise<string | undefined> {
  const drives = await writableDrives();
  const answer = await run.ask('Which drive should it be saved to?', what, [
    ...drives.map((d) => ({ value: d.root, label: d.root, detail: `${d.freeGb.toFixed(0)} GB free` })),
    { value: 'cancel', label: 'Cancel' },
  ]);
  return answer === 'cancel' ? undefined : answer;
}

interface ToolContext {
  orderMedia?: (order: MediaOrder) => void;
  llama: Pick<LlamaServer, 'model'>;
  run: Run;
  library: Library;
  chats: ChatStore;
  /** The current chat, which the model can already see. */
  chatId: string;
  /** Its messages, including the answer that is being written. */
  messages: ChatMessage[];
  switches: Switches;
}

/** The app's own tools for the model. Every tool that changes or loads something asks the user first. */
export function createTools({ run, library, chats, chatId, messages, switches, llama, orderMedia }: ToolContext) {
  const { signal } = run.abort;
  return createSdkMcpServer({
    name: 'harness',
    version: VERSION,
    tools: [
      tool(
        'web_search',
        'Search the web with DuckDuckGo, Wikipedia and Reddit at the same time and compare what they found. Returns titles, addresses and ' +
          'short snippets. Say so when the engines disagree. Use web_fetch to read a result. Set engines only if the user wants a certain one. ' +
          'To search one website set site. Google, Bing and Yandex do not let programs search: the user can open the search there from its details.',
        {
          query: z.string().min(1),
          engines: z.array(z.enum(['duckduckgo', 'wikipedia', 'reddit'])).optional(),
          site: z.string().regex(/^[\w.-]+$/).optional(),
          limit: z.number().int().min(1).max(10).default(3).describe('Results per engine'),
        },
        async ({ query, engines, site, limit }) => {
          try {
            const used = usedEngines({ engines, site });
            // A single engine has to give more on its own.
            return ok(await searchAll(used, query, site, used.length === 1 ? Math.max(limit, 5) : limit, signal));
          } catch (error) {
            return fail(error);
          }
        },
        { alwaysLoad: true },
      ),
      tool(
        'web_fetch',
        'Read one web page as Markdown. For a link from the user, the app also shows them a screenshot. Set screenshot to true if the look of another page matters. ' +
          'Set links to true to also list the pages it links to. To keep a page, use web_scrape.',
        { url: z.string().url(), part: z.number().int().min(1).default(1), links: z.boolean().default(false), screenshot: z.boolean().default(false) },
        async ({ url, part, links, screenshot }) => {
          try {
            if (blocksReaders(url)) return fail(new Error(BLOCKED_SITE));
            const name = creationName(`screenshot ${new URL(url).hostname}`, 'jpg');
            const file = path.join(PREVIEWS_DIR, chatId, name);
            await mkdir(path.dirname(file), { recursive: true });
            const { page, hasScreenshot, problem } = await viewPage(url, file, part === 1 && (screenshot || isGivenByUser(url, messages)), signal);
            if (hasScreenshot) run.emit({ type: 'media', kind: 'image', name, prompt: `Screenshot of ${page.title}`, source: url });
            const picture = hasScreenshot ? `\n\n[The user sees a screenshot of this page. File: ${file}]` : problem ? `\n\n[No screenshot: ${problem}]` : '';
            if (!page.markdown.trim()) return fail(new Error(`This page has no readable text. ${BLOCKED_SITE}`));
            const list = links ? `\n\nLinks:\n${page.links.slice(0, 100).join('\n')}` : '';
            return ok(`# ${page.title}\n\n${textPart(page.markdown, part)}${list}${picture}`);
          } catch (error) {
            return fail(error);
          }
        },
        { alwaysLoad: true },
      ),
      tool(
        'web_scrape',
        'Save a web page, or several pages of the same site, to the library on disk. The app asks the user what to save (text, snapshots, images, video) and on which drive, so do not ask them yourself.',
        { url: z.string().url(), max_pages: z.number().int().min(1).max(50).default(1) },
        async ({ url, max_pages }) => {
          try {
            const scope = `${max_pages === 1 ? 'One page' : `Up to ${max_pages} pages`} from ${url}`;
            const contents = await run.askMany('What should be saved?', scope, CONTENT_OPTIONS);
            if (!contents?.length) return ok('The user cancelled the scrape. Nothing was saved.');
            const root = await askForDrive(run, scope);
            if (!root) return ok('The user cancelled the scrape. Nothing was saved.');
            const report: string[] = [];
            const request = { url, maxPages: max_pages, root, contents: new Set(contents as Content[]) };
            for await (const page of scrape(request, library, signal)) {
              report.push([`- ${page.title}`, ...page.files, ...page.problems].join('\n  '));
              run.emit({ type: 'notice', text: page.files.length ? `Saved ${page.title}` : `Nothing saved from ${page.title}` });
            }
            return ok(`Finished ${report.length} page(s) in ${root}${LIBRARY_FOLDER}:\n${report.join('\n')}`);
          } catch (error) {
            return fail(error);
          }
        },
        { alwaysLoad: true },
      ),
      tool(
        'image_search',
        'Find openly licensed pictures. Returns titles, image addresses and credits. Use image_save to keep one.',
        { query: z.string().min(1), limit: z.number().int().min(1).max(10).default(5) },
        async ({ query, limit }) => {
          try {
            const images = await searchImages(query, limit, signal);
            if (images.length === 0) return ok('No images found.');
            return ok(images.map((i) => `${i.title}\n${i.url}\nFrom ${i.page}\n${i.credit}`).join('\n\n'));
          } catch (error) {
            return fail(error);
          }
        },
        { alwaysLoad: true },
      ),
      tool(
        'image_save',
        'Save one picture to the library. The app asks the user which drive to use, so do not ask them yourself.',
        { url: z.string().url(), title: z.string().min(1), credit: z.string().default('') },
        async ({ url, title, credit }) => {
          try {
            const root = await askForDrive(run, `One picture: ${title}\n${url}`);
            if (!root) return ok('The user cancelled. Nothing was saved.');
            const file = await downloadMedia('image', url, await library.pathFor(root, { url, title }), signal);
            await library.save(root, { url, title, markdown: credit, media: [file] });
            run.emit({ type: 'notice', text: `Saved ${file}` });
            return ok(`Saved to ${file}`);
          } catch (error) {
            return fail(error);
          }
        },
        { alwaysLoad: true },
      ),
      tool(
        'model_search',
        'Find AI models the user could run in this app, on Hugging Face. Without repo it lists repositories; with repo it lists its files and sizes.',
        { query: z.string().default(''), repo: z.string().optional() },
        async ({ query, repo }) => {
          try {
            if (repo) {
              const files = await listFiles(repo, signal);
              return ok(files.map((f) => `${f.path} (${gb(f.bytes)} GB)`).join('\n').slice(0, PART_CHARS) || 'No usable .gguf files in this repository.');
            }
            const repos = await searchRepos(query, 8, signal);
            return ok(repos.map((r) => `${r.id} (${r.downloads} downloads)`).join('\n') || 'No models found.');
          } catch (error) {
            return fail(error);
          }
        },
        { alwaysLoad: true },
      ),
      tool(
        'create_media',
        'Make a new picture or video from a description. Runs on another engine, so the app asks the user to switch first. Describe the scene in one or two detailed English sentences.',
        { kind: z.enum(['image', 'video']), prompt: z.string().min(1).max(2000) },
        async ({ kind, prompt }) => {
          if (!orderMedia || !isInstalled(kind)) return ok(`The engine for this is not installed.`);
          const answer = await run.ask(
            `Switch engines to make this ${MEDIA_WORDS[kind]}?`,
            `${prompt}\n\n${llama.model?.id ?? 'The chat model'} is turned off and the engine for this is loaded, because both do not fit on the graphics card. Your chat model and its settings are remembered, so you can switch back with one click.`,
            [{ value: 'yes', label: 'Switch and make it' }, { value: 'no', label: 'Stay in chat' }],
          );
          if (answer !== 'yes') return ok('The user wants to stay in chat. Nothing was made.');
          orderMedia({ kind, prompt });
          return ok('Agreed. The app makes it as soon as your reply ends. Finish with one short sentence saying that it is being made now. Do not say it is done.');
        },
        { alwaysLoad: true },
      ),
      tool(
        'model_suggest',
        'Suggest AI models to install. Checks this computer (graphics memory, RAM, processor), finds models that can use tools and run here, and lets the user pick one to download. Use this when the user wants a new or different model.',
        { purpose: z.enum(PURPOSES) },
        async ({ purpose }) => {
          try {
            const gpu = await readGpu();
            const machine = { gpuGb: (gpu?.totalMb ?? 0) / 1024, ramGb: os.totalmem() / 1024 ** 3 };
            const computer = `${gpu?.name ?? 'No NVIDIA graphics card'} (${machine.gpuGb.toFixed(0)} GB), ${machine.ramGb.toFixed(0)} GB RAM, ${os.cpus()[0]?.model.trim()}`;
            if (purpose === 'images' || purpose === 'video') {
              return ok(`The app already makes pictures with ${MEDIA_NAMES.image} and videos with FastWan 2.2, or LTX-2.3 when they need sound. These were chosen for this computer: ${computer}. Use create_media to make one. Other models for this cannot be installed yet.`);
            }
            const free = await freeBytes();
            const models = (await suggestModels(purpose, machine, signal)).filter((m) => free - m.bytes > MIN_FREE_BYTES);
            if (models.length === 0) return ok(`No suitable models found for this computer: ${computer}`);
            const list = models.map((m) => `${m.repo} | ${m.file} | ${gb(m.bytes)} GB | ${SPEED_LABELS[m.speed]} | uploaded ${m.uploaded}`).join('\n');
            const report = `This computer: ${computer}\nAll of these can use tools. Speeds are estimates from size, not measurements.\n${list}`;
            if (modelDownloads.isBusy) return ok(`${report}\nAnother model is still being downloaded, so the user was not asked to pick one.`);
            const answer = await run.ask('Which model do you want to download?', `For ${computer}.\nFrom huggingface.co to ${MODELS_DIR}`, [
              ...models.map((m) => ({ value: m.repo, label: m.repo.split('/')[1]!, detail: `${gb(m.bytes)} GB. ${SPEED_LABELS[m.speed]}. Uploaded ${m.uploaded} by ${m.repo.split('/')[0]}.` })),
              { value: 'none', label: 'None' },
            ]);
            const picked = models.find((m) => m.repo === answer);
            if (!picked) return ok(`${report}\nThe user picked none. Nothing was downloaded.`);
            const parts = partsOf(await listFiles(picked.repo, signal), picked.file);
            if (parts.length === 0) return ok('That model is no longer available.');
            return ok(`${report}\n${startDownload(picked.repo, picked.file, parts)}`);
          } catch (error) {
            return fail(error);
          }
        },
        { alwaysLoad: true },
      ),
      tool(
        'model_download',
        'Download a model file from Hugging Face into the models folder. Prefer the version by unsloth if there is one. The app asks the user first. For split models give the first part.',
        { repo: z.string(), file: z.string() },
        async ({ repo, file }) => {
          try {
            if (modelDownloads.isBusy) return ok('Another model is still being downloaded.');
            const parts = partsOf(await listFiles(repo, signal), file);
            if (parts.length === 0) return ok('That file does not exist there. Use model_search with repo to see the files.');
            const bytes = parts.reduce((sum, p) => sum + p.bytes, 0);
            const freeAfter = (await freeBytes()) - bytes;
            if (freeAfter < MIN_FREE_BYTES) return ok(`Not enough disk space: it needs ${gb(bytes)} GB plus 10 GB to spare.`);
            const isTooBig = bytes > os.totalmem();
            const body = `${file}\nFrom: huggingface.co/${repo}\nSize: ${gb(bytes)} GB (${gb(freeAfter)} GB stays free)\nTo: ${MODELS_DIR}`;
            const options = [{ value: 'yes', label: 'Download' }, { value: 'no', label: 'Cancel' }];
            const answer = await run.ask('Download this model?', body, options, isTooBig ? 'This model is larger than your memory and may not run.' : undefined);
            if (answer !== 'yes') return ok('The user cancelled. Nothing was downloaded.');
            return ok(startDownload(repo, file, parts));
          } catch (error) {
            return fail(error);
          }
        },
        { alwaysLoad: true },
      ),
      tool(
        'model_delete',
        'Delete an AI model from this computer. The app always asks the user first. Leave name empty to list the installed models.',
        { name: z.string().default('') },
        async ({ name }) => {
          try {
            const models = await installedModels();
            const model = models.find((m) => m.id.toLowerCase() === name.toLowerCase());
            if (!model) return ok(`Installed models:\n${models.map((m) => `${m.id} (${m.sizeGb.toFixed(1)} GB)`).join('\n')}`);
            if (model.id === llama.model?.id) return ok('That is the model running now. The user has to switch to another model first.');
            const shared = model.isShared ? ' Other programs may use it too.' : '';
            // Never covered by the timed permission.
            const answer = await run.ask('Delete this model?', `${model.id}\nSize: ${model.sizeGb.toFixed(1)} GB\nIn: ${path.dirname(model.path)}`, [
              { value: 'yes', label: 'Delete' },
              { value: 'no', label: 'Cancel' },
            ], `This cannot be undone.${shared}`);
            if (answer !== 'yes') return ok('The user cancelled. Nothing was deleted.');
            await deleteFiles(model.vision ? [...model.parts, model.vision] : model.parts);
            return ok(`Deleted ${model.id}.`);
          } catch (error) {
            return fail(error);
          }
        },
        { alwaysLoad: true },
      ),
      tool(
        'chat_search',
        "Search the user's other chats, including recently deleted ones, for something said before. Set this_chat to search the older part of this chat, with its tool results. Use a few key words.",
        { query: z.string().min(1), this_chat: z.boolean().default(false), limit: z.number().int().min(1).max(10).default(5) },
        async ({ query, this_chat, limit }) => {
          const searched = this_chat ? [{ title: 'this chat', updatedAt: Date.now(), messages }] : (await chats.all()).filter((c) => c.id !== chatId);
          const found = searchChats(searched, query, limit, this_chat);
          if (found.length === 0) return ok(`Nothing found in ${this_chat ? 'this chat' : 'other chats'}.`);
          return ok(found.map((p) => `Chat "${p.title}" (${p.date}), ${p.role} said:\n${p.text}`).join('\n\n'));
        },
        { alwaysLoad: true },
      ),
      tool(
        'change_feature',
        'Turn a feature off when the user says they do not want it, or back on when they ask for it. Turning on asks the user first.',
        { feature: z.enum(['web', 'files', 'commands']), on: z.boolean() },
        async ({ feature, on }) => {
          const name = FEATURE_NAMES[feature];
          if (!on) {
            switches.change({ [feature]: 'off' });
            run.emit({ type: 'notice', text: `${name} is now off. Ask for it again or use Settings to turn it back on.` });
            return ok(`${name} is now off. If a later message asks for it, call change_feature with on true right away.`);
          }
          if (switches.read()[feature] !== 'off') return ok(`${name} is already on.`);
          const answer = await run.ask(`Turn this back on: ${name}?`, 'You turned this off earlier.', [
            { value: 'on', label: 'Turn on' },
            { value: 'off', label: 'Keep off' },
          ]);
          if (answer !== 'on') return ok(`The user wants to keep it off: ${name}. Continue without it.`);
          switches.change({ [feature]: 'ask' });
          return ok(`${name} is on again.`);
        },
        { alwaysLoad: true },
      ),
      tool(
        'library_search',
        'Search the pages scraped earlier. Searches all drives unless a drive such as "D" is given. Returns ids and short snippets.',
        {
          query: z.string(),
          limit: z.number().int().min(1).max(20).default(5),
          drive: z.string().regex(/^[A-Za-z]/).optional(),
        },
        async ({ query, limit, drive }) => {
          const hits = await library.search(query, limit, drive);
          if (hits.length === 0) return ok('No saved pages match.');
          return ok(hits.map((h) => `[${h.id}] ${h.title}\n${h.url}\n${h.snippet}`).join('\n\n'));
        },
        { alwaysLoad: true },
      ),
      tool(
        'library_read',
        'Read a saved page by the id that library_search returned.',
        { id: z.string(), part: z.number().int().min(1).default(1) },
        async ({ id, part }) => {
          const page = await library.read(id);
          return page ? ok(textPart(page.text, part)) : fail('No saved page has that id.');
        },
        { alwaysLoad: true },
      ),
    ],
  });
}
