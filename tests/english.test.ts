import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LOW_SPEC_AGENT, LOW_SPEC_CHAT } from '../src/server/agent/lowSpecPrompts.js';
import { helperPrompt, mainPrompt } from '../src/server/agents/prompts.js';
import { englishLocale, IN_ENGLISH } from '../src/shared/understanding.js';

test('every agent is told to write in English', () => {
  for (const prompt of [mainPrompt(0, true), mainPrompt(2, false), LOW_SPEC_CHAT, LOW_SPEC_AGENT, helperPrompt('research'), helperPrompt('code')]) assert.ok(prompt.includes(IN_ENGLISH));
});

test('dates have English words, whatever the browser prefers', () => {
  assert.deepEqual(['de-DE', 'en-GB', 'en'].map(englishLocale), ['en-US', 'en-GB', 'en']);
});
