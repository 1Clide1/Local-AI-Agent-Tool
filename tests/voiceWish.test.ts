import assert from 'node:assert/strict';
import { test } from 'node:test';
import { voiceWish } from '../src/shared/voiceWish.js';

test('understands what somebody wants from the voice', () => {
  for (const text of ['I want a new voice', 'change your voice', 'Can I have a different voice?', 'switch the voice please', 'what other voices are there', 'give me another voice', 'new voice']) assert.deepEqual(voiceWish(text), { kind: 'pick' }, text);
  for (const [text, voice] of [['use the male voice', 'male'], ['I want a female voice', 'female'], ['switch to the robot voice', 'sam'], ['male voice', 'male'], ['talk like a man', 'male'], ['Use SAM as the voice', 'sam']] as const) assert.deepEqual(voiceWish(text), { kind: 'use', voice }, text);
  for (const text of ['turn off the voice', 'stop reading aloud', 'no voice please', 'turn the voice off', 'stop talking']) assert.deepEqual(voiceWish(text), { kind: 'off' }, text);
  for (const text of ['turn on the voice', 'speak to me']) assert.deepEqual(voiceWish(text), { kind: 'on' }, text);
});

test('work that only mentions a voice still goes to the model', () => {
  for (const text of ['Change this text to the passive voice', 'Build an app that can change my voice', 'What is a voice coil?', 'Write a story about a man with a new voice', 'Explain how voice assistants work', 'Tell me about Sam Altman', 'Is a male lion bigger?', 'read notes.txt', 'I like the new layout'])
    assert.equal(voiceWish(text), undefined, text);
});
