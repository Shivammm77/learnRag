// Run: node tests/providers.test.js
const assert = require('node:assert/strict');
const P = require('../js/providers.js');
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

/** Replaces fetch with canned replies and records the calls. */
function mockFetch(...replies) {
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, headers: options.headers || {}, body: options.body && JSON.parse(options.body) });
    const { status = 200, body } = replies[Math.min(calls.length, replies.length) - 1];
    return { ok: status < 400, status, json: async () => { if (body === undefined) throw new SyntaxError('no json'); return body; } };
  };
  return calls;
}
const reply = (content) => ({ body: { choices: [{ message: { content } }] } });
const custom = (extra) => ({ provider: 'custom', key: 'k', baseUrl: 'https://host.test/v1', model: 'm', embedModel: '', ...extra });

test('addresses are cleaned up', () => {
  const n = P.normalizeBaseUrl;
  assert.equal(n(' https://host.test/v1/ ', 'k'), 'https://host.test/v1');
  assert.equal(n('host.test/v1/chat/completions', 'k'), 'https://host.test/v1');
  assert.equal(n('localhost:11434/v1', ''), 'http://localhost:11434/v1');
  assert.equal(n('http://192.168.1.5:11434/v1', ''), 'http://192.168.1.5:11434/v1');
  for (const s of P.SERVICES) assert.equal(n(s.baseUrl, 'k'), s.baseUrl, s.name);
});

test('unsafe or broken addresses are refused', () => {
  for (const bad of ['', 'http://host.test/v1', 'http://localhost.evil.test/v1', 'javascript://x', 'https://u:p@host.test/v1', 'https://host.test/v1?key=1', 'https://']) {
    assert.throws(() => P.normalizeBaseUrl(bad, 'k'), P.ProviderError, bad);
  }
});

test('custom chat sends the key only when there is one', async () => {
  let calls = mockFetch(reply('hi'));
  assert.equal(await P.chat(custom(), 'sys', 'user'), 'hi');
  assert.equal(calls[0].url, 'https://host.test/v1/chat/completions');
  assert.equal(calls[0].headers.Authorization, 'Bearer k');
  assert.equal(calls[0].body.model, 'm');
  calls = mockFetch(reply('hi'));
  await P.chat(custom({ key: '' }), 'sys', 'user');
  assert.ok(!('Authorization' in calls[0].headers));
});

test('reasoning tags and part lists become plain text', async () => {
  mockFetch(reply('<think>\nhmm\n</think>\n\nThe answer.'));
  assert.equal(await P.chat(custom(), 's', 'u'), 'The answer.');
  mockFetch(reply([{ type: 'thinking', thinking: [] }, { type: 'text', text: 'Parts.' }]));
  assert.equal(await P.chat(custom(), 's', 'u'), 'Parts.');
  mockFetch(reply('<think>only</think>'));
  await assert.rejects(P.chat(custom(), 's', 'u'), /empty answer/);
});

test('model lists: wrapped, bare and missing', async () => {
  const rows = [{ id: 'qwen3' }, { id: 'nomic-embed-text' }, { id: 'BAAI/bge-m3' }, { id: 'whisper-large' }];
  for (const body of [{ data: rows }, rows]) {
    mockFetch({ body });
    assert.deepEqual(await P.listCustomModels(custom()), { chat: ['qwen3'], embed: ['BAAI/bge-m3', 'nomic-embed-text'] });
  }
  mockFetch({ body: {} });
  await assert.rejects(P.listCustomModels(custom()), /Type the model name/);
});

test('custom embeddings are batched, ordered and validated', async () => {
  const calls = [];
  globalThis.fetch = async (url, o) => {
    const { input } = JSON.parse(o.body); calls.push(input.length);
    return { ok: true, status: 200, json: async () => ({ data: input.map((t, index) => ({ index, embedding: [Number(t)] })).reverse() }) };
  };
  const texts = Array.from({ length: 70 }, (_, i) => String(i));
  assert.deepEqual(await P.embed(custom({ embedModel: 'e' }), texts), texts.map((t) => [Number(t)]));
  assert.deepEqual(calls, [32, 32, 6]);
  mockFetch({ body: { data: [] } });
  await assert.rejects(P.embed(custom({ embedModel: 'e' }), ['a']), /embedding model/);
});

test('errors are readable whatever shape the body has', async () => {
  for (const body of [{ error: { message: 'bad thing' } }, { error: 'bad thing' }, { message: 'bad thing' }, { detail: 'bad thing' }]) {
    mockFetch({ status: 422, body });
    await assert.rejects(P.chat(custom(), 's', 'u'), /host\.test: bad thing/);
  }
  mockFetch({ status: 401, body: {} });
  await assert.rejects(P.chat(custom(), 's', 'u'), /rejected this key/);
  await assert.rejects(P.chat(custom({ key: '' }), 's', 'u'), /needs an API key/);
  mockFetch({ status: 200 });
  await assert.rejects(P.chat(custom(), 's', 'u'), /return JSON/);
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(P.chat(custom(), 's', 'u'), /CORS/);
});

test('built-in providers still work', async () => {
  let calls = mockFetch(reply('hello'));
  assert.equal(await P.chat({ provider: 'openai', key: 'k', model: 'gpt-x' }, 's', 'u'), 'hello');
  assert.equal(calls[0].url, 'https://api.openai.com/v1/chat/completions');
  calls = mockFetch({ body: { content: [{ type: 'text', text: 'hey' }] } });
  assert.equal(await P.chat({ provider: 'anthropic', key: 'k', model: 'c' }, 's', 'u'), 'hey');
  assert.equal(calls[0].headers['x-api-key'], 'k');
  mockFetch({ body: { candidates: [{ content: { parts: [{ text: 'yo' }] } }] } });
  assert.equal(await P.chat({ provider: 'gemini', key: 'k', model: 'g' }, 's', 'u'), 'yo');
  mockFetch({ body: { data: [{ index: 0, embedding: [1] }] } });
  assert.deepEqual(await P.embed({ provider: 'openai', key: 'k' }, ['a']), [[1]]);
  mockFetch({ body: { data: [{ id: 'gpt-x' }, { id: 'whisper-1' }] } });
  assert.deepEqual(await P.listModels({ provider: 'openai', key: 'k' }), ['gpt-x']);
});

(async () => {
  for (const [name, fn] of tests) { await fn(); console.log('ok -', name); }
  console.log(`\n${tests.length} tests passed`);
})().catch((err) => { console.error(err); process.exit(1); });
