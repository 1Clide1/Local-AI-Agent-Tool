import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { ModelDownloads } from '../src/server/hub/modelDownloads.js';
import { MODELS_FOLDER, modelsDirAt } from '../src/server/modelFolders.js';
import { deleteFiles, planMove, storedModels } from '../src/server/modelList.js';
import { MODELS_DIR } from '../src/server/config.js';
import { rememberSource, sourceOf } from '../src/server/modelSources.js';
import { isInUse } from '../src/shared/types.js';

let dir: string;
let from: string;
let to: string;
const data = Buffer.alloc(9_000_000, 'model');
before(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'move-'));
  to = path.join(dir, 'new');
  await mkdir(to);
});
after(() => rm(dir, { recursive: true, force: true }));

const original = async (name: string) => {
  from = path.join(dir, name, 'model.gguf');
  await mkdir(path.dirname(from), { recursive: true });
  await writeFile(from, data);
  return { from, to: path.join(to, `${name}.gguf`), bytes: data.length };
};

test('moves a model and deletes the original last', async () => {
  const moves = new ModelDownloads();
  const file = await original('good');
  await moves.move('good', [file], async () => {
    assert.ok(existsSync(file.from) && existsSync(file.to), 'both exist until the copy is checked');
    await deleteFiles([file.from]);
  });
  assert.deepEqual([moves.status?.state, moves.status?.action, moves.status?.receivedBytes], ['done', 'move', 2 * data.length]);
  assert.ok(data.equals(await readFile(file.to)));
  assert.ok(!existsSync(path.dirname(file.from)), 'the empty folder goes too');
});

test('keeps the original when the move is cancelled or fails', async () => {
  const moves = new ModelDownloads();
  const file = await original('kept');
  const missing = { from: path.join(dir, 'missing.gguf'), to: path.join(to, 'missing.gguf'), bytes: 1 };
  const never = async () => assert.fail('must not finish');
  await moves.move('kept', [file, missing], never);
  assert.equal(moves.status?.state, 'error');

  const running = moves.move('kept', [file], never);
  moves.cancel();
  await running;
  assert.equal(moves.status?.state, 'cancelled');

  await writeFile(file.to, 'something else');
  await moves.move('kept', [file], never);
  assert.match(moves.status?.error ?? '', /already exists/);
  assert.equal(await readFile(file.to, 'utf8'), 'something else');

  assert.ok(data.equals(await readFile(file.from)));
  assert.deepEqual((await readdir(to)).filter((f) => f.endsWith('.part') || f.startsWith('missing')), []);
});

test('a model goes to a drive or into any folder, but not where it is already or where the system is', async () => {
  const file = await original('here');
  const [model] = storedModels([{ id: 'here', parts: [file.from], isShared: false, canUseTools: true }]);
  assert.equal(model?.id, 'chat:here');
  const place = path.join(dir, 'some where', 'My Models');
  const [move] = await planMove(model, place);
  assert.equal(move?.to, path.join(place, 'here', 'model.gguf'));
  await assert.rejects(planMove(model, path.dirname(file.from)), /already in/);
  // The same folder in other words: through a link, or with the short names of Windows.
  const link = path.join(dir, 'link to the models');
  await symlink(path.dirname(file.from), link, 'junction');
  await assert.rejects(planMove(model, link), /already in/);
  await assert.rejects(planMove(model, 'relative'), /whole path/);
  await assert.rejects(planMove(model, process.platform === 'win32' ? 'C:\\Windows\\Models' : '/usr/models'), /system/);
});

test('a drive alone means the folder Models on it', { skip: process.platform !== 'win32' && 'only Windows has drive letters' }, () => {
  assert.equal(modelsDirAt(path.parse(MODELS_DIR).root), MODELS_DIR);
  for (const drive of ['Q:', 'Q:\\']) assert.equal(modelsDirAt(drive), `Q:\\${MODELS_FOLDER}`);
  assert.equal(modelsDirAt('Q:\\AI\\big ones'), 'Q:\\AI\\big ones');
});

test('remembers from which ID a model came', () => {
  const file = path.join(dir, 'sources.json');
  assert.equal(sourceOf('Qwen3.5-4B-Q4_K_M', file), undefined);
  rememberSource('Qwen3.5-4B-Q4_K_M', 'unsloth/Qwen3.5-4B-GGUF', file);
  assert.equal(sourceOf('Qwen3.5-4B-Q4_K_M', file)?.repo, 'unsloth/Qwen3.5-4B-GGUF');
});

test('knows which models are in use', () => {
  const status = { engine: 'chat', model: { state: 'ready', id: 'a' } } as const;
  assert.equal(isInUse({ kind: 'chat', name: 'a' }, status), true);
  assert.equal(isInUse({ kind: 'chat', name: 'b' }, status), false);
  assert.equal(isInUse({ kind: 'image', name: 'x' }, status), false);
  assert.equal(isInUse({ kind: 'video', name: 'x' }, { engine: 'video', model: { state: 'starting' } }), true);
  assert.equal(isInUse({ kind: 'video', name: 'x' }, { engine: 'video', model: { state: 'stopped' } }), false);
});
