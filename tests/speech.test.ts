import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { logVoice } from '../src/server/speech/voiceLog.js';
import { cleanTranscript } from '../src/server/speech/whisper.js';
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
