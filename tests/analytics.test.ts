import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { Analytics, RequestWatch } from '../src/server/analytics.js';
import { RequestRecorder } from '../src/server/requestRecorder.js';
import { countText, durationText, reusedShare, sumUp } from '../src/shared/analytics.js';
import { placeOf } from '../src/server/llama/place.js';
import { Statistics } from '../src/server/statistics.js';

let folder: string;
let statistics: Statistics;
let analytics: Analytics;
let now: Date;
beforeEach(() => {
  folder = mkdtempSync(path.join(os.tmpdir(), 'analytics-'));
  statistics = new Statistics(folder);
  now = new Date('2027-03-10T12:00:00');
  analytics = new Analytics(statistics, () => now);
});
afterEach(() => {
  statistics.close();
  rmSync(folder, { recursive: true, force: true });
});
const request = { modelId: 'Small-9B', section: 'chat' as const, firstSeconds: 2, seconds: 10, tokensPerSecond: 50, tokensRead: 100, tokensReused: 900, tokensWritten: 400, tools: 1, ending: 'done' as const };

test('keeps how long answers take, for each day, section and model', () => {
  analytics.addRequest(request);
  analytics.addRequest({ ...request, firstSeconds: 4, seconds: 20 });
  // A stopped answer says nothing about the time that one takes, but its tokens were read and written.
  analytics.addRequest({ ...request, seconds: 1, ending: 'stopped' });
  now = new Date('2027-03-11T09:00:00');
  analytics.addRequest({ ...request, section: 'agents', modelId: 'Large-35B', seconds: 600 });
  const { days, models } = analytics.report({ days: 30 });
  assert.deepEqual(days.map(({ day, section, requests, seconds }) => [day, section, requests, seconds]), [['2027-03-10', 'chat', 3, 15], ['2027-03-11', 'agents', 1, 600]]);
  assert.deepEqual([days[0]?.firstSeconds, days[0]?.tokensReused, days[0]?.tokensWritten], [3, 2700, 1200]);
  assert.deepEqual(models.map(({ modelId, section }) => [modelId, section]), [['Small-9B', 'chat'], ['Large-35B', 'agents']]);
});

test('shows only the section, the model and the time that the user chose', () => {
  analytics.addRequest(request);
  now = new Date('2027-04-20T09:00:00');
  analytics.addRequest({ ...request, section: 'agents' });
  analytics.addRequest({ ...request, modelId: 'Large-35B' });
  const count = (filter: Parameters<Analytics['report']>[0]) => analytics.report(filter).days.reduce((sum, { requests }) => sum + requests, 0);
  assert.deepEqual([count({ days: 7 }), count({ days: 365 }), count({ days: 365, section: 'chat' }), count({ days: 365, modelId: 'Small-9B' }), count({ days: 7, section: 'chat', modelId: 'Small-9B' })], [2, 3, 2, 2, 0]);
});

test('leaves out models that are not on this computer, and has them back later', () => {
  for (const modelId of ['Small-9B', 'Gone-7B']) {
    analytics.addRequest({ ...request, modelId });
    analytics.addCompression({ modelId, section: 'chat', before: 100, after: 10, seconds: 1 });
    analytics.addLoad({ modelId, seconds: 30, contextTokens: 65_536, ramGb: 5, ssdGb: 0, limitsPower: false });
  }
  const shown = (installed?: string[]) => {
    const { loads, models, compressions, days } = analytics.report({ days: 7, installed });
    return [loads, models, compressions].map((rows) => rows.map(({ modelId }) => modelId).toSorted().join()).concat(String(days[0]?.requests ?? 0));
  };
  assert.deepEqual(shown(['Small-9B']), ['Small-9B', 'Small-9B', 'Small-9B', '1']);
  assert.deepEqual(shown([]), ['', '', '', '0']);
  assert.deepEqual(shown(['Small-9B', 'Gone-7B']), ['Gone-7B,Small-9B', 'Gone-7B,Small-9B', 'Gone-7B,Small-9B', '2']);
});

test('keeps every compression and every start of a model, also after the app was closed', () => {
  analytics.addCompression({ modelId: 'Small-9B', section: 'agents', before: 79_494, after: 11_449, seconds: 586 });
  analytics.addLoad({ modelId: 'Small-9B', seconds: 34, contextTokens: 65_536, cardGb: 5.4, ramGb: 16.8, ssdGb: 11.1, limitsPower: true });
  analytics.addLoad({ modelId: 'Small-9B', seconds: 30, contextTokens: 65_536, ramGb: 5, ssdGb: 0, limitsPower: false });
  statistics.close();
  const again = new Statistics(folder);
  const { compressions, loads } = new Analytics(again, () => now).report({ days: 7 });
  again.close();
  assert.deepEqual(compressions.map(({ before, after, seconds, section }) => [before, after, seconds, section]), [[79_494, 11_449, 586, 'agents']]);
  assert.deepEqual(loads.map(({ seconds, cardGb, limitsPower }) => [seconds, cardGb, limitsPower]), [[30, undefined, false], [34, 5.4, true]]);
});

test('many readings of the load become few points, and old ones are deleted', () => {
  // Written together, because every change on its own waits for the drive.
  statistics.db.exec('BEGIN');
  for (let i = 0; i < 2_000; i++) {
    now = new Date(Date.parse('2027-03-10T00:00:00') + i * 30_000);
    analytics.addSample({ cardMemory: 70, cardBusy: i % 2 ? 100 : 0, ram: 80, processor: 40 });
  }
  statistics.db.exec('COMMIT');
  const { samples } = analytics.report({ days: 7 });
  assert.ok(samples.length > 50 && samples.length <= 300, `${samples.length}`);
  assert.deepEqual([samples[5]?.cardMemory, samples[5]?.ram], [70, 80]);
  // Half of the readings were 100 and half 0.
  assert.ok(Math.abs((samples[5]?.cardBusy ?? 0) - 50) < 10, `${samples[5]?.cardBusy}`);
  now = new Date('2027-09-10T00:00:00');
  analytics.addSample({ ram: 50, processor: 10 });
  assert.equal(analytics.report({ days: 365 }).samples.length, 1);
});

test('everything can be deleted, and the results of the models stay', () => {
  statistics.add({ modelId: 'Small-9B', sizeGb: 5.4, isRight: true, isCoding: true, rounds: 1, minutes: 3 });
  analytics.addRequest(request);
  analytics.clear();
  assert.deepEqual(analytics.report({ days: 365 }).days, []);
  assert.deepEqual(statistics.reliabilityOf('Small-9B'), { right: 1, of: 1 });
});

test('a broken database never stops an answer', (t) => {
  t.mock.method(console, 'warn', () => undefined);
  statistics.close();
  rmSync(folder, { recursive: true, force: true });
  const broken = new Analytics({ get db(): never { throw new Error('broken'); }, knows: () => undefined }, () => now);
  broken.addRequest(request);
  assert.deepEqual(broken.report({ days: 7 }).days, []);
});

test('follows an answer: the first sign, the time without questions to the user, and every step once', () => {
  let at = 1_000;
  const watch = new RequestWatch(() => at);
  at = 3_000;
  watch.see({ type: 'progress', text: 'Loading' });
  watch.see({ type: 'text', text: 'Hel' });
  at = 5_000;
  watch.see({ type: 'prompt', prompt: { id: 'a', title: '', body: '', options: [] } });
  at = 65_000;
  watch.see({ type: 'prompt_closed', id: 'a' });
  const step = { id: 'm1', read: 100, reused: 900, written: 50 };
  // The SDK tells the same step again for each of its parts.
  watch.see({ type: 'usage', contextUsed: 1_000, step });
  watch.see({ type: 'usage', contextUsed: 1_050, step: { ...step, written: 80 } });
  watch.see({ type: 'usage', contextUsed: 1_200, step: { id: 'm2', read: 20, reused: 1_000, written: 30 } });
  watch.see({ type: 'tool', call: { id: 't', name: 'Read', input: {} } });
  watch.hearSpeed(40);
  watch.hearSpeed(60);
  at = 71_000;
  assert.deepEqual(watch.end(false), { firstSeconds: 2, seconds: 10, tokensPerSecond: 50, tokensRead: 120, tokensReused: 1_900, tokensWritten: 110, tools: 1, ending: 'done' });
});

test('an answer that no model gave is not counted, and a fault is', () => {
  assert.equal(new RequestWatch(() => 0).end(false), undefined);
  const failed = new RequestWatch(() => 0);
  failed.see({ type: 'error', message: 'broken' });
  assert.equal(failed.end(false)?.ending, 'failed');
  const stopped = new RequestWatch(() => 0);
  stopped.see({ type: 'usage', contextUsed: 5, step: { id: 'a', read: 1, reused: 0, written: 1 } });
  assert.equal(stopped.end(true)?.ending, 'stopped');
});

test('reads from the log of the engine where a model lies', () => {
  const log = `common_moe_cache_fit: MoE cache arguments, 17168 MiB of experts in the CPU:
common_moe_cache_fit:   --moe-cache-mib        : 1709 (7114 free - 2053 model - 1011 context - 1028 compute - 1238 margin - 72, at most the 17501 MiB of host weights)`;
  const large = { sizeGb: 29.84, fitsGpu: false, hasGpu: true };
  assert.deepEqual(placeOf(log, large, { before: 400, after: 6_500 }), { cardGb: 6, ramGb: 16.8, ssdGb: 11.1 });
  assert.deepEqual(placeOf('', { sizeGb: 5.4, fitsGpu: true, hasGpu: true }, { before: 400, after: 6_400 }), { cardGb: 5.9, ramGb: 0, ssdGb: 0 });
  assert.deepEqual(placeOf('', { sizeGb: 2.5, fitsGpu: false, hasGpu: false }), { ramGb: 2.5, ssdGb: 0 });
  // Nothing in the log, so only the part that is known to stay in the RAM.
  assert.deepEqual(placeOf('', large, { before: 400, after: 6_500 }, 17.1), { cardGb: 6, ramGb: 17.1, ssdGb: 6.8 });
});

test('writes down a request with its section and model, and looks at the load only while it runs', async () => {
  const kept: unknown[] = [];
  let looks = 0;
  const recorder = new RequestRecorder({ addRequest: (r) => kept.push(['request', r.section, r.modelId, r.tokensWritten]), addCompression: (c) => kept.push(['compression', c.section, c.before, c.after]), addSample: () => looks++ },
    () => 'Small-9B', () => Promise.resolve({ ram: 1, processor: 1 }), 5);
  recorder.see({ type: 'compressed', before: 1, after: 1, seconds: 1 });
  recorder.end(false);
  assert.deepEqual(kept, [], 'nothing belongs to nobody');
  recorder.begin('agents');
  recorder.see({ type: 'usage', contextUsed: 10, step: { id: 'a', read: 5, reused: 0, written: 7 } });
  recorder.see({ type: 'compressed', before: 80_000, after: 11_000, seconds: 60 });
  while (looks === 0) await new Promise((resolve) => setTimeout(resolve, 5));
  recorder.end(false);
  const before = looks;
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(looks, before);
  recorder.end(false);
  assert.deepEqual(kept, [['compression', 'agents', 80_000, 11_000], ['request', 'agents', 'Small-9B', 7]]);
});

test('adds up days, where an average counts as often as there were requests', () => {
  const day = { section: 'chat' as const, tokensRead: 100, tokensReused: 850, tokensWritten: 50 };
  const all = sumUp([{ ...day, requests: 3, seconds: 10 }, { ...day, requests: 1, seconds: 30 }, { ...day, requests: 5 }]);
  assert.deepEqual([all.requests, all.seconds, all.firstSeconds, all.tokensReused, reusedShare(all)], [9, 15, undefined, 2_550, 85]);
  assert.equal(reusedShare(sumUp([])), 0);
  assert.deepEqual([0.42, 9.96, 75, 600, 9_000].map(durationText), ['0.4 s', '10 s', '75 s', '10 min', '2.5 h']);
  assert.deepEqual([950, 1_250, 79_494, 3_400_000].map(countText), ['950', '1.3K', '79K', '3.4M']);
});
