// Run: node tests/documents.test.js   (PDF parsing itself needs a browser)
const assert = require('node:assert/strict');
const D = require('../js/documents.js');
const RAG = require('../js/rag.js');
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const file = (data, name = 'a.txt') => new File([data], name);

test('text files are read, including UTF-16 and Windows line endings', async () => {
  assert.deepEqual(await D.readDocument(file('one\r\ntwo\r\n')), { name: 'a.txt', text: 'one\ntwo', pages: null });
  const utf16 = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('caf\u00e9', 'utf16le')]);
  assert.equal((await D.readDocument(file(utf16))).text, 'caf\u00e9');
});

test('limits and unusable files give readable errors', async () => {
  const refuses = (f, re) => assert.rejects(D.readDocument(f), (e) => e instanceof D.DocumentError && re.test(e.message));
  await refuses(file(new Uint8Array(D.LIMITS.fileBytes + 1)), /limit is 5 MB/);
  await refuses(file('a'.repeat(D.LIMITS.chars + 1)), /400,000/);
  await refuses(file('  \n '), /empty/);
  await refuses(file(new Uint8Array([80, 75, 3, 4, 0, 0]), 'a.docx'), /isn\u2019t a PDF or text/);
});

test('PDF snippets join into lines', () => {
  assert.equal(D.pageText([{ str: 'Hello' }, { str: ' ' }, { str: 'world', hasEOL: true }, { str: 'next' }, { type: 'marked' }]), 'Hello world\nnext');
});

test('suggested chunk size keeps a full-length document under the limit', () => {
  assert.equal(D.suggestChunkSize('a few words', 400), 80);
  for (const words of [25000, 40000, 60000]) {
    const text = 'word '.repeat(words);
    const size = D.suggestChunkSize(text, 400);
    assert.ok(RAG.chunkFixed(text, size, D.overlapFor(size)).length <= 400, `${words} words at ${size}`);
  }
});

(async () => {
  for (const [name, fn] of tests) { await fn(); console.log('ok -', name); }
  console.log(`\n${tests.length} tests passed`);
})().catch((err) => { console.error(err); process.exit(1); });
