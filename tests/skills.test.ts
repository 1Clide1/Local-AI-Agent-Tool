import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { activeSkills, readHeader, skillSources } from '../src/server/agent/skills.js';
import { findSkills, parseRepoLink, pluginName, removeSkills } from '../src/server/hub/githubSkills.js';

test('understands links to a repository, a folder and a skill file', () => {
  assert.deepEqual(parseRepoLink('https://github.com/owner/my.skills'), { owner: 'owner', repo: 'my.skills', folder: '' });
  assert.deepEqual(parseRepoLink(' github.com/owner/repo.git '), { owner: 'owner', repo: 'repo', folder: '' });
  assert.deepEqual(parseRepoLink('https://github.com/o/r/tree/main/skills/pdf/'), { owner: 'o', repo: 'r', ref: 'main', folder: 'skills/pdf' });
  assert.deepEqual(parseRepoLink('https://github.com/o/r/blob/v1/skills/pdf/SKILL.md?plain=1'), { owner: 'o', repo: 'r', ref: 'v1', folder: 'skills/pdf' });
  for (const bad of ['https://gitlab.com/o/r', 'https://github.com/owner', 'https://github.com.evil.example/o/r', 'https://github.com/o/..', 'hello']) {
    assert.throws(() => parseRepoLink(bad), /not a link to a GitHub repository/, bad);
  }
});

test('finds skill folders and leaves unsafe or huge files out', () => {
  const files = [
    'README.md', 'skills/pdf/SKILL.md', 'skills/pdf/scripts/run.py', 'skills/pdf/../../evil.txt', 'skills/pdf/a\\b.txt',
    'other/pdf/SKILL.md', 'node_modules/x/SKILL.md', 'hooks/hooks.json',
  ].map((file) => ({ path: file, size: 10 }));
  files.push({ path: 'skills/pdf/movie.mp4', size: 5_000_000 });
  const all = findSkills(files, { repo: 'r', folder: '' });
  assert.deepEqual(all.map((s) => [s.folder, s.name]), [['skills/pdf', 'pdf'], ['other/pdf', 'pdf-2']]);
  assert.deepEqual(all[0]?.files.map((f) => f.path), ['skills/pdf/SKILL.md', 'skills/pdf/scripts/run.py']);
  assert.deepEqual(findSkills(files, { repo: 'r', folder: 'other/pdf' }).map((s) => s.folder), ['other/pdf']);
  assert.deepEqual(findSkills(files, { repo: 'r', folder: '' }, ['skills/pdf']).map((s) => s.folder), ['skills/pdf']);
  assert.equal(findSkills([{ path: 'SKILL.md', size: 1 }], { repo: 'one.skill', folder: '' })[0]?.name, 'one.skill');
});

test('tells repositories with the same name apart', () => {
  assert.equal(pluginName(parseRepoLink('github.com/Me/my.skills')), 'me-my-skills');
  assert.notEqual(pluginName(parseRepoLink('github.com/a/skills')), pluginName(parseRepoLink('github.com/b/skills')));
});

test('reads the header of a skill', () => {
  assert.deepEqual(readHeader('---\r\nname: "a: b"\r\ndescription: >\r\n  two\r\n  lines\r\n---\r\nname: not this'), { name: 'a: b', description: 'two lines' });
  assert.deepEqual(readHeader(String.raw`---
name: 'it''s'
description: "say \"hi\""
---`), { name: "it's", description: 'say "hi"' });
  assert.deepEqual(readHeader('no header'), {});
});

test('gives the model only the skills that are on', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'skills-'));
  try {
    const add = async (name: string, header: string) => {
      await mkdir(path.join(dir, 'me--mine/skills', name), { recursive: true });
      await writeFile(path.join(dir, 'me--mine/skills', name, 'SKILL.md'), `---\n${header}\n---\ntext`);
    };
    await add('one', 'name: one\ndescription: First');
    await add('two', 'name: two');
    await add('manual', 'name: manual\ndisable-model-invocation: true');
    await mkdir(path.join(dir, 'me--mine/.claude-plugin'));
    await writeFile(path.join(dir, 'me--mine/.claude-plugin/plugin.json'), '{"name":"mine"}');
    await writeFile(path.join(dir, 'me--mine/source.json'), '{"url":"https://github.com/me/mine"}');

    const sources = skillSources(dir).filter((s) => s.id === 'me--mine');
    assert.equal(sources[0]?.url, 'https://github.com/me/mine');
    assert.deepEqual(sources[0]?.skills.map((s) => s.id), ['mine:one', 'mine:two']);
    assert.deepEqual(activeSkills({ isOn: true, off: ['mine:two'] }, ['text'], sources), { ids: ['mine:one'], folders: [sources[0]?.path] });
    assert.deepEqual(activeSkills({ isOn: true, off: ['mine:one', 'mine:two'] }, ['text'], sources), { ids: [], folders: [] });
    assert.deepEqual(activeSkills({ isOn: false, off: [] }, ['text'], sources), { ids: [], folders: [] });

    await assert.rejects(removeSkills('../me--mine', dir), /Unknown/);
    await removeSkills('me--mine', dir);
    assert.deepEqual(skillSources(dir).filter((s) => s.id === 'me--mine'), []);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
