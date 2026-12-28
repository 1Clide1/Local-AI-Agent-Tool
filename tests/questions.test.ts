import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askInstead, withQuestion } from '../src/server/agents/questions.js';

// Both texts come from a real session, in which a long job ended after three minutes for this.
const summary = 'I have a clear plan to rebuild it. However, I need to confirm one thing before I start.';
const explanation = 'The original shows 10 fixed stocks.\n\n**The question**: should I use the stocks that rise the most? Or keep the fixed list?\n\nI am ready. Shall I go ahead?';

test('a question does not end the work, because the goal may answer it, or the user with a click', () => {
  assert.match(askInstead({ summary, explanation }, { hasAsked: false, isRefused: false }) ?? '', /goal already answers[\s\S]*ask_user/);
  // The second time, the agent really cannot go on.
  assert.equal(askInstead({ summary, explanation }, { hasAsked: true, isRefused: false }), undefined);
  assert.equal(askInstead({ summary: 'The disk is full. I need 2 GB of space.' }, { hasAsked: false, isRefused: false }), undefined);
});

test('after a no of the user, only the user decides how it goes on', () => {
  assert.equal(askInstead({ summary: 'You did not allow me to delete the old files. What should I do?' }, { hasAsked: false, isRefused: true }), undefined);
});

test('the user sees the question itself, not only that there is one', () => {
  assert.equal(withQuestion(summary, explanation), `${summary}\n\nThe question: should I use the stocks that rise the most? Or keep the fixed list? Shall I go ahead?`);
  assert.equal(withQuestion('Which color do you want?', explanation), 'Which color do you want?');
  assert.equal(withQuestion('The disk is full.', undefined), 'The disk is full.');
});
