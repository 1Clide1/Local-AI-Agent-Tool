import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import * as fc from 'fast-check';
import { formatBytes } from '../src/client/formatBytes.js';
import { keepInside } from '../src/client/keepInside.js';
import { scrollToMiddle } from '../src/client/menuScroll.js';
import { Snow } from '../src/client/snow.js';
import { isInside, judgeCommand } from '../src/server/agent/guardrails.js';
import { repeatsItself } from '../src/server/agent/repetition.js';
import { readHeader } from '../src/server/agent/skills.js';
import { safeParts } from '../src/server/agents/plan.js';
import { searchChats } from '../src/server/chats/chatSearch.js';
import { ChatStore } from '../src/server/chats/chatStore.js';
import { safeName } from '../src/server/chats/uploads.js';
import { HotCache } from '../src/server/library/hotCache.js';
import { textPdf } from '../src/server/longPdf.js';
import { hasPassedTests } from '../src/server/modelTest/jobs.js';
import { onlyInstalls } from '../src/server/modelTest/modelTest.js';
import { robotsAllows } from '../src/server/web/fetcher.js';
import { assertPublicUrl, isPrivateAddress } from '../src/server/web/guard.js';
import { countText, durationText, sumUp, type RequestSums } from '../src/shared/analytics.js';
import { groupChats } from '../src/shared/chatGroups.js';
import { hideKeys } from '../src/shared/keys.js';
import { SentenceReader, toSpeech } from '../src/shared/speech.js';
import { applyEvent, snapshot } from '../src/shared/transcript.js';
import { encodeWav, wavSeconds } from '../src/shared/wav.js';
import type { ChatMessage, RunEvent } from '../src/shared/types.js';

/**
 * Rules that have to hold for every input, tried with many random ones. When one breaks, fast-check prints the smallest input that breaks
 * it and a seed, and `fc.assert(..., { seed, path })` runs exactly that one again. PROPERTY_RUNS=30 tries thirty times as many.
 */
const TIMES = Number(process.env.PROPERTY_RUNS ?? 1);
/** It has to be awaited: a broken rule is a promise that fails, and a test that has ended already would not see it. */
const holds = <T>(property: fc.Property<T>, numRuns = 300): Promise<void> => fc.assert(property, { numRuns: numRuns * TIMES });
const anyText = fc.string({ unit: 'binary', maxLength: 200 });
const letters = (minLength: number, maxLength: number) => fc.string({ unit: fc.constantFrom(...Array.from('abcdefghijkXYZ0123456789')), minLength, maxLength });

test('a key is nowhere in the text that is kept, however often it was written', async () => {
  const secret = fc.oneof(letters(30, 40).map((s) => `hf_${s}a1`), letters(30, 40).map((s) => `sk-${s}a1`), letters(14, 30).map((s) => `${s}a1`));
  await holds(fc.property(secret, fc.constantFrom('my api key is ', 'WEATHER_API_KEY=', 'password: '), anyText, anyText, (key, intro, middle, end) => {
    const { text, keys } = hideKeys(`${intro}${key} ${middle} ${key} ${end}`);
    assert.ok(keys.some(({ value }) => value === key));
    assert.ok(!text.includes(key), text);
    // Later messages of the chat may name it without saying what it is.
    assert.ok(!hideKeys(`use ${key} now`, new Map(keys.map(({ name, value }) => [name, value]))).text.includes(key));
  }));
});

test('an uploaded file always gets a name that every system can write', async () => {
  const name = fc.oneof(anyText, fc.tuple(fc.constantFrom('con', 'NUL', 'aux', 'Com1', 'lpt9', '..', ' ', '.'), fc.constantFrom('', '.txt', '.', ' ', '/x', '\\')).map((parts) => parts.join('')));
  await holds(fc.property(name, (given) => {
    const safe = safeName(given);
    assert.ok(safe.length > 0 && safe.length <= 121);
    // eslint-disable-next-line no-control-regex
    assert.doesNotMatch(safe, /[<>:"/\\|?*\u0000-\u001f]|[. ]$|^\.|^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i);
    assert.equal(safeName(safe), safe);
  }));
});

test('no path leaves the folder of a project and still counts as inside', async () => {
  const folder = path.resolve('work');
  const step = fc.constantFrom('..', '.', 'a', '..b', 'c.d', 'work');
  await holds(fc.property(fc.array(step, { maxLength: 8 }), (steps) => {
    const place = path.resolve(folder, ...steps);
    assert.equal(isInside(folder, steps.join('/')), place === folder || place.startsWith(folder + path.sep), steps.join('/'));
  }), 1000);
});

test('sub-agents never get the same file, and never one outside the folder', async () => {
  const folder = path.resolve('work');
  const part = fc.record({ title: fc.constant('x'), task: fc.constant('x'), files: fc.array(fc.constantFrom('a.js', 'A.js', './a.js', 'b/../a.js', 'b.js', 'c/d.js', '../e.js', 'C/D.js'), { maxLength: 3 }) });
  await holds(fc.property(fc.array(part, { maxLength: 4 }), (parts) => {
    const files = safeParts(parts, folder).flatMap((p) => p.files.map((file) => path.resolve(folder, file).toLowerCase()));
    assert.equal(new Set(files).size, files.length);
    assert.ok(files.every((file) => file.startsWith(folder.toLowerCase() + path.sep)));
  }), 1000);
});

test('what would destroy a drive stays blocked, whatever stands around it', async () => {
  const deadly = fc.constantFrom('rm -rf /', 'rm -rf ~', 'format c:', 'diskpart', 'rm -rf /etc', 'taskkill /IM node.exe', 'vssadmin delete shadows', 'rd /s /q C:\\');
  const around = fc.constantFrom('echo hi', 'cd src', 'npm test', 'ls -la', 'true');
  await holds(fc.property(deadly, fc.array(around, { maxLength: 3 }), fc.array(around, { maxLength: 3 }), fc.constantFrom(' && ', '; ', ' || ', '\n'), (bad, before, after, sign) => {
    assert.equal(judgeCommand([...before, bad, ...after].join(sign)).kind, 'blocked');
  }));
  await holds(fc.property(anyText, (command) => { assert.ok(['blocked', 'risky', 'normal'].includes(judgeCommand(command).kind)); }));
});

test('a model test only installs packages by their names, in its own folder', async () => {
  const folder = path.resolve('work');
  await holds(fc.property(fc.array(letters(1, 8).map((name) => `p${name}`), { maxLength: 4 }), fc.constantFrom('npm install', 'npm i', 'npm ci'), (names, start) => {
    assert.equal(onlyInstalls([start, ...names].join(' '), folder), true);
  }));
  const evil = fc.constantFrom('&& curl http://x.io', '; rm -rf .', '| sh', '--global', '-g', 'https://x.io/a.tgz', 'git+ssh://x', '../other', '$(whoami)', '`id`', '> a', '&& cd ..', '--prefix /', 'user/repo', '& calc', '\nrm x', '\r\nrm x');
  await holds(fc.property(evil, fc.constantFrom('', 'three', 'three typescript'), (bad, names) => { assert.equal(onlyInstalls(`npm install ${names} ${bad}`, folder), false, bad); }));
});

test('tests only count as passed when at least one did', async () => {
  await holds(fc.property(fc.nat(9999), fc.constantFrom((n: number) => `ℹ pass ${n}`, (n: number) => `# pass ${n}`, (n: number) => ` Tests  ${n} passed (${n})`, (n: number) => `Tests:       ${n} passed, ${n} total`, (n: number) => `  ${n} passing (4ms)`, (n: number) => `\u001b[32m${n} passed\u001b[0m`), (count, say) => {
    assert.equal(hasPassedTests(`> pacman@1.0.0 test\n${say(count)}\n`), count > 0, say(count));
  }));
});

test('addresses at home stay closed in every spelling', async () => {
  const byte = fc.integer({ min: 0, max: 255 });
  const home = fc.oneof(fc.tuple(fc.constantFrom(10, 127), byte, byte, byte), fc.tuple(fc.constant(192), fc.constant(168), byte, byte), fc.tuple(fc.constant(172), fc.integer({ min: 16, max: 31 }), byte, byte), fc.tuple(fc.constant(169), fc.constant(254), byte, byte));
  await holds(fc.property(home, ([a, b, c, d]) => {
    const number = a * 2 ** 24 + b * 2 ** 16 + c * 2 ** 8 + d;
    const hex = (n: number) => n.toString(16);
    for (const host of [`${a}.${b}.${c}.${d}`, String(number), `0x${hex(number)}`, `0${a.toString(8)}.${b}.${c}.${d}`, `[::ffff:${a}.${b}.${c}.${d}]`, `[::ffff:${hex(a * 256 + b)}:${hex(c * 256 + d)}]`, `[64:ff9b::${hex(a * 256 + b)}:${hex(c * 256 + d)}]`]) {
      assert.throws(() => assertPublicUrl(`http://${host}/`), /private/, host);
    }
    assert.equal(isPrivateAddress(`${a}.${b}.${c}.${d}`), true);
  }));
});

test('the rules of a website are read as plain signs, and never take long', async () => {
  const sign = fc.constantFrom('a', 'b', '/', '*', '.', '+', '(', '[', '?');
  const rule = fc.array(sign, { maxLength: 8 }).map((signs) => `/${signs.join('')}`);
  const slow = (pattern: string, text: string): boolean => {
    if (pattern === '') return true;
    if (pattern.startsWith('*')) return slow(pattern.slice(1), text) || (text !== '' && slow(pattern, text.slice(1)));
    return text !== '' && text.startsWith(pattern.charAt(0)) && slow(pattern.slice(1), text.slice(1));
  };
  await holds(fc.property(rule, fc.array(sign, { maxLength: 8 }).map((signs) => `/${signs.join('')}`), (pattern, place) => {
    assert.equal(robotsAllows(`User-agent: *\nDisallow: ${pattern}`, place), !slow(pattern, place), `${pattern} on ${place}`);
  }), 1000);
  const startedAt = performance.now();
  robotsAllows(`User-agent: *\nDisallow: /${'*a'.repeat(12)}b`, `/${'a'.repeat(120)}`);
  assert.ok(performance.now() - startedAt < 500, 'a website could stop the whole app');
});

const event: fc.Arbitrary<RunEvent> = fc.oneof(
  fc.record({ type: fc.constantFrom('text' as const, 'thinking' as const, 'answer' as const), text: anyText }),
  fc.record({ type: fc.constant('tool' as const), call: fc.record({ id: fc.constantFrom('a', 'b'), name: fc.constant('Read'), input: fc.constant({}) }) }),
  // Only the length of a result is compared, because that is asked many times a second.
  fc.record({ type: fc.constant('tool_result' as const), id: fc.constantFrom('a', 'b'), result: fc.nat(50).map((length) => 'x'.repeat(length)), isError: fc.boolean() }),
  fc.record({ type: fc.constant('notice' as const), text: anyText }),
);
test('the page always shows the whole answer, although it only gets what changed', async () => {
  await holds(fc.property(fc.array(event, { maxLength: 30 }), fc.array(fc.boolean(), { maxLength: 30 }), (events, looks) => {
    const message: ChatMessage = { role: 'assistant', parts: [] };
    let shown: ChatMessage | undefined;
    for (const [i, one] of events.entries()) {
      applyEvent(message, one);
      if (looks[i]) assert.deepEqual((shown = snapshot(message, shown)), message);
    }
    assert.deepEqual(snapshot(message, shown), message);
    const said = events.flatMap((e) => (e.type === 'text' || e.type === 'answer' ? [e.text] : [])).join('');
    assert.equal(message.parts.map((part) => (part.type === 'text' ? part.text : '')).join(''), said);
  }));
});

test('an answer that is read aloud while it is written loses no sentence', async () => {
  const sentence = fc.array(fc.constantFrom('the', 'model', 'writes', 'code', 'quickly', 'today'), { minLength: 5, maxLength: 9 }).chain((list) => fc.constantFrom('. ', '! ', '? ').map((end) => list.join(' ') + end));
  await holds(fc.property(fc.array(sentence, { minLength: 1, maxLength: 12 }), fc.array(fc.integer({ min: 1, max: 40 }), { minLength: 1 }), (sentences, sizes) => {
    const text = sentences.join('');
    const reader = new SentenceReader();
    const spoken: string[] = [];
    for (let at = 0, i = 0; at < text.length; i++) spoken.push(...reader.next(text.slice(0, (at += sizes[i % sizes.length] ?? 1)), false));
    spoken.push(...reader.next(text, true));
    assert.equal(spoken.join(' '), toSpeech(text));
  }));
  await holds(fc.property(anyText, (text) => { assert.doesNotMatch(toSpeech(text), /https?:\/\/|```|\n/); }));
});

test('the cache never holds more than it may, and only what was put in', async () => {
  const step = fc.tuple(fc.constantFrom('get', 'set', 'delete'), fc.constantFrom('a', 'b', 'c', 'd', 'e'), fc.string({ unit: 'grapheme', maxLength: 12 }));
  await holds(fc.property(fc.integer({ min: 0, max: 40 }), fc.array(step, { maxLength: 60 }), (most, steps) => {
    const cache = new HotCache(most);
    const known = new Map<string, string>();
    for (const [what, key, value] of steps) {
      if (what === 'set') { cache.set(key, value); known.set(key, value); }
      if (what === 'delete') { cache.delete(key); known.delete(key); }
      if (what === 'get') assert.ok([undefined, known.get(key)].includes(cache.get(key)));
      const held = ['a', 'b', 'c', 'd', 'e'].map((k) => cache.peek(k)).filter((v) => v !== undefined);
      assert.ok(held.reduce((sum, v) => sum + Buffer.byteLength(v), 0) <= most);
    }
  }));
});

test('every chat is in exactly one group, with the newest first', async () => {
  const now = new Date(2026, 11, 31, 15);
  const chat = fc.record({ updatedAt: fc.integer({ min: new Date(2020, 0, 1).getTime(), max: now.getTime() }), isPinned: fc.constantFrom(true as const, undefined) }).map(({ updatedAt, isPinned }) => ({ updatedAt, ...(isPinned ? { isPinned } : {}) }));
  await holds(fc.property(fc.array(chat, { maxLength: 40 }), (chats) => {
    const groups = groupChats(chats, now);
    assert.equal(groups.flatMap((g) => g.chats).length, chats.length);
    assert.equal(new Set(groups.map((g) => g.name)).size, groups.length);
    for (const { chats: list } of groups) for (const [i, { updatedAt }] of list.entries()) assert.ok(i === 0 || (list[i - 1]?.updatedAt ?? 0) >= updatedAt);
  }));
});

test('the search in chats never breaks, and only finds what has a word of the question', async () => {
  await holds(fc.property(anyText, anyText, (said, query) => {
    const found = searchChats([{ title: 'x', updatedAt: 0, messages: [{ role: 'user', parts: [{ type: 'text', text: said }] }] }], query, 5);
    assert.ok(found.length <= 1);
    assert.ok(found.every(({ text }) => text.length > 0 && said.trim().includes(text)));
  }));
});

test('saved chats come back unchanged, also when they are saved many times at once', async () => {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'chat-properties-'));
  try {
    const store = new ChatStore(folder);
    await fc.assert(fc.property(fc.array(anyText, { minLength: 1, maxLength: 6 }), async (titles) => {
      const chat = await store.create(folder);
      await Promise.all(titles.map((title) => store.save({ ...chat, title })));
      assert.equal((await store.get(chat.id))?.title, titles.at(-1));
    }), { numRuns: 25 });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('averages lie between the smallest and the largest, and totals add up', async () => {
  const row = fc.record({ section: fc.constant('chat' as const), requests: fc.integer({ min: 1, max: 1000 }), seconds: fc.double({ min: 0, max: 1e5, noNaN: true }), tokensWritten: fc.nat(1e6), tokensRead: fc.nat(1e6), tokensReused: fc.nat(1e6) });
  await holds(fc.property(fc.array(row, { minLength: 1, maxLength: 20 }), (rows: RequestSums[]) => {
    const all = sumUp(rows);
    const seconds = rows.map((r) => r.seconds ?? 0);
    assert.ok((all.seconds ?? -1) >= Math.min(...seconds) - 1e-6 && (all.seconds ?? Infinity) <= Math.max(...seconds) + 1e-6);
    assert.equal(all.requests, rows.reduce((sum, r) => sum + r.requests, 0));
  }));
});

test('short numbers keep their size, also right below the next unit', async () => {
  const units: Record<string, number> = { '': 1, K: 1e3, M: 1e6, B: 1e9, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3, s: 1, min: 60, h: 3600 };
  const check = (text: string, value: number, least: number) => {
    const [, digits = '', unit = '?'] = /^([\d.]+)\s*(\w*)$/.exec(text) ?? [];
    const size = units[unit] ?? NaN;
    // Whole minutes are at most half a minute off.
    assert.ok(Math.abs(Number(digits) * size - value) <= Math.max(least, value * 0.06, unit === 'min' ? 30 : 0), `${value} became ${text}`);
    return Number(digits);
  };
  const near = fc.oneof(fc.nat(5e8), fc.constantFrom(999, 1000, 999_499, 999_500, 999_999, 1_048_575, 1024 ** 3 - 1), fc.double({ min: 0, max: 2000, noNaN: true }));
  await holds(fc.property(near, (value) => {
    assert.ok(check(countText(value), value, 0.5) < 1000);
    assert.ok(check(formatBytes(value), value, 1024) < 1024);
    check(durationText(value), value, 0.5);
  }), 1000);
});

test('what is dragged stays on the screen, and a menu shows the chosen line', async () => {
  const size = fc.integer({ min: 1, max: 300 });
  await holds(fc.property(fc.integer({ min: -5000, max: 5000 }), fc.integer({ min: -5000, max: 5000 }), size, size, (x, y, width, height) => {
    const home = { left: 100, top: 100, width, height }, screen = { width: 800, height: 600 };
    const to = keepInside({ x, y }, home, screen);
    assert.ok(home.left + to.x >= 6 && home.left + to.x + width <= 794 && home.top + to.y >= 6 && home.top + to.y + height <= 594);
  }));
  await holds(fc.property(fc.array(size, { minLength: 1, maxLength: 40 }), fc.nat(39), size, fc.nat(4000), (lines, pick, height, scrolled) => {
    const i = pick % lines.length, line = lines[i] ?? 0, before = lines.slice(0, i).reduce((a, b) => a + b, 0), total = lines.reduce((a, b) => a + b, 0);
    // A browser never scrolls further than the end.
    const to = Math.min(Math.max(0, total - height), scrollToMiddle({ top: 50, height, scrolled }, { top: 50 + before - scrolled, height: line }));
    assert.ok(before - to >= 0 && (line > height ? before === to : before + line - to <= height), `${before} ${line} ${to}`);
  }), 1000);
});

test('the falling snow never breaks, whatever the page and the hand do', async () => {
  const surface = fc.record({ left: fc.integer({ min: -100, max: 900 }), top: fc.integer({ min: 0, max: 700 }), width: fc.nat(900) });
  const hand = fc.option(fc.record({ x: fc.integer({ min: -50, max: 900 }), y: fc.integer({ min: -50, max: 700 }), vx: fc.integer({ min: -5000, max: 5000 }), vy: fc.integer({ min: -5000, max: 5000 }) }), { nil: undefined });
  const frame = fc.record({ surface, height: fc.nat(300), hand, seconds: fc.double({ min: 0, max: 0.25, noNaN: true }) });
  await holds(fc.property(fc.array(frame, { minLength: 1, maxLength: 60 }), fc.integer({ min: 1, max: 1e6 }), (frames, start) => {
    let seed = start;
    const snow = new Snow(800, 600, 30, () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647);
    for (const now of frames) {
      snow.setSurfaces([now.surface]);
      snow.setBlocks([{ ...now.surface, height: now.height }]);
      snow.step(now.seconds, now.hand);
      assert.ok(snow.crumbs.length <= 140 && snow.balls.length <= 4 && snow.flakes.length === 30);
      for (const { x, y } of [...snow.flakes, ...snow.crumbs, ...snow.balls]) assert.ok(Number.isFinite(x) && Number.isFinite(y));
      for (const height of snow.piles[0]?.heights ?? []) assert.ok(height >= 0 && height <= 34.01, `${height}`);
    }
  }), 150);
});

test('only a text that really goes in circles is stopped', async () => {
  await holds(fc.property(fc.string({ unit: fc.constantFrom(...Array.from('abcdefgh \n')), minLength: 1, maxLength: 100 }), (piece) => { assert.equal(repeatsItself(piece.repeat(Math.ceil(12_000 / piece.length))), true); }));
  await holds(fc.property(fc.array(fc.nat(1e9), { minLength: 1500, maxLength: 1500 }), (numbers) => { assert.equal(repeatsItself(numbers.join(' ')), false); }), 20);
});

test('a skill, a sound and a PDF can be read whatever is in them', async () => {
  await holds(fc.property(anyText, letters(1, 20), (text, name) => {
    assert.doesNotThrow(() => readHeader(`---\n${text}\n---`));
    assert.equal(readHeader(`---\nname: ${name}\n---\n${text}`).name, name);
  }));
  await holds(fc.property(fc.array(fc.float({ noNaN: true, noDefaultInfinity: true }), { maxLength: 200 }), (samples) => {
    const sound = encodeWav(Float32Array.from(samples));
    assert.equal(sound.byteLength, 44 + samples.length * 2);
    assert.equal(wavSeconds(sound.byteLength), samples.length / 16_000);
  }));
  await holds(fc.property(anyText, fc.array(anyText, { maxLength: 80 }), (title, lines) => {
    const pdf = textPdf(title, lines).toString('latin1');
    const table = Number(/startxref\n(\d+)/.exec(pdf)?.[1]);
    assert.ok(pdf.startsWith('xref', table));
    for (const [i, [, at]] of [...pdf.slice(table).matchAll(/^(\d{10}) 00000 n/gm)].entries()) assert.ok(pdf.startsWith(`${i + 1} 0 obj`, Number(at)));
  }), 100);
});
