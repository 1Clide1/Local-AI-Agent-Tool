import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { OpenPages } from '../src/server/openPages.js';
import { ENGINES, PACKS } from '../src/server/setup/packs.js';
import { unpackEngine } from '../src/server/setup/setup.js';

const TAR = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32\\tar.exe');

test('unpacks a program with the libraries it needs', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'setup-'));
  try {
    const zip = async (name: string, files: string[]) => {
      const source = path.join(dir, name);
      for (const file of files) {
        await mkdir(path.dirname(path.join(source, file)), { recursive: true });
        await writeFile(path.join(source, file), file);
      }
      execFileSync(TAR, ['-a', '-cf', path.join(dir, `${name}.zip`), '-C', source, '.']);
      return path.join(dir, `${name}.zip`);
    };
    const libraries = await zip('libraries', ['cuda.dll']);
    const program = await zip('program', ['build-1/bin/run.exe', 'build-1/bin/base.dll', 'build-1/readme.txt']);
    const folder = path.join(dir, 'engine/bin');
    await unpackEngine({ folder, program: 'run.exe' }, [libraries, program]);
    assert.deepEqual((await readdir(folder)).sort(), ['base.dll', 'cuda.dll', 'run.exe']);
    await unpackEngine({ folder, program: 'run.exe', onlyProgram: true }, [program]);
    assert.deepEqual(await readdir(folder), ['run.exe']);

    await assert.rejects(unpackEngine({ folder: path.join(dir, 'broken/bin'), program: 'missing.exe' }, [libraries]), /not in the download/);
    assert.ok(!existsSync(path.join(dir, 'broken/bin')), 'a broken engine never looks installed');
    assert.deepEqual(await readdir(path.join(dir, 'broken')), []);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('every pack names real engines and safe places', () => {
  for (const [id, pack] of Object.entries(PACKS)) {
    assert.equal(pack.id, id);
    assert.ok(pack.engines.every((e) => e in ENGINES));
    assert.ok(pack.files.every((f) => path.isAbsolute(f.to)));
  }
  for (const engine of Object.values(ENGINES)) {
    if (Array.isArray(engine.archives)) assert.ok(engine.archives.every((a) => /^https:\/\/github\.com\//.test(a.url) && /^[0-9a-f]{64}$/.test(a.sha256)));
  }
});

test('closing the app window stops the app, unless something still needs it', async () => {
  /** Lets time pass without waiting for it. `onWait` can open pages meanwhile. */
  const closeWindow = async (before: string[], onWait: (pages: OpenPages, now: number) => void = () => undefined, busyUntil = 0) => {
    let now = 0;
    let stoppedAt: number | undefined;
    const pages = new OpenPages(() => (stoppedAt = now), () => now < busyUntil, () => now, async (ms) => {
      now += ms;
      if (now > 600_000) throw new Error('still open');
      onWait(pages, now);
    });
    for (const page of ['app visible window', ...before]) pages.see(page);
    await pages.closed('app visible window').catch(() => undefined);
    return stoppedAt;
  };
  const isBetween = (value: number | undefined, from: number, to: number) => assert.ok(value !== undefined && value >= from && value <= to, String(value));

  isBetween(await closeWindow([]), 1_000, 5_000);
  assert.equal(await closeWindow([], (pages) => pages.see('new visible window')), undefined, 'a reload is not a close');
  assert.equal(await closeWindow([], (pages) => pages.see('other visible tab')), undefined, 'a browser tab still uses it');
  isBetween(await closeWindow(['crashed visible tab']), 10_000, 15_000);
  isBetween(await closeWindow(['crashed hidden tab']), 150_000, 155_000);
  isBetween(await closeWindow([], undefined, 60_000), 60_000, 65_000);

  let stops = 0;
  await new OpenPages(() => stops++, () => false, () => 0, async () => undefined).closed('a visible tab');
  assert.equal(stops, 0, 'closing a browser tab does nothing');
});
