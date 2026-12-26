import assert from 'node:assert/strict';
import { test } from 'node:test';
import { skillKind } from '../src/shared/skillKind.js';

test('tells which kind of model a skill is for', () => {
  const kind = (name: string, description: string, given?: string) => skillKind({ name, description, ...(given ? { kind: given } : {}) });
  assert.equal(kind('image-prompts', 'Write better prompts for AI image generation'), 'image');
  assert.equal(kind('portraits', 'Create cinematic portraits with Midjourney or Flux'), 'image');
  assert.equal(kind('video-prompting', 'Prompts for text-to-video models such as LTX'), 'video');
  assert.equal(kind('tdd', 'Test-driven development. Use when the user wants to build features'), 'text');
  // Programs that work with pictures are written by a text model.
  assert.equal(kind('resize', 'Resize images with a Python script'), 'text');
  assert.equal(kind('remotion', 'Create videos in React with code'), 'text');
  assert.equal(kind('pdf', 'Create PDF documents with pictures'), 'text');
  assert.equal(kind('anything', 'Create images', 'text'), 'text');
});
