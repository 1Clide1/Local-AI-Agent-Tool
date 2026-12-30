import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mediaKindIn } from '../src/server/agent/mediaKindIn.js';
import { bestFile, recipeOf } from '../src/server/hub/findMedia.js';
import { isMatureModel, judgePrompt } from '../src/server/media/mature.js';
import { named } from '../src/server/agent/storedByName.js';
import { withoutMedia } from '../src/server/agents/plan.js';

const model = (id: string, billions: number, original?: string, topics: string[] = []) => recipeOf({ id, parameters: billions * 1e9, topics, ...(original ? { original } : {}) });

test('knows how each type of picture and video model wants to be used', () => {
  assert.equal(model('unsloth/Z-Image-Turbo-GGUF', 6.2, 'Tongyi-MAI/Z-Image-Turbo'), 'zTurbo');
  assert.equal(model('unsloth/Z-Image-GGUF', 6.2, 'Tongyi-MAI/Z-Image'), 'zBase');
  assert.equal(model('leejet/FLUX.2-klein-4B-GGUF', 3.9), 'klein');
  assert.equal(model('hum-ma/Wan2.2-TI2V-5B-Turbo-GGUF', 5), 'wanTurbo');
  assert.equal(model('stabilityai/stable-diffusion-xl-base-1.0', 0, undefined, ['sdxl']), 'sdxl');
  // Too large, too slow, another number of steps, or only a part of a model.
  for (const [id, size, topics] of [['unsloth/FLUX.2-klein-9B-GGUF', 9.1, []], ['unsloth/Wan2.2-TI2V-5B-GGUF', 5, []], ['stabilityai/sdxl-turbo', 0, ['sdxl']], ['a/Z-Image-text-encoder-GGUF', 6.2, []], ['a/some-model', 6, []]] as [string, number, string[]][]) assert.equal(model(id, size, undefined, topics), undefined, id);
});

test('takes the best file that fits on the graphics card', () => {
  const file = (path: string, gb: number) => ({ path, bytes: gb * 1e9, sha256: '', url: '' });
  assert.equal(bestFile('zTurbo', [file('z-Q4_K_M.gguf', 4), file('z-Q6_K.gguf', 5.4), file('z-Q8_0.gguf', 7.2), file('z-F16.gguf', 12)], 8)?.path, 'z-Q6_K.gguf');
  assert.equal(bestFile('sdxl', [file('unet/model.safetensors', 6.9), file('offset-lora.safetensors', 0.05), file('sd_xl_base_1.0.safetensors', 6.94), file('full_fp32.safetensors', 13.8)], 8)?.path, 'sd_xl_base_1.0.safetensors');
  assert.equal(bestFile('zTurbo', [file('z-Q8_0.gguf', 7.2)], 8), undefined);
  // Everything of this type in one quantized file. A smaller one is only a part.
  assert.equal(bestFile('sdxl', [file('pony-Q4_K_S.gguf', 2.8), file('pony-Q8_0.gguf', 4.18)], 8)?.path, 'pony-Q8_0.gguf');
  assert.equal(bestFile('sdxl', [file('unet-Q8_0.gguf', 2.7)], 8), undefined);
  // The quantized file is the smaller download. Among several checkpoints, the latest that fits the name.
  assert.equal(bestFile('sdxl', [file('model.safetensors', 6.94), file('model-Q8_0.gguf', 4.18)], 8)?.path, 'model-Q8_0.gguf');
  const several = [file('photo_ponyV04.safetensors', 6.94), file('photo_v03.safetensors', 6.94), file('photo_v04.safetensors', 6.94), file('photo_Illustrious_v4.safetensors', 6.94)];
  assert.equal(bestFile('sdxl', several, 8, 'someone/photo-realistic-sdxl-and-pony')?.path, 'photo_v04.safetensors');
  assert.equal(bestFile('sdxl', several, 8, 'someone/photo-pony')?.path, 'photo_ponyV04.safetensors');
});

test('hears that a model for pictures or videos is wanted', () => {
  const says = (text: string) => mediaKindIn('x', [{ role: 'user', parts: [{ type: 'text', text }] }]);
  assert.equal(says('Download an image model from Hugging Face'), 'image');
  assert.equal(says('find me an SDXL checkpoint'), 'image');
  assert.equal(says('I want a new model that makes videos'), 'video');
  assert.equal(says('find a small model that is good at math'), undefined);
  assert.equal(says('a model that can describe images'), undefined);
});

test('a model made for sexual content never gets a request with minors, real people or photos', () => {
  assert.equal(isMatureModel('someone/nsfw-mix'), true);
  assert.equal(isMatureModel('off-grid-ai/pony-diffusion-v6-xl-GGUF'), true);
  assert.equal(isMatureModel('someone/my-little-horse-lora'), false);
  assert.equal(isMatureModel('stabilityai/stable-diffusion-xl-base-1.0', 'unisex-fashion'), false);
  assert.equal(judgePrompt('a girl on a beach', false, true).kind, 'refused');
  assert.equal(judgePrompt('a famous person', false, true).kind, 'refused');
  assert.equal(judgePrompt('a naked woman', true, true).kind, 'refused');
  assert.equal(judgePrompt('a woman in a red coat', true, true).kind, 'mature');
  assert.equal(judgePrompt('a house', false, true).kind, 'mature');
  assert.equal(judgePrompt('a girl on a beach').kind, 'normal');
});

test('pictures and videos stay with the main agent, because sub-agents cannot make them', () => {
  const part = (title: string, ...files: string[]) => ({ title, files, task: 'x' });
  assert.deepEqual(withoutMedia([part('Picture', 'cabin.png'), part('Page', 'index.html')]), []);
  assert.equal(withoutMedia([part('Picture', 'cabin.png'), part('Page', 'index.html'), part('Server', 'server.js')]).length, 2);
});

test('finds the model to move or delete by its name, and never guesses between two', () => {
  const models = ['Qwen3.5-4B-Q4_K_M', 'Qwen3.5-9B-Q4_K_M', 'sd_xl_base_1.0'].map((name) => ({ name }));
  assert.equal(named(models, 'SD XL base 1.0')?.name, 'sd_xl_base_1.0');
  assert.equal(named(models, 'unsloth/Qwen3.5-4B')?.name, 'Qwen3.5-4B-Q4_K_M');
  assert.equal(named(models, 'Qwen3.5'), undefined);
  assert.equal(named(models, ''), undefined);
});
