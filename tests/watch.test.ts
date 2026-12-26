import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Watch, readValues } from '../src/server/agents/watch.js';

const card = (name: string, cap: string, section = 'New Pairs', change = '3%') => ({ id: `/coin/${name}`, section, text: `${name}\n${name} the coin\nMC\n${cap}\nV\n$5K\n${change}` });

test('reads numbers with their labels, sizes and signs', () => {
  assert.deepEqual(readValues('PEPE2 MC $12.5K V $1,200 -4.2% TX 17').map(({ label, amount, isPercent }) => [label, amount, isPercent]), [['MC', 12_500, false], ['V', 1_200, false], ['', -4.2, true], ['TX', 17, false]]);
  assert.equal(readValues('Price $1.2M')[0]?.amount, 1_200_000);
});

test('calculates who moved most, also when the order on the page changes', () => {
  const watch = new Watch();
  watch.add([card('AAA', '$10K'), card('BBB', '$200K'), card('CCC', '$1M', 'Migrated')]);
  watch.add([card('BBB', '$210K'), card('AAA', '$15K', 'New Pairs', '-9%'), card('DDD', '$1K')]);
  watch.add([card('CCC', '$0.9M', 'Migrated'), card('AAA', '$16K', 'New Pairs', '60%')]);
  const report = watch.report(60);
  assert.match(report, /Highest mover: AAA AAA the coin in New Pairs with \+60\.0%/);
  assert.match(report, /1\. AAA .*MC \$10K -> \$16K = \+60\.0% .*60%/);
  assert.match(report, /2\. BBB .*\+5\.0%/);
  assert.match(report, /3\. CCC .*\[Migrated\].*-10\.0%/);
  assert.match(report, /1 entries were only seen once/);
});

test('can follow another number, and says when there is nothing', () => {
  const watch = new Watch();
  watch.add([{ id: '1', section: '', text: 'X\nMC $1K\nV $10K' }]);
  watch.add([{ id: '1', section: '', text: 'X\nMC $1K\nV $30K' }]);
  assert.match(watch.report(10, 'V'), /V \$10K -> \$30K = \+200\.0%/);
  assert.match(watch.report(10), /Nothing went up/);
  assert.match(new Watch().report(5), /no list with numbers/);
});

test('knows who is rising fastest at the end, and looks at one list only', () => {
  let now = 0;
  const watch = new Watch(() => now);
  for (const [at, a, b] of [[0, 100, 100], [20, 150, 100], [40, 160, 120]] as const) {
    now = at * 1000;
    watch.add([card('AAA', `$${a}K`), card('BBB', `$${b}K`, 'Migrated')]);
  }
  const report = watch.report(40);
  assert.match(report, /Highest mover: AAA .*\+60\.0%/);
  assert.match(report, /Rising fastest right now: BBB .*\+20\.0% in the last 15 seconds/);
  assert.doesNotMatch(watch.report(40, '', 'migrated'), /AAA/);
  assert.doesNotMatch(watch.report(40, '', 'Migrated: BBB, CCC'), /AAA/);
  assert.match(watch.report(40, '', 'Something else'), /AAA[^]*BBB/);
  // The graphs show the same numbers.
  assert.deepEqual(watch.chart('http://x/', '', 'migrated'), { source: 'http://x/', label: 'MC', rows: [{ name: 'BBB', section: 'Migrated', points: [[0, 100_000], [20, 100_000], [40, 120_000]] }] });
});
