/*
 * rag.js: the RAG pipeline itself, with no UI and no network.
 * Chunking, a local word-count embedder, cosine retrieval, a 2D PCA map,
 * prompt building and an offline "answer" picker.
 * Loaded as a classic script (window.RAG) and also by Node for tests.
 */
(function (root) {
  'use strict';

  // ---------- Text helpers ----------
  const STOP = new Set((
    'a an the and or but if then of to in on at by for with from is are was were be been being it its ' +
    'this that these those you your yours we our us they them their he she his her i me my as do does did ' +
    'not no so than too very can could will would should just into out up down over under about after ' +
    'before more most other some such only own same both each few all any how what whats when where which ' +
    'who whom why there here get gets got have has had am im ive youre dont doesnt let lets also one'
  ).split(' '));

  /** Very small stemmer: enough to match "closes", "closing" and "close". */
  function stem(word) {
    let w = word;
    if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
    else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
    else if (w.length > 4 && w.endsWith('es')) w = w.slice(0, -2);
    else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
    if (w.length > 3 && w.endsWith('e')) w = w.slice(0, -1);
    return w;
  }

  /** Lowercase content words in any alphabet, stemmed, stop words removed. Times like 9:00 stay whole. */
  function tokenize(text) {
    const raw = String(text).toLowerCase().replace(/[\u2019']/g, '').match(/\d+(?::\d+)+|[\p{L}\p{M}\p{N}]+/gu) || [];
    const out = [];
    for (const w of raw) {
      if (w.length < 2 || STOP.has(w)) continue;
      out.push(stem(w));
    }
    return out;
  }

  function splitSentences(text) {
    return String(text)
      .split(/(?<=[.!?])\s+(?=[A-Z0-9"(])/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  function estimateTokens(text) {
    return Math.ceil(String(text).length / 4);
  }

  function labelFor(text) {
    const firstSentence = text.split(/(?<=\.)\s/)[0];
    const words = firstSentence.split(/\s+/);
    if (words.length <= 4) return firstSentence.replace(/\.$/, '');
    return text.split(/\s+/).slice(0, 4).join(' ') + '\u2026';
  }

  // ---------- Chunking ----------
  /** Word tokens with their character offsets, so chunks can point back into the source. */
  function wordSpans(text) {
    const spans = [];
    const re = /\S+/g;
    let m;
    while ((m = re.exec(text)) !== null) spans.push({ s: m.index, e: m.index + m[0].length });
    return spans;
  }

  /**
   * Fixed-size chunks measured in words, with optional overlap.
   * Each chunk keeps charStart/charEnd so the UI can highlight it in the original text.
   */
  function chunkFixed(text, size, overlap) {
    const spans = wordSpans(text);
    const n = spans.length;
    const safeSize = Math.max(1, Math.floor(size));
    const safeOverlap = Math.min(Math.max(0, Math.floor(overlap)), safeSize - 1);
    const step = safeSize - safeOverlap;
    const chunks = [];
    for (let start = 0; start < n; start += step) {
      const end = Math.min(n, start + safeSize);
      const charStart = spans[start].s;
      const charEnd = spans[end - 1].e;
      const body = text.slice(charStart, charEnd);
      chunks.push({ id: chunks.length, text: body, charStart, charEnd, words: end - start, label: labelFor(body) });
      if (end === n) break;
    }
    return chunks;
  }

  /** One chunk per paragraph (blank-line separated). Very short paragraphs join the next one. */
  function chunkBySection(text) {
    const parts = [];
    const re = /[^\n]+(?:\n(?!\s*\n)[^\n]+)*/g;
    let m;
    while ((m = re.exec(text)) !== null) {
      const body = m[0].trim();
      if (!body) continue;
      const lead = m[0].length - m[0].trimStart().length;
      parts.push({ s: m.index + lead, e: m.index + lead + body.length });
    }
    const merged = [];
    let pending = null;
    for (const p of parts) {
      const cur = pending ? { s: pending.s, e: p.e } : p;
      const wordCount = text.slice(cur.s, cur.e).split(/\s+/).length;
      if (wordCount < 6) { pending = cur; continue; }
      merged.push(cur);
      pending = null;
    }
    if (pending) {
      if (merged.length) merged[merged.length - 1].e = pending.e;
      else merged.push(pending);
    }
    return merged.map((p, i) => {
      const body = text.slice(p.s, p.e);
      return { id: i, text: body, charStart: p.s, charEnd: p.e, words: body.split(/\s+/).length, label: labelFor(body) };
    });
  }

  const SENTENCE_BREAK = /(?<=[.!?])\s+(?=[A-Z0-9"(])|\s*\n\s*\n\s*/g;

  const countWords = (text) => (text.match(/\S+/g) || []).length;

  /** Splits text[s, e) at every match of `breaks`, returning trimmed character ranges. */
  function splitRange(text, s, e, breaks) {
    const body = text.slice(s, e);
    const out = [];
    const push = (from, to) => {
      const part = body.slice(from, to);
      const trimmed = part.trim();
      if (!trimmed) return;
      const start = s + from + part.length - part.trimStart().length;
      out.push({ s: start, e: start + trimmed.length, words: countWords(trimmed) });
    };
    let last = 0;
    for (const m of body.matchAll(breaks)) {
      push(last, m.index);
      last = m.index + m[0].length;
    }
    push(last, body.length);
    return out;
  }

  /** Joins neighbouring ranges for as long as they fit in `size` words. */
  function packRanges(ranges, size) {
    const out = [];
    for (const r of ranges) {
      const cur = out[out.length - 1];
      if (cur && cur.words + r.words <= size) {
        cur.e = r.e;
        cur.words += r.words;
      } else {
        out.push({ ...r });
      }
    }
    return out;
  }

  const wordRanges = (text, r, size) => chunkFixed(text.slice(r.s, r.e), size, 0)
    .map((c) => ({ s: r.s + c.charStart, e: r.s + c.charEnd, words: c.words }));

  function toChunks(text, ranges) {
    return ranges.map((r, id) => {
      const body = text.slice(r.s, r.e);
      return { id, text: body, charStart: r.s, charEnd: r.e, words: countWords(body), label: labelFor(body) };
    });
  }

  /** Whole sentences, packed up to `size` words. A single long sentence may exceed the size. */
  function chunkBySentence(text, size) {
    const limit = Math.max(1, Math.floor(size));
    // Tables and lists can look like one endless sentence: cut those by words.
    const sentences = splitRange(text, 0, text.length, SENTENCE_BREAK)
      .flatMap((r) => (r.words > limit * 3 && r.words > 100 ? wordRanges(text, r, limit) : [r]));
    return toChunks(text, packRanges(sentences, limit));
  }

  /**
   * Recursive splitting: try the biggest natural break first (paragraph, then line, then
   * sentence, then word) and only go finer for pieces that are still over `size` words.
   */
  function chunkRecursive(text, size) {
    const limit = Math.max(1, Math.floor(size));
    const levels = [/\n\s*\n/g, /\n/g, SENTENCE_BREAK];
    const split = (range, level) => {
      if (range.words <= limit) return [range];
      if (level === levels.length) return wordRanges(text, range, limit);
      const out = [];
      let small = [];
      const flush = () => { out.push(...packRanges(small, limit)); small = []; };
      for (const part of splitRange(text, range.s, range.e, levels[level])) {
        if (part.words <= limit) { small.push(part); continue; }
        flush();
        out.push(...split(part, level + 1));
      }
      flush();
      return out;
    };
    return toChunks(text, split({ s: 0, e: text.length, words: countWords(text) }, 0));
  }

  /**
   * Semantic splitting: compare the sentences just before each gap with those just after it,
   * and cut at the `cutPercent` of gaps where the topic changes most.
   * Real systems compare embeddings. This uses word counts so it runs offline and instantly.
   */
  function chunkSemantic(text, cutPercent) {
    const WINDOW = 2;
    const sentences = splitRange(text, 0, text.length, SENTENCE_BREAK);
    const tokens = sentences.map((r) => tokenize(text.slice(r.s, r.e)));
    const df = new Map();
    for (const t of tokens) for (const w of new Set(t)) df.set(w, (df.get(w) || 0) + 1);
    // Sparse vectors: a long document has thousands of sentences and words.
    const vector = (from, to) => {
      const v = new Map();
      for (let i = Math.max(0, from); i < Math.min(tokens.length, to); i++) {
        for (const w of tokens[i]) v.set(w, (v.get(w) || 0) + Math.log(1 + sentences.length / df.get(w)));
      }
      return v;
    };
    const length = (v) => Math.sqrt([...v.values()].reduce((sum, x) => sum + x * x, 0));
    const gaps = [];
    for (let i = 1; i < sentences.length; i++) {
      const before = vector(i - WINDOW, i);
      const after = vector(i, i + WINDOW);
      let shared = 0;
      for (const [w, x] of before) shared += x * (after.get(w) || 0);
      // Equal scores are common with word counts: a paragraph break is the better place to cut.
      const newParagraph = /\n\s*\n/.test(text.slice(sentences[i - 1].e, sentences[i].s));
      gaps.push({ i, similarity: shared / (length(before) * length(after) || 1), newParagraph });
    }
    gaps.sort((a, b) => a.similarity - b.similarity || b.newParagraph - a.newParagraph || a.i - b.i);
    const cuts = new Set(gaps.slice(0, Math.round((gaps.length * cutPercent) / 100)).map((g) => g.i));
    const ranges = [];
    sentences.forEach((r, i) => {
      if (!i || cuts.has(i)) ranges.push({ ...r });
      else ranges[ranges.length - 1].e = r.e;
    });
    return toChunks(text, ranges);
  }

  /** settings: { mode, size, overlap, cut }. size is in words; cut is a percentage (semantic only). */
  function chunkText(text, settings) {
    if (!text || !text.trim()) return [];
    switch (settings.mode) {
      case 'section': return chunkBySection(text);
      case 'sentence': return chunkBySentence(text, settings.size);
      case 'recursive': return chunkRecursive(text, settings.size);
      case 'semantic': return chunkSemantic(text, settings.cut ?? 20);
      default: return chunkFixed(text, settings.size, settings.overlap);
    }
  }

  /** Which chunks touch the character range [start, end)? And does one chunk hold all of it? */
  function rangeCoverage(chunks, start, end) {
    const whole = chunks.findIndex((c) => c.charStart <= start && c.charEnd >= end);
    const touching = chunks.filter((c) => c.charEnd > start && c.charStart < end).map((c) => c.id);
    return { whole, touching };
  }

  // ---------- Vectors ----------
  function dot(a, b) {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += a[i] * b[i];
    return s;
  }

  function normalize(v) {
    const len = Math.sqrt(dot(v, v));
    if (!len) return v.slice();
    return v.map((x) => x / len);
  }

  /** Cosine similarity. Vectors from this module are already unit length, but this stays safe either way. */
  function cosine(a, b) {
    const la = Math.sqrt(dot(a, a));
    const lb = Math.sqrt(dot(b, b));
    if (!la || !lb) return 0;
    return dot(a, b) / (la * lb);
  }

  /**
   * A local, explainable embedder: TF-IDF over the words in the chunks.
   * One dimension per word. It only matches shared words: no synonyms.
   * That limitation is on purpose: the lesson contrasts it with a real embedding model.
   */
  function createLocalEmbedder(texts) {
    const docs = texts.map(tokenize);
    const df = new Map();
    for (const toks of docs) for (const t of new Set(toks)) df.set(t, (df.get(t) || 0) + 1);
    const vocab = [...df.keys()].sort();
    const index = new Map(vocab.map((w, i) => [w, i]));
    const n = docs.length;
    const idf = vocab.map((w) => Math.log((n + 1) / (df.get(w) + 1)) + 1);

    function embedTokens(toks) {
      const v = new Array(vocab.length).fill(0);
      for (const t of toks) {
        const i = index.get(t);
        if (i !== undefined) v[i] += 1;
      }
      for (let i = 0; i < v.length; i++) if (v[i]) v[i] = (1 + Math.log(v[i])) * idf[i];
      return normalize(v);
    }

    return {
      vocab,
      vectors: docs.map(embedTokens),
      embed: (text) => embedTokens(tokenize(text)),
      /** Words of `text` the embedder knows, and the ones it has never seen. */
      explain(text) {
        const toks = tokenize(text);
        return {
          known: [...new Set(toks.filter((t) => index.has(t)))],
          unknown: [...new Set(toks.filter((t) => !index.has(t)))],
        };
      },
      /** The heaviest dimensions of a vector, as words: what the vector "is about". */
      topTerms(vec, k) {
        return vec
          .map((w, i) => ({ term: vocab[i], weight: w }))
          .filter((x) => x.weight > 0)
          .sort((a, b) => b.weight - a.weight)
          .slice(0, k);
      },
    };
  }

  /** Rank every chunk against the query vector. */
  /** The numbers behind comparing two vectors, one step at a time. */
  function vectorMath(a, b) {
    const d = dot(a, b);
    const lenA = Math.sqrt(dot(a, a));
    const lenB = Math.sqrt(dot(b, b));
    const cos = lenA && lenB ? Math.min(1, Math.max(-1, d / (lenA * lenB))) : 0;
    return {
      dot: d, lenA, lenB, cosine: cos,
      angle: lenA && lenB ? (Math.acos(cos) * 180) / Math.PI : null,
      distance: Math.sqrt(a.reduce((sum, x, i) => sum + (x - b[i]) ** 2, 0)),
    };
  }

  /**
   * Turns two texts into word vectors and keeps every intermediate number, for teaching.
   * method: 'onehot' (is the word there?), 'counts' (how often?) or 'tfidf' (how often, and
   * how rare in `corpus`?). TF-IDF uses the same formula as createLocalEmbedder.
   */
  function compareTexts(a, b, method, corpus) {
    const tally = (text) => {
      const m = new Map();
      for (const t of tokenize(text)) m.set(t, (m.get(t) || 0) + 1);
      return m;
    };
    const ta = tally(a);
    const tb = tally(b);
    const docs = corpus.map((t) => new Set(tokenize(t)));
    const labels = new Map(); // show "Sundays", not the stem "sunday"
    for (const raw of `${a} ${b}`.split(/[\s-]+/)) {
      for (const t of tokenize(raw)) if (!labels.has(t)) labels.set(t, raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''));
    }
    const rows = [...new Set([...ta.keys(), ...tb.keys()])].map((term) => {
      const df = docs.filter((d) => d.has(term)).length;
      const idf = df ? Math.log((docs.length + 1) / (df + 1)) + 1 : 0; // never seen: no slot in the vector
      const weigh = (tf) => {
        if (!tf) return 0;
        if (method === 'onehot') return 1;
        return method === 'counts' ? tf : (1 + Math.log(tf)) * idf;
      };
      const wa = weigh(ta.get(term));
      const wb = weigh(tb.get(term));
      return { term, label: labels.get(term), a: wa, b: wb, product: wa * wb, tfA: ta.get(term) || 0, tfB: tb.get(term) || 0, df, idf };
    });
    return { rows, docs: docs.length, ...vectorMath(rows.map((r) => r.a), rows.map((r) => r.b)) };
  }

  function rank(queryVec, vectors) {
    return vectors
      .map((v, index) => ({ index, score: cosine(queryVec, v) }))
      .sort((a, b) => b.score - a.score);
  }

  // ---------- 2D map (PCA through the Gram matrix) ----------
  /**
   * Projects vectors onto their top two principal components.
   * Uses the n x n Gram matrix, so cost depends on the number of chunks, not on vector size
   * (embedding models give 768 to 3072 numbers per vector).
   */
  function pca2(vectors) {
    const n = vectors.length;
    if (n === 0) return { points: [], project: () => [0, 0] };
    const d = vectors[0].length;
    const mean = new Array(d).fill(0);
    for (const v of vectors) for (let j = 0; j < d; j++) mean[j] += v[j] / n;
    const X = vectors.map((v) => v.map((x, j) => x - mean[j]));
    const G = X.map((a) => X.map((b) => dot(a, b)));

    const comps = [];
    for (let c = 0; c < 2; c++) {
      let u = Array.from({ length: n }, (_, i) => ((i * 7 + c * 3) % 11) + 1);
      u = normalize(u);
      let lambda = 0;
      for (let it = 0; it < 200; it++) {
        const next = G.map((row) => dot(row, u));
        lambda = Math.sqrt(dot(next, next));
        if (lambda < 1e-12) break;
        u = next.map((x) => x / lambda);
      }
      if (lambda < 1e-12) { comps.push(new Array(d).fill(0)); continue; }
      // Remove this component so the next pass finds the second one.
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) G[i][j] -= lambda * u[i] * u[j];
      const v = new Array(d).fill(0);
      const scale = 1 / Math.sqrt(lambda);
      for (let i = 0; i < n; i++) for (let j = 0; j < d; j++) v[j] += X[i][j] * u[i] * scale;
      comps.push(v);
    }

    const project = (vec) => {
      const centered = vec.map((x, j) => x - mean[j]);
      return [dot(centered, comps[0]), dot(centered, comps[1])];
    };
    return { points: vectors.map(project), project };
  }

  // ---------- Augment ----------
  function buildPrompt({ question, chunks, numbered, allowUnknown }) {
    const rules = ['Answer the question using only the context below.'];
    if (allowUnknown) rules.push('If the context does not contain the answer, say you don\u2019t know.');
    if (numbered) rules.push('After each fact, cite its source number like [1].');
    rules.push('Keep the answer short.');
    const context = chunks
      .map((c, i) => (numbered ? `[${i + 1}] ${c.text}` : c.text))
      .join('\n\n');
    return {
      system: rules.join(' '),
      user: `Context:\n${context}\n\nQuestion: ${question}`,
    };
  }

  // ---------- Reranking ----------
  /** BM25 keyword scores, one per text. k1 limits how much repeats help; b corrects for length. */
  function bm25(query, texts, k1 = 1.5, b = 0.75) {
    const docs = texts.map(tokenize);
    const avg = docs.reduce((sum, d) => sum + d.length, 0) / (docs.length || 1) || 1;
    const terms = [...new Set(tokenize(query))].map((t) => {
      const df = docs.filter((d) => d.includes(t)).length;
      return { t, idf: Math.log(1 + (docs.length - df + 0.5) / (df + 0.5)) };
    });
    return docs.map((d) => terms.reduce((sum, { t, idf }) => {
      const tf = d.filter((x) => x === t).length;
      return sum + (idf * tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * d.length) / avg));
    }, 0));
  }

  const RRF_K = 60;

  /**
   * Reorders search results. ranked: [{ index, score, ... }], best first.
   * method: 'none', 'hybrid' (reciprocal rank fusion of vector and BM25 order) or
   * 'mmr' (maximal marginal relevance: relevant, but unlike what is already picked).
   * `score` stays the vector score; `was` is the old position and `why` holds the numbers used.
   */
  function rerank(method, ranked, { question, texts, vectors, lambda = 0.7 }) {
    const items = ranked.map((r, i) => ({ ...r, was: i + 1 }));
    if (method === 'hybrid') {
      const keyword = bm25(question, texts);
      const keywordRank = new Map(items.map((r) => r.index).filter((i) => keyword[i] > 0)
        .sort((x, y) => keyword[y] - keyword[x]).map((index, i) => [index, i + 1]));
      return items.map((r) => {
        // A score of 0 means "no match", so that list doesn't get a vote.
        const v = r.score > 0 ? r.was : null;
        const k = keywordRank.get(r.index) || null;
        const rerankScore = (v ? 1 / (RRF_K + v) : 0) + (k ? 1 / (RRF_K + k) : 0);
        return { ...r, rerankScore, why: { vector: v, keyword: k } };
      }).sort((x, y) => y.rerankScore - x.rerankScore || x.was - y.was);
    }
    if (method === 'mmr') {
      const left = [...items];
      const out = [];
      while (left.length) {
        const scored = left.map((r) => {
          const overlap = out.length ? Math.max(...out.map((o) => cosine(vectors[o.index], vectors[r.index]))) : 0;
          return { ...r, rerankScore: lambda * r.score - (1 - lambda) * overlap, why: { overlap } };
        });
        const best = scored.reduce((x, y) => (y.rerankScore > x.rerankScore ? y : x));
        out.push(best);
        left.splice(left.findIndex((r) => r.index === best.index), 1);
      }
      return out;
    }
    return items;
  }

  /** Reads a model's ranking like "[3, 1, 2]" (1-based). Returns null if there is none to read. */
  function parseRanking(text, count) {
    const m = /\[\s*\d+(?:\s*,\s*\d+)*\s*\]/.exec(text);
    if (!m) return null;
    const order = [...new Set(JSON.parse(m[0].replace(/\b0+(?=\d)/g, '')))].filter((n) => n >= 1 && n <= count).map((n) => n - 1);
    if (!order.length) return null;
    for (let i = 0; i < count; i++) if (!order.includes(i)) order.push(i); // keep what the model left out
    return order;
  }

  // ---------- Offline generator ----------
  /**
   * Without an API key we cannot write an answer, so we do what the earliest
   * QA systems did: return the retrieved sentence that shares the most words with the question.
   */
  function pickAnswerSentence(question, retrieved, minScore) {
    const q = new Set(tokenize(question));
    const hitsIn = (toks) => toks.filter((t) => q.has(t)).length;
    let best = null;
    let underHeading = null;
    retrieved.forEach((r, rankIndex) => {
      if (r.score < minScore) return;
      const sentences = splitSentences(r.text);
      sentences.forEach((sentence, i) => {
        const toks = tokenize(sentence);
        const hits = hitsIn(toks);
        if (!hits) return;
        // A heading like "Payday." matches the question but answers nothing. The sentence
        // after it might, so keep that in case no full sentence matches.
        if (countWords(sentence) < 4) {
          if (!underHeading && sentences[i + 1]) underHeading = { sentence: sentences[i + 1], source: rankIndex + 1, score: r.score };
          return;
        }
        const score = hits / Math.sqrt(toks.length) + r.score * 0.5;
        if (!best || score > best.score) best = { sentence, source: rankIndex + 1, score };
      });
    });
    return best || underHeading;
  }

  const api = {
    tokenize, stem, splitSentences, estimateTokens,
    chunkFixed, chunkBySection, chunkBySentence, chunkRecursive, chunkSemantic, chunkText, rangeCoverage,
    dot, normalize, cosine, createLocalEmbedder, vectorMath, compareTexts, rank, pca2,
    bm25, rerank, parseRanking, RRF_K,
    buildPrompt, pickAnswerSentence,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RAG = api;
})(typeof window !== 'undefined' ? window : globalThis);
