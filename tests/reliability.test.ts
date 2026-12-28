import assert from 'node:assert/strict';
import { test } from 'node:test';
import { takeOver } from '../src/server/agents/talk.js';
import { agentModel, betterModel, otherModel, canRunAgent, isTooWeak, mostHelpers } from '../src/shared/agents.js';
import { accuracyOf, chanceOf, provenIn } from '../src/shared/reliability.js';

const settings = { lowSpec: 'auto' as const, computer: { system: 'Windows', gpuGb: 8, ramGb: 32, cpu: '' }, agents: {} };
const model = (id: string, right: number, of: number, tokensPerSecond = 50, fitsGpu = false) => ({ id, sizeGb: 5, fitsGpu, defaultContext: 65536, speed: 'fast' as const, tokensPerSecond, reliability: { right, of }, canUseTools: true });

test('the agents get an accurate model that can lead the most sub-agents, and then the quickest', () => {
  const models = [model('alone', 30, 30, 45), model('team', 19, 20, 80, true), model('slower team', 20, 20, 60, true), model('careless team', 14, 20, 120, true)];
  assert.equal(agentModel(models, settings)?.id, 'team');
  const roomy = { ...model('more sub-agents', 19, 20, 50, true), defaultContext: 131_072 };
  assert.equal(agentModel([...models, roomy], settings)?.id, 'more sub-agents');
  // A few good results prove nothing yet.
  assert.equal(agentModel([model('alone', 30, 30, 45), model('new team', 3, 3, 90, true)], settings)?.id, 'alone');
  assert.deepEqual([mostHelpers(settings, model('team', 1, 1, 80, true)), mostHelpers(settings, model('alone', 1, 1))], [3, 0]);
});

test('a model that builds whole projects alone leads the agents, where the computer has room for it', () => {
  const project = { ...model('Qwen4-35B-A3B-UD-IQ4_XS', 10, 10, 26), sizeGb: 20 };
  const models = [model('team', 20, 20, 80, true), project];
  assert.equal(agentModel(models, settings)?.id, project.id);
  assert.equal(agentModel(models, { ...settings, agents: { model: 'team' } })?.id, 'team');
  assert.equal(agentModel(models, { ...settings, computer: { ...settings.computer, ramGb: 16 } })?.id, 'team');
});

test('without an accurate team, the model that did the right thing most often works alone', () => {
  const models = [model('quick', 14, 20, 90, true), model('careful', 20, 20, 45), model('unknown', 0, 0, 120)];
  assert.equal(agentModel(models, settings)?.id, 'careful');
  // The choice of the user still counts.
  assert.equal(agentModel([...models, model('fair', 17, 20)], { ...settings, agents: { model: 'fair' } })?.id, 'fair');
  // Equally good: sub-agents and speed decide.
  assert.equal(agentModel([model('alone', 20, 20, 45), model('team', 20, 20, 80, true)], settings)?.id, 'team');
});

test('a goal that got stuck goes to a model that is more reliable, if there is one', () => {
  const models = [model('quick', 14, 20), model('careful', 20, 20)];
  assert.deepEqual([betterModel(models, 'quick', settings)?.id, betterModel(models, 'careful', settings)], ['careful', undefined]);
  // A long conversation has to fit into it.
  assert.equal(betterModel(models, 'quick', settings, 10_000_000), undefined);
});

test('weak computers only have the Agents section if one agent runs well', () => {
  const weak = { lowSpec: 'auto' as const, computer: { system: 'Windows', gpuGb: 0, ramGb: 8, cpu: '' } };
  const small = { ...model('small', 19, 20, 18), sizeGb: 1.5 };
  assert.equal(canRunAgent([small], weak), true);
  assert.equal(canRunAgent([], weak), false);
  assert.equal(canRunAgent([{ ...small, speed: 'slow' as const }], weak), false);
  assert.equal(canRunAgent([{ ...small, reliability: { right: 2, of: 20 } }], weak), false);
  assert.equal(canRunAgent([{ ...small, sizeGb: 9 }], weak), false);
  // The main app always has it.
  assert.equal(canRunAgent([], settings), true);
});

test('the app never takes a model by itself that leaves too little RAM', () => {
  const heavy = { ...model('heavy', 40, 40, 45), sizeGb: 29.8 };
  assert.equal(agentModel([heavy, model('light', 9, 10, 80, true)], settings)?.id, 'light');
  assert.equal(betterModel([heavy, model('light', 9, 10, 80, true)], 'light', settings), undefined);
  // The choice of the user still counts, and so does the only model that there is.
  assert.equal(agentModel([heavy, model('light', 9, 10, 80, true)], { ...settings, agents: { model: 'heavy' } })?.id, 'heavy');
  assert.equal(agentModel([heavy], settings)?.id, 'heavy');
});

test('few tests prove little, and one mistake does not ruin a good record', () => {
  assert.ok(chanceOf({ right: 20, of: 20 }) > chanceOf({ right: 2, of: 2 }));
  assert.ok(chanceOf({ right: 29, of: 30 }) > chanceOf({ right: 14, of: 20 }));
  assert.ok(chanceOf({ right: 0, of: 0 }) < chanceOf({ right: 14, of: 20 }));
});

test('knows the results that were measured, whatever the file is called', () => {
  assert.ok(provenIn('Qwen4-35B-A3B-UD-IQ4_XS').of > 0);
  assert.deepEqual(provenIn('some-new-model'), { right: 0, of: 0 });
});

test('the colour says how accurate a model is, and only after enough tests', () => {
  const tone = (right: number, of: number) => accuracyOf({ right, of }).tone;
  assert.deepEqual([tone(0, 0), tone(3, 3), tone(10, 10), tone(19, 20), tone(9, 10), tone(7, 10)], ['unknown', 'unknown', 'good', 'good', 'fair', 'poor']);
  assert.match(accuracyOf({ right: 199, of: 200 }).text, /99%/); // never rounded up to 100
});

test('a model that cannot use tools never leads the agents', () => {
  const models = [{ ...model('talker', 30, 30), canUseTools: false }, model('worker', 9, 10)];
  assert.equal(agentModel(models, settings)?.id, 'worker');
  assert.equal(betterModel(models, 'worker', settings), undefined);
});

test('a model that failed the tests cannot be chosen for agents, but an untested one can', () => {
  assert.deepEqual([model('weak', 2, 10), model('new', 0, 0), model('good', 10, 10)].map(isTooWeak), [true, false, false]);
  assert.equal(isTooWeak({ ...model('talker', 0, 0), canUseTools: false }), true);
  const models = [model('weak', 2, 10, 130, true), model('good', 10, 10)];
  assert.equal(agentModel(models, { ...settings, agents: { model: 'weak' } })?.id, 'good');
});

test('a weak computer never loads a model for agents that is too large or too slow for it', () => {
  const weak = { ...settings, lowSpec: 'auto' as const, computer: { ...settings.computer, gpuGb: 0, ramGb: 8 } };
  const huge = { ...model('Qwen4-35B-A3B-UD-IQ4_XS', 40, 40, 45), sizeGb: 29.8 };
  const slow = { ...model('slow', 20, 20, 8), sizeGb: 2.6, speed: 'slow' as const };
  const small = { ...model('small', 9, 10, 20), sizeGb: 1.3, speed: 'medium' as const };
  assert.equal(agentModel([huge, slow], weak), undefined);
  assert.equal(agentModel([huge, slow], { ...weak, agents: { model: huge.id } }), undefined, 'also if it was chosen on another computer');
  assert.equal(agentModel([huge, slow, small], weak)?.id, 'small');
  assert.equal(betterModel([huge, small], 'small', weak), undefined);
});

test('a goal that one model cannot reach goes to every other accurate one once, and then to the user', () => {
  const project = { ...model('Qwen4-35B-A3B-UD-IQ4_XS', 10, 10, 26), sizeGb: 29.8 };
  const models = [project, { ...model('nine', 10, 10, 50, true), sizeGb: 6 }, model('four', 19, 20, 90, true), model('careless', 7, 10, 90, true), model('new', 1, 1, 90, true)];
  const next = (tried: string[], of = models) => otherModel(of, tried, settings)?.id;
  assert.deepEqual([next(['four']), next([project.id]), next([project.id, 'nine'])], [project.id, 'nine', 'four']);
  assert.equal(next([project.id, 'nine', 'four']), undefined);
  // Neither one that often gets it wrong, nor one that nobody knows.
  assert.equal(next([project.id], [project, model('careless', 7, 10), model('new', 1, 1)]), undefined);
});

test('a model that takes over hears why, what was done last, and which files are there already', () => {
  const call = (name: string, input: Record<string, unknown>, isError = false) => ({ type: 'tool' as const, call: { id: name, name, input, result: 'ok', isError } });
  const text = takeOver('It went in circles.', [{ role: 'assistant', parts: [call('Write', { file_path: 'C:/app/server.ts' }), call('Write', { file_path: 'C:/app/broken.ts' }, true), call('Bash', { command: 'npm test' }, true)] }]);
  assert.match(text, /It went in circles[\s\S]*C:\/app\/server\.ts \(written\)[\s\S]*npm test \(failed\)[\s\S]*Do not start from nothing/);
  assert.doesNotMatch(text, /broken\.ts \(written\)/);
});
