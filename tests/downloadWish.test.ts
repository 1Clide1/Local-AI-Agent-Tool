import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fitOf } from '../src/server/hub/askForModel.js';
import { downloadWish } from '../src/shared/downloadWish.js';

test('finds the name of the model that somebody wants', () => {
  for (const [text, name] of [
    ['download Qwen3.5 9B', 'Qwen3.5 9B'], ['I want to download the model Gemma 3 4B from hugging face', 'Gemma 3 4B'], ['can you download the image model Pony Diffusion V6 XL?', 'Pony Diffusion V6 XL'],
    ['Please install the video model FastWan 2.2 on my pc', 'FastWan 2.2'], ['download https://huggingface.co/off-grid-ai/pony-diffusion-v6-xl-GGUF', 'off-grid-ai/pony-diffusion-v6-xl-GGUF'],
    ['download unsloth/Qwen3.5-2B-GGUF', 'unsloth/Qwen3.5-2B-GGUF'], ['download llama 3.2 3b and tell me how much ram is left', 'llama 3.2 3b'], ['Download Ornith 1.5', 'Ornith 1.5'],
  ] as const) assert.equal(downloadWish(text), name, text);
});

test('other downloads and vague wishes go to the model', () => {
  for (const text of ['download this youtube video', 'download the npm package express', 'What is a good model?', 'download a good model for coding', 'download a better model', 'Write a script that can download Qwen models', 'get me a coffee', 'download the report from example.com'])
    assert.equal(downloadWish(text), undefined, text);
});

test('says whether a model fits and how much RAM stays free', () => {
  const pc = { gpuGb: 8, ramGb: 32 };
  assert.match(fitOf({ kind: 'text', model: { bytes: 2.7e9 } }, pc), /^fits on the graphics card, about 1[89] GB of 32 GB RAM stay free$/);
  assert.match(fitOf({ kind: 'text', model: { bytes: 32e9 } }, pc), /graphics card and the RAM.*close other programs/);
  assert.match(fitOf({ kind: 'image', model: { bytes: 9e9 } }, pc), /chat model pauses meanwhile, about 15 GB/);
  assert.match(fitOf({ kind: 'text', model: { bytes: 1.5e9 } }, { gpuGb: 0, ramGb: 8 }), /runs on the processor/);
});
