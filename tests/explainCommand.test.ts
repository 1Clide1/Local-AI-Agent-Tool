import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asksBack, commandIn, explainCommand } from '../src/shared/explainCommand.js';

test('says in plain words what a command does', () => {
  assert.match(explainCommand('pip install yt-dlp 2>&1 | tail -5').join(), /installs for Python: yt-dlp\. It stays/);
  assert.deepEqual(explainCommand('cd app && npm install && npm run build').length, 2);
  assert.match(explainCommand('rm -rf dist').join(), /Deletes: dist\. .*Recycle Bin/);
  assert.match(explainCommand('taskkill /PID 1234 /F').join(), /number 1234/);
  assert.deepEqual(explainCommand('some-unknown-tool --x'), []);
});

test('finds the command in a question', () => {
  assert.equal(commandIn('command: pip install yt-dlp\ntimeout: 120000\ndescription: Install it'), 'pip install yt-dlp');
  assert.equal(commandIn('file_path: C:\\a.txt'), undefined);
});

test('tells questions from answers', () => {
  for (const text of ['what does this command do?', 'What is yt-dlp', 'is this safe?', 'explain this', "I don't understand", 'why do you need that']) assert.equal(asksBack(text), true, text);
  for (const text of ['yes', 'no', 'allow once', 'use the folder Agents', 'go on']) assert.equal(asksBack(text), false, text);
});
