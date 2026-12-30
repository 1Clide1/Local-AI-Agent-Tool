import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { strayPlace } from '../src/server/agents/stray.js';

// Not inside this project, whose own folder can have spaces in its name.
const folder = path.resolve('/work/shop');
const run = (command: string) => strayPlace('Bash', { command }, folder);

test('notices when an agent is about to work outside of the chosen folder', () => {
  const next = path.resolve('/work/web').replaceAll('\\', '/');
  assert.equal(run(`mkdir -p "${next}"`), next);
  assert.equal(run(`npm run build && cd "${next}" && npm test`), next);
  assert.equal(run('cd .. && mkdir web'), '..');
  assert.equal(run(`npm install --prefix ${next}`), next);
  assert.equal(run(`echo hi > ${next}/a.txt`), `${next}/a.txt`);
  assert.equal(strayPlace('Write', { file_path: `${next}/index.html` }, folder), `${next}/index.html`);
});

test('leaves everything inside of it alone', () => {
  const inside = folder.replaceAll('\\', '/');
  for (const command of ['npm run build 2>&1 | tail -20', `cd "${inside}/src" && ls`, 'mkdir -p src/public', 'node a.js > /dev/null', 'cp src/a.ts src/b.ts', 'type package.json 2>nul || cat package.json', `cat "${inside}/../other.txt"`]) assert.equal(run(command), undefined, command);
  assert.equal(strayPlace('Write', { file_path: path.join(folder, 'src/a.ts') }, folder), undefined);
  assert.equal(strayPlace('Read', { file_path: 'C:/other/a.txt' }, folder), undefined);
});
