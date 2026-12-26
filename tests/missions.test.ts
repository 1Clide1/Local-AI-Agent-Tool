import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readVerdict, runCheck } from '../src/server/agents/judge.js';
import { assertHarmless, pursue, type RoundResult } from '../src/server/agents/missions.js';
import type { Mission } from '../src/shared/agents.js';

const WORKED: RoundResult = { usedTools: true };
const TALKED: RoundResult = { usedTools: false };
const REACHED: RoundResult = { usedTools: true, report: { status: 'reached', summary: 'All tests pass' } };

/** Plays the given rounds. The last one repeats. */
async function play(rounds: RoundResult[], verdicts = [true], maxRounds = 20) {
  const mission: Mission = { goal: 'Build a clock', state: 'paused', round: 0 };
  const prompts: string[] = [];
  let checks = 0;
  const outcome = await pursue(mission, 'start', {
    round: async (prompt) => {
      prompts.push(prompt);
      return rounds[Math.min(prompts.length, rounds.length) - 1] ?? WORKED;
    },
    verify: async () => {
      const reached = verdicts[Math.min(checks++, verdicts.length - 1)] ?? true;
      return { reached, missing: reached ? '' : 'the clock shows no seconds' };
    },
    maxRounds: () => maxRounds,
    onChange: async () => undefined,
  });
  return { mission, prompts, checks, outcome };
}

test('keeps working until the goal is reached, and reminds the agent of it', async () => {
  const { mission, prompts } = await play([WORKED, WORKED, REACHED]);
  assert.deepEqual([mission.state, mission.round, mission.note], ['done', 3, 'All tests pass']);
  assert.match(prompts[1] ?? '', /Build a clock/);
});

test('does not believe the agent without proof', async () => {
  const { mission, prompts, checks } = await play([REACHED], [false, true]);
  assert.deepEqual([mission.state, checks], ['done', 2]);
  assert.match(prompts[1] ?? '', /shows no seconds/);
});

test('asks the user when the second look keeps doubting, instead of doing the work again and again', async () => {
  const { mission, checks, outcome } = await play([REACHED], [false]);
  assert.deepEqual([mission.state, checks, outcome], ['needs-you', 2, 'stuck']); // a more reliable model may try
  assert.match(mission.note ?? '', /shows no seconds/);
});

test('an answer in words is enough for a question, but a promise is not', async () => {
  const answered = await play([{ usedTools: false, said: 'It is 4.' }]);
  assert.deepEqual([answered.mission.state, answered.mission.round, answered.mission.note], ['done', 1, 'It is 4.']);
  const promised = await play([{ usedTools: false, said: 'I will do it now.' }, REACHED], [false, true]);
  assert.deepEqual([promised.mission.state, promised.mission.round], ['done', 2]);
});

test('reads a verdict that was cut off at the end', () => {
  assert.deepEqual(readVerdict('{"reached": false, "missing": "the seconds, and the al'), { reached: false, missing: 'the seconds, and the al' });
  assert.deepEqual(readVerdict('{"reached":true,"missing":""}'), { reached: true, missing: '' });
  assert.throws(() => readVerdict('I think so'), /no clear answer/);
});

test('stops when only the user can help, or nothing moves on', async () => {
  const asks = await play([{ usedTools: true, report: { status: 'needs_user', summary: 'Which color?' } }]);
  assert.deepEqual([asks.mission.state, asks.mission.note], ['needs-you', 'Which color?']);
  const idle = await play([WORKED, TALKED]);
  assert.deepEqual([idle.mission.state, idle.mission.round], ['needs-you', 4]);
});

test('pauses after too many rounds or errors', async () => {
  assert.deepEqual((await play([WORKED], [true], 5)).mission.round, 5);
  const broken = await play([{ usedTools: false, error: 'out of memory' }]);
  assert.deepEqual([broken.mission.state, broken.mission.round], ['paused', 3]);
  assert.match(broken.mission.note ?? '', /out of memory/);
  assert.equal((await play([{ usedTools: true, error: 'x' }, { usedTools: true, error: 'x' }, REACHED])).mission.state, 'done');
});

test('runs the check command, and refuses harmful ones', async () => {
  const env = process.env as Record<string, string>;
  const { signal } = new AbortController();
  assert.deepEqual(await runCheck('node -e "console.log(1)"', process.cwd(), env, signal), { isGood: true, output: '1' });
  assert.equal((await runCheck('node -e "process.exit(2)"', process.cwd(), env, signal)).isGood, false);
  assert.throws(() => assertHarmless('rm -rf src'));
  assert.doesNotThrow(() => assertHarmless('npm test'));
  const stop = new AbortController();
  const started = Date.now();
  setTimeout(() => stop.abort(), 300);
  await runCheck('node -e "setTimeout(()=>{},20000)"', process.cwd(), env, stop.signal);
  assert.ok(Date.now() - started < 8000);
});

test('hands over to a stronger model when it takes too long', async () => {
  const mission: Mission = { goal: 'Build a clock', state: 'paused', round: 0 };
  const outcome = await pursue(mission, 'start', { round: async () => WORKED, verify: async () => ({ reached: true, missing: '' }), maxRounds: () => 20, isTooLong: () => mission.round >= 3, onChange: async () => undefined });
  assert.deepEqual([outcome, mission.round, mission.state], ['stuck', 3, 'paused']);
});

test('stops and answers when the model goes in circles', async () => {
  const { mission, outcome } = await play([{ usedTools: true, isCircling: true, error: 'the same step again' }]);
  assert.deepEqual([outcome, mission.state, mission.round], ['stuck', 'needs-you', 2]);
  assert.match(mission.note ?? '', /in circles/);
});
