// Tries the one-click setup like a new user: starts the app, downloads the engine and a small model,
// waits until the model has started by itself, and asks it a question. Used by the automatic tests on GitHub.
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const URL = `http://localhost:${process.env.PORT ?? 4317}`;
const MODEL = { repo: 'unsloth/Qwen3.5-0.8B-GGUF', file: 'Qwen3.5-0.8B-Q4_K_M.gguf' };
const HEADERS = { 'x-harness': '1', 'content-type': 'application/json' };
const MINUTE = 60_000;

const call = (method, address, body) => fetch(URL + address, { method, headers: HEADERS, body: body && JSON.stringify(body) });
const read = async (address) => (await call('GET', address)).json();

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
    const { download } = await read('/api/status');
    if (download?.state === 'error') throw new Error(`Setup failed: ${download.error}`);
    return download?.state === 'done';
  }, 15 * MINUTE);
  console.log('The downloads are complete.');
  await waitFor('the model', async () => {
    const { model } = await read('/api/status');
    if (model.state === 'error') throw new Error(`The model did not start: ${model.detail}`);
    return model.state === 'ready';
  }, 8 * MINUTE);
  console.log('The model started by itself.');

  const { id } = await (await call('POST', '/api/chats', {})).json();
  await (await call('POST', `/api/chats/${id}/messages`, { text: 'What is 2 + 3? Answer with the number only.' })).text();
  const parts = (await read(`/api/chats/${id}`)).messages.at(-1).parts;
  const answer = parts.filter((p) => p.type === 'text').map((p) => p.text).join('');
  console.log('It answered:', answer || parts);
  if (!answer.trim()) throw new Error('The model gave no answer');
} catch (error) {
  failure = error;
}
await call('POST', '/api/shut-down').catch(() => undefined);
await Promise.race([new Promise((resolve) => app.once('exit', resolve)), new Promise((resolve) => setTimeout(resolve, 20_000))]);
app.kill();
if (failure) console.error(failure);
process.exit(failure ? 1 : 0);
