import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allowLaterInstructions, findTemplate } from '../src/server/llama/chatTemplate.js';
import { missingLibrary } from '../src/server/llama/llamaServer.js';

const STRICT = `{%- if message.role == "system" %}{%- if not loop.first %}{{- raise_exception('System message must be at the beginning.') }}{%- endif %}{%- elif message.role == "user" %}{{- '<|im_start|>user' }}{%- endif %}`;

function modelFile(template: string): Buffer {
  const text = Buffer.from(template);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(8, 0);
  head.writeBigUInt64LE(BigInt(text.length), 4);
  return Buffer.concat([Buffer.from('GGUF and a long word list'), Buffer.from('tokenizer.chat_template'), head, text, Buffer.from('the rest')]);
}

test('finds the template in a model file', () => {
  assert.equal(findTemplate(modelFile(STRICT)), STRICT);
  assert.equal(findTemplate(modelFile(STRICT).subarray(0, 90)), undefined, 'cut off');
  assert.equal(findTemplate(Buffer.from('GGUF')), undefined);
});

test('later instructions become a normal turn, and other templates stay as they are', () => {
  const corrected = allowLaterInstructions(STRICT);
  assert.ok(corrected?.includes(String.raw`{{- '<|im_start|>system\n' + content + '<|im_end|>\n' }}`));
  assert.ok(!corrected?.includes('raise_exception'));
  assert.equal(allowLaterInstructions("{{- '<|im_start|>' + message.role }}"), undefined);
});

test('a missing Linux library comes with the command that adds it', () => {
  const failure = (name: string) => `llama-server: error while loading shared libraries: ${name}: cannot open shared object file`;
  assert.match(missingLibrary(failure('libgomp.so.1')) ?? '', /sudo apt install libgomp1/);
  assert.match(missingLibrary(failure('libvulkan.so.1')) ?? '', /libvulkan\.so\.1/);
  assert.equal(missingLibrary('out of memory'), undefined);
});
