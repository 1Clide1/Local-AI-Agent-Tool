// Tries the one-click setup like a new user: starts the app, downloads the engine and a small model,
// waits until the model has started by itself, and asks it a question. Used by the automatic tests on GitHub.
// With a folder on the command line it also records a short demo there.
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PORT } from './port.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const URL = `http://localhost:${PORT}`;
/** What the setup recommends for a laptop with 4 GB of RAM. */
const MODEL = { repo: 'unsloth/Qwen3.5-2B-GGUF', file: 'Qwen3.5-2B-Q4_K_M.gguf' };
const HEADERS = { 'x-harness': '1', 'content-type': 'application/json' };
const MINUTE = 60_000;
const DEMO = process.argv[2];

const call = (method, address, body) => fetch(URL + address, { method, headers: HEADERS, body: body && JSON.stringify(body) });
const read = async (address) => (await call('GET', address)).json();
/** The page also just asks again if one of its questions gets lost. */
const readStatus = () => read('/api/status').catch(() => ({ model: {} }));

/** Asks again and again until the answer is something. */
async function waitFor(what, ask, limit) {
  const deadline = Date.now() + limit;
  while (Date.now() < deadline) {
    const answer = await ask();
    if (answer) return answer;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Gave up waiting for ${what}`);
}

/** Sends a message and waits for the end of the answer. Small models like to use tools for nothing, so every request is declined. */
async function ask(chatId, text) {
  const response = await call('POST', `/api/chats/${chatId}/messages`, { text });
  let unread = '';
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    const lines = (unread + chunk).split('\n');
    unread = lines.pop();
    for (const event of lines.filter(Boolean).map((line) => JSON.parse(line))) {
      if (event.type !== 'prompt') continue;
      console.log('It wanted to:', event.prompt.title);
      await call('POST', `/api/prompts/${event.prompt.id}`, { values: [event.prompt.options.at(-1).value] });
    }
  }
}

const build = spawnSync('npm', ['run', 'build'], { cwd: ROOT, shell: true, stdio: 'inherit' });
if (build.status !== 0) process.exit(1);
const app = spawn(process.execPath, ['dist/server/index.js'], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, NO_OPEN: '1' } });
let failure;
try {
  await waitFor('the app', () => call('GET', '/api/status').then((r) => r.ok, () => false), MINUTE);
  const { computer, packs } = await read('/api/setup');
  console.log('This computer:', computer);
  for (const pack of packs) console.log(`- ${pack.name}: ${pack.blocked?.reason ?? 'available'}`);
  console.log('Recommended:', (await read('/api/setup/models').catch(() => [])).map?.((m) => m.repo) ?? 'nothing');

  await call('POST', '/api/setup', { packs: ['chat'], model: MODEL });
  await waitFor('the downloads', async () => {
    const { download } = await readStatus();
    if (download?.state === 'error') throw new Error(`Setup failed: ${download.error}`);
    return download?.state === 'done';
  }, 15 * MINUTE);
  console.log('The downloads are complete.');
  await waitFor('the model', async () => {
    const { model } = await readStatus();
    if (model.state === 'error') throw new Error(`The model did not start: ${model.detail}`);
    return model.state === 'ready';
  }, 8 * MINUTE);
  console.log('The model started by itself.');

  const { id } = await (await call('POST', '/api/chats', {})).json();
  await ask(id, 'What is 2 + 3? Answer with the number only.');
  const parts = (await read(`/api/chats/${id}`)).messages.at(-1).parts;
  const answer = parts.filter((p) => p.type === 'text').map((p) => p.text).join('');
  console.log('It answered:', answer || parts);
  if (!answer.trim()) throw new Error('The model gave no answer');

  if (DEMO) {
    const { status } = spawnSync(process.execPath, [path.join(ROOT, 'scripts/record-demo.mjs'), path.resolve(DEMO), URL], { stdio: 'inherit' });
    if (status !== 0) throw new Error('The recording failed');
  }
} catch (error) {
  failure = error;
}
await call('POST', '/api/shut-down').catch(() => undefined);
await Promise.race([new Promise((resolve) => app.once('exit', resolve)), new Promise((resolve) => setTimeout(resolve, 20_000))]);
app.kill();
if (failure) console.error(failure);
process.exit(failure ? 1 : 0);
