// Run: node tests/rag.test.js
const assert = require('node:assert/strict');
const RAG = require('../js/rag.js');
const C = require('../js/content.js');
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('ok -', name); }

test('stemmer joins close/closes/closing', () => {
  assert.equal(RAG.stem('close'), RAG.stem('closing'));
  assert.equal(RAG.stem('closes'), RAG.stem('close'));
  assert.equal(RAG.stem('sundays'), 'sunday');
});

test('words with accents, other alphabets and times survive', () => {
  assert.deepEqual(RAG.tokenize('Caf\u00e9 9:00'), ['caf\u00e9', '9:00']);
  assert.deepEqual(RAG.tokenize('\u0915\u0949\u092b\u0940 \u092e\u0936\u0940\u0928'), ['\u0915\u0949\u092b\u0940', '\u092e\u0936\u0940\u0928']);
});

test('fixed chunks cover every word, with overlap', () => {
  const ch = RAG.chunkFixed(C.HANDBOOK, 30, 5);
  assert.ok(ch.length > 5);
  assert.equal(ch[0].charStart, 0);
  assert.equal(ch.at(-1).charEnd, C.HANDBOOK.trimEnd().length);
  for (let i = 1; i < ch.length; i++) assert.ok(ch[i].charStart < ch[i - 1].charEnd, 'overlap');
});

test('overlap >= size does not loop forever', () => {
  const ch = RAG.chunkFixed('a b c d e', 2, 9);
  assert.equal(ch.length, 4);
});

test('E4 puzzle: small chunks split it, sections keep it whole', () => {
  const small = RAG.chunkFixed(C.HANDBOOK, 30, 0);
  assert.equal(RAG.rangeCoverage(small, C.E4_START, C.E4_END).whole, -1);
  const sec = RAG.chunkBySection(C.HANDBOOK);
  assert.ok(RAG.rangeCoverage(sec, C.E4_START, C.E4_END).whole >= 0);
  assert.equal(sec.length, 11, 'title merges into first section');
  assert.ok(sec[0].text.startsWith('Kettle'));
});

test('some fixed setting solves the puzzle', () => {
  const ok = RAG.chunkFixed(C.HANDBOOK, 80, 30);
  assert.ok(RAG.rangeCoverage(ok, C.E4_START, C.E4_END).whole >= 0);
});

test('local retrieval finds the right section, synonyms score zero', () => {
  const sec = RAG.chunkBySection(C.HANDBOOK);
  const emb = RAG.createLocalEmbedder(sec.map((c) => c.text));
  for (const sq of C.SEARCH_QUESTIONS) {
    const top = RAG.rank(emb.embed(sq.q), emb.vectors)[0];
    const hit = sec[top.index].text.includes(sq.answerHint);
    if (sq.synonym) { assert.ok(!hit || top.score < 0.1, 'synonym question should struggle'); console.log('   synonym top score', top.score.toFixed(3)); }
    else assert.ok(hit, sq.q + ' -> ' + sec[top.index].label);
  }
});

test('every chunking method keeps all the words, in order', () => {
  const words = (s) => s.match(/\S+/g);
  const texts = [C.HANDBOOK, 'one', 'no punctuation here '.repeat(200), 'Line one\nline two\n\n\nPara two. End!'];
  for (const text of texts) {
    for (const { mode } of C.CHUNK_METHODS) {
      for (const size of [10, 30, 80]) {
        const ch = RAG.chunkText(text, { mode, size, overlap: 0, cut: 20 });
        assert.deepEqual(ch.flatMap((c) => words(c.text)), words(text), `${mode} ${size}`);
        ch.forEach((c, i) => { assert.equal(c.id, i); assert.equal(text.slice(c.charStart, c.charEnd), c.text); });
      }
    }
    assert.deepEqual(RAG.chunkText('  ', { mode: 'semantic' }), []);
  }
});

test('sentence and recursive respect their rules', () => {
  for (const c of RAG.chunkBySentence(C.HANDBOOK, 30)) assert.match(c.text, /([.!?]|handbook)$/);
  for (const size of [10, 30, 60]) for (const c of RAG.chunkRecursive(C.HANDBOOK, size)) assert.ok(c.words <= size);
  assert.equal(RAG.chunkRecursive('a b c.\n\nd e f.', 3).length, 2, 'prefers the paragraph break');
});

test('semantic cuts where the topic changes', () => {
  const text = 'Cats purr loudly. Cats sleep all day. Cats chase mice. Rockets burn fuel. Rockets reach orbit. Rockets need fuel.';
  const ch = RAG.chunkSemantic(text, 20);
  assert.equal(ch.length, 2);
  assert.ok(ch[1].text.startsWith('Rockets burn'));
  assert.ok(RAG.rangeCoverage(RAG.chunkSemantic(C.HANDBOOK, 20), C.E4_START, C.E4_END).whole >= 0);
});

test('every suggested question has a findable answer, except the trick one', () => {
  const sec = RAG.chunkBySection(C.HANDBOOK);
  for (const q of [...C.CLOSED_BOOK, ...C.SEARCH_QUESTIONS].map((x) => x.q).concat(C.ANSWER_QUESTIONS)) {
    const hint = C.answerHintFor(q);
    if (q === C.TRICK_QUESTION) assert.equal(hint, null);
    else assert.equal(sec.filter((c) => c.text.includes(hint)).length, 1, q);
  }
});

test('the vector math shown to learners matches the real search', () => {
  const corpus = RAG.chunkBySection(C.HANDBOOK).map((c) => c.text);
  const emb = RAG.createLocalEmbedder(corpus);
  for (const { q } of C.SEARCH_QUESTIONS) {
    for (const text of corpus) {
      const shown = RAG.compareTexts(q, text, 'tfidf', corpus);
      assert.ok(Math.abs(shown.cosine - RAG.cosine(emb.embed(q), emb.embed(text))) < 1e-9, q);
    }
  }
  const m = RAG.vectorMath([3, 4], [4, 3]);
  assert.deepEqual([m.dot, m.lenA, m.lenB, m.cosine], [24, 5, 5, 0.96]);
  assert.ok(Math.abs(m.distance - Math.SQRT2) < 1e-9);
  const counts = RAG.compareTexts('tea tea milk', 'tea', 'counts', corpus);
  assert.deepEqual(counts.rows.map((r) => [r.label, r.a, r.b]), [['tea', 2, 1], ['milk', 1, 0]]);
  assert.equal(RAG.compareTexts('tea tea', 'tea', 'onehot', corpus).cosine, 1);
  assert.equal(RAG.compareTexts('zebra', 'tea', 'tfidf', corpus).cosine, 0);
});

test('offline answers are sentences, never bare headings', () => {
  const sec = RAG.chunkBySection(C.HANDBOOK);
  const emb = RAG.createLocalEmbedder(sec.map((c) => c.text));
  const answer = (q) => {
    const top = RAG.rank(emb.embed(q), emb.vectors).slice(0, 3).map((r) => ({ ...r, text: sec[r.index].text }));
    const best = RAG.pickAnswerSentence(q, top, 0.05);
    return best && best.sentence;
  };
  for (const { q } of [...C.CLOSED_BOOK, ...C.SEARCH_QUESTIONS]) {
    const a = answer(q);
    assert.ok(!a || a.split(' ').length >= 4, `${q} -> ${a}`);
  }
  assert.match(answer('When is payday?'), /last Friday/);
  assert.match(answer('When do we close on Sunday?'), /3:00 pm/);
});

test('BM25 finds exact words', () => {
  const s = RAG.bm25('alarm code', ['the alarm code is 2741', 'the code', 'milk']);
  assert.ok(s[0] > s[1] && s[1] > 0);
  assert.equal(s[2], 0);
});

test('rerankers reorder without losing or inventing chunks', () => {
  const texts = ['red cat', 'red cat', 'blue dog', 'alarm'];
  const vectors = [[1, 0], [1, 0], [0.6, 0.8], [0, 1]];
  const ranked = [1, 0.99, 0.6, 0].map((score, index) => ({ index, score }));
  const run = (method, question = 'alarm', lambda = 0.5) => RAG.rerank(method, ranked, { question, texts, vectors, lambda });
  for (const m of ['none', 'hybrid', 'mmr']) assert.deepEqual(run(m).map((r) => r.index).sort(), [0, 1, 2, 3]);
  assert.deepEqual(run('none').map((r) => r.index), [0, 1, 2, 3]);
  assert.equal(run('mmr')[1].index, 2, 'skips the duplicate');
  assert.deepEqual(run('mmr', '', 1).map((r) => r.index), [0, 1, 2, 3], 'lambda 1 is pure relevance');
  const hybrid = run('hybrid', 'dog');
  assert.equal(hybrid[0].index, 2, 'in both lists beats first in one');
  assert.ok(Math.abs(hybrid[0].rerankScore - (1 / 63 + 1 / 61)) < 1e-12);
  assert.equal(hybrid[0].score, 0.6, 'vector score is kept');
});

test('a model ranking is read safely', () => {
  assert.deepEqual(RAG.parseRanking('Sure: [3, 1]', 3), [2, 0, 1]);
  assert.deepEqual(RAG.parseRanking('[2, 2, 99, 0, 1]', 2), [1, 0]);
  for (const bad of ['no idea', '[]', '[99]', '["a"]']) assert.equal(RAG.parseRanking(bad, 3), null);
});

test('pca gives finite 2D points and projects queries', () => {
  const sec = RAG.chunkBySection(C.HANDBOOK);
  const emb = RAG.createLocalEmbedder(sec.map((c) => c.text));
  const p = RAG.pca2(emb.vectors);
  assert.equal(p.points.length, sec.length);
  for (const [x, y] of p.points) assert.ok(Number.isFinite(x) && Number.isFinite(y));
  const spread = new Set(p.points.map(([x, y]) => x.toFixed(3) + y.toFixed(3))).size;
  assert.ok(spread > sec.length / 2, 'points are spread out');
  assert.ok(p.project(emb.embed('wifi password')).every(Number.isFinite));
  assert.deepEqual(RAG.pca2([[1, 0]]).points[0].map(Number.isFinite), [true, true]);
});

test('prompt building and offline answer', () => {
  const pr = RAG.buildPrompt({ question: 'Q?', chunks: [{ text: 'A.' }, { text: 'B.' }], numbered: true, allowUnknown: true });
  assert.match(pr.user, /\[1\] A\.\n\n\[2\] B\./);
  assert.match(pr.system, /don.t know/);
  const sec = RAG.chunkBySection(C.HANDBOOK);
  const emb = RAG.createLocalEmbedder(sec.map((c) => c.text));
  const q = 'What do I do if the machine shows E4?';
  const top = RAG.rank(emb.embed(q), emb.vectors).slice(0, 3).map((r) => ({ ...r, text: sec[r.index].text }));
  const ans = RAG.pickAnswerSentence(q, top, 0.05);
  assert.ok(ans && /E4/.test(ans.sentence), ans && ans.sentence);
  const trick = 'What is the manager\u2019s mobile number?';
  const t2 = RAG.rank(emb.embed(trick), emb.vectors).slice(0, 3).map((r) => ({ ...r, text: sec[r.index].text }));
  console.log('   trick top score', t2[0].score.toFixed(3));
});

console.log(`\n${passed} tests passed`);
