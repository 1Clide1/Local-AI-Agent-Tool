import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { agentEnv } from '../src/server/agent/agent.js';
import { openShortForm, shorten } from '../src/server/agent/shortRequests.js';

const bash = {
  name: 'Bash',
  description: 'A long text. '.repeat(200),
  input_schema: {
    $schema: 'https://json-schema.org/draft/2020-12/schema', type: 'object', additionalProperties: false, required: ['command'],
    properties: { command: { type: 'string', description: 'long' }, timeout: { type: 'number' }, dangerouslyDisableSandbox: { type: 'boolean' } },
  },
};
const own = { name: 'mcp__harness__web_search', description: 'Searches the web.', input_schema: { type: 'object', properties: { query: { type: 'string' } } } };
const about = [
  '<system-reminder>\n# Environment\nYou have been invoked in the following environment:\n - Shell: bash\n</system-reminder>',
  '<system-reminder>\nYou are powered by the model local-model.\n</system-reminder>',
  "<system-reminder>\nToday's date is 2026-12-27.\n</system-reminder>\n",
].map((text) => ({ type: 'text', text }));
const question = { type: 'text', text: 'What does <system-reminder> mean?', cache_control: { type: 'ephemeral' } };
const body = (content: unknown) => JSON.stringify({ model: 'm', stream: true, tools: [bash, own], messages: [{ role: 'user', content }] });

interface Sent {
  tools: { input_schema: { properties: object; required?: string[] } }[];
  messages: { content: unknown[] }[];
}
const sent = (content: unknown) => JSON.parse(shorten(body(content))) as Sent;

test('a weak computer reads short tool descriptions, and no block about the computer', () => {
  const { tools, messages, ...rest } = sent([...about, question]);
  assert.deepEqual(rest, { model: 'm', stream: true });
  const [short, other] = tools;
  assert.ok(short && JSON.stringify(short).length < 700);
  assert.deepEqual(Object.keys(short.input_schema.properties), ['command', 'timeout']);
  assert.deepEqual(short.input_schema.required, ['command']);
  assert.deepEqual(other, own, 'the tools of the app are short already');
  assert.deepEqual(messages, [{ role: 'user', content: [question] }], 'the words of the user stay');
});

test('results, other notes and unknown requests stay as they are', () => {
  const content = [{ type: 'tool_result', tool_use_id: 'a', content: about[0]?.text }, { type: 'text', text: '<system-reminder>\nThe file was changed.\n</system-reminder>' }];
  assert.deepEqual(sent(content).messages[0]?.content, content);
  assert.equal(sent(about).messages[0]?.content.length, 3, 'a request is never left empty');
  for (const odd of ['', 'not JSON', '{"messages":5}']) assert.equal(shorten(odd), odd);
});

test('the block about the computer also goes when it comes as a system message, and what follows it stays', () => {
  const computer = "# Environment\nYou have been invoked in the following environment: \n - Shell: bash\n\nYou are powered by the model local-model.\n\nToday's date is 2026-12-27.";
  const roles = (text: string) => (JSON.parse(shorten(JSON.stringify({ messages: [{ role: 'user', content: [question] }, { role: 'system', content: text }] }))) as Sent).messages.map((m) => m.content);
  assert.deepEqual(roles(computer), [[question]]);
  assert.deepEqual(roles(`${computer}\n\nThe goal so far: a shop.\n\nNext: the basket.`), [[question], 'The goal so far: a shop.\n\nNext: the basket.']);
  const mine = "# Environment\nWrite about nature.";
  assert.deepEqual(sent([{ type: 'text', text: mine }]).messages[0]?.content, [{ type: 'text', text: mine }]);
});

test('requests reach the engine with their key, answers stream back, and a stop reaches the engine too', async () => {
  let seen: { key?: string; text: string } | undefined;
  let stopped: () => void;
  const wasStopped = new Promise<void>((resolve) => (stopped = resolve));
  const engine = http.createServer((request, response) => {
    let text = '';
    request.on('data', (part: Buffer) => (text += part.toString()));
    request.on('end', () => {
      seen = { key: request.headers.authorization, text };
      response.writeHead(200, { 'content-type': 'text/event-stream' });
      response.write('first');
      response.on('close', () => stopped());
    });
  });
  await new Promise<void>((resolve) => engine.listen(0, '127.0.0.1', resolve));
  try {
    const address = await openShortForm(`http://127.0.0.1:${(engine.address() as AddressInfo).port}`);
    assert.match(address, /^http:\/\/127\.0\.0\.1:\d+$/);
    const stop = new AbortController();
    const answer = await fetch(`${address}/v1/messages?beta=true`, { method: 'POST', headers: { authorization: 'Bearer k' }, body: body([...about, question]), signal: stop.signal });
    const first = await answer.body?.getReader().read();
    assert.equal(Buffer.from(first?.value ?? []).toString(), 'first', 'the first words arrive before the answer is complete');
    assert.equal(seen?.key, 'Bearer k');
    assert.ok(!seen.text.includes('# Environment'));
    stop.abort();
    await wasStopped;
  } finally {
    engine.closeAllConnections();
    engine.close();
  }
});

test('only low-spec mode uses the short form', () => {
  const llama = { url: 'http://engine', shortUrl: 'http://short', apiKey: 'k' };
  const address = (lowSpec: 'on' | 'off', from: { url: string; apiKey: string; shortUrl?: string } = llama) => agentEnv(from, 32_768, { thinking: false, lowSpec, computer: undefined }).ANTHROPIC_BASE_URL;
  assert.deepEqual([address('on'), address('off'), address('on', { url: 'http://engine', apiKey: 'k' })], ['http://short', 'http://engine', 'http://engine']);
});
