import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { logVoice } from '../src/server/speech/voiceLog.js';
import { cleanTranscript } from '../src/server/speech/whisper.js';
import { SaidOnce, breathAfter, toSpeech } from '../src/shared/speech.js';
import { encodeWav, wavSeconds } from '../src/shared/wav.js';

test('writes a 16 kHz mono WAV file', () => {
  const wav = Buffer.from(encodeWav(new Float32Array([0, 1, -1, 2])));
  assert.equal(wav.toString('latin1', 0, 4) + wav.toString('latin1', 8, 12), 'RIFFWAVE');
  assert.equal(wav.readUInt32LE(4), wav.length - 8);
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt32LE(24), 16_000);
  assert.deepEqual([0, 1, 2, 3].map((i) => wav.readInt16LE(44 + i * 2)), [0, 32767, -32767, 32767]);
});

test('logs what was said, also when two recordings finish together', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'voice-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'log.json');
  const entry = (text: string) => ({ time: '', text, recordingSeconds: wavSeconds(44 + 32_000), processingSeconds: 0 });
  await Promise.all([logVoice(file, entry('one')), logVoice(file, entry('two'))]);
  const saved = JSON.parse(await readFile(file, 'utf8')) as ReturnType<typeof entry>[];
  assert.deepEqual(saved.map((e) => e.text), ['one', 'two']);
  assert.equal(saved[0]?.recordingSeconds, 1);
});

test('drops descriptions of sounds from what was said', () => {
  assert.equal(cleanTranscript('\n [BLANK_AUDIO]\n'), '');
  assert.equal(cleanTranscript(' Open the file.\n (door closes) Then run it.\n'), 'Open the file. Then run it.');
});

test('says files, paths and signs like a person', () => {
  assert.equal(toSpeech('I am in C:\\Users\\me\\Documents\\my-shop now.'), 'I am in my-shop now.');
  assert.equal(toSpeech('Added **total.txt** (2 + 3 = 5).'), 'Added total dot txt, 2 plus 3 equals 5.');
  assert.equal(toSpeech('It rose 12% - e.g. in `price_list.csv`.'), 'It rose 12 percent, for example in price list dot csv.');
});

test('says a sentence that repeats only once, and pauses longer after a question', () => {
  const said = new SaidOnce();
  assert.deepEqual(['It is done.', 'It is done!', 'What next?', 'It is  DONE'].map((x) => said.isNew(x)), [true, false, true, false]);
  said.forget();
  assert.equal(said.isNew('It is done.'), true);
  assert.ok(breathAfter('What would you like next, my friend?') > breathAfter('The agents read the whole file.'));
});
