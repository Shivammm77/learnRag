/*
 * providers.js: bring-your-own-key calls, straight from the browser to the provider.
 * No server sits in between, so the key never touches anyone else's machine.
 * Every call takes a connection object; nothing here stores or logs the key.
 *
 *   conn = { provider, key, model, baseUrl, embedModel }
 *
 * baseUrl and embedModel only matter when provider is 'custom': any service that speaks
 * the OpenAI API format, which covers most hosts of open models and local servers.
 */
(function (root) {
  'use strict';

  const TIMEOUT_MS = 45000;
  const CUSTOM_TIMEOUT_MS = 120000; // a local server may load the model on the first call

  const PROVIDERS = {
    openai: {
      name: 'OpenAI',
      keyHint: 'sk-\u2026',
      keyUrl: 'https://platform.openai.com/api-keys',
      embedModel: 'text-embedding-3-small',
    },
    anthropic: {
      name: 'Anthropic',
      keyHint: 'sk-ant-\u2026',
      keyUrl: 'https://platform.claude.com/settings/keys',
      embedModel: null, // Anthropic has no embeddings endpoint: the lab uses local vectors.
      preferredModel: 'claude-opus-5-5',
    },
    gemini: {
      name: 'Google Gemini',
      keyHint: 'AIza\u2026',
      keyUrl: 'https://aistudio.google.com/apikey',
      embedModel: 'gemini-embedding-001',
    },
    custom: {
      name: 'Other',
      keyHint: 'Paste your key',
      keyUrl: null,
      embedModel: null, // chosen by the user: see embedModelOf
    },
  };

  /** Shortcuts that fill in the address. Any other OpenAI-compatible address can be typed. */
  const SERVICES = [
    { id: 'openrouter', name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', keyUrl: 'https://openrouter.ai/keys' },
    { id: 'groq', name: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', keyUrl: 'https://console.groq.com/keys' },
    { id: 'together', name: 'Together AI', baseUrl: 'https://api.together.xyz/v1', keyUrl: 'https://api.together.ai/settings/api-keys' },
    { id: 'huggingface', name: 'Hugging Face', baseUrl: 'https://router.huggingface.co/v1', keyUrl: 'https://huggingface.co/settings/tokens' },
    { id: 'mistral', name: 'Mistral', baseUrl: 'https://api.mistral.ai/v1', keyUrl: 'https://console.mistral.ai/api-keys' },
    { id: 'deepseek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', keyUrl: 'https://platform.deepseek.com/api_keys' },
    { id: 'ollama', name: 'Ollama', baseUrl: 'http://localhost:11434/v1', local: true,
      note: 'No key needed. Ollama blocks pages opened as a file, so serve this folder from localhost (see the README).' },
    { id: 'lmstudio', name: 'LM Studio', baseUrl: 'http://localhost:1234/v1', local: true,
      note: 'No key needed. Turn on CORS in LM Studio\u2019s server settings.' },
  ];

  const LOOPBACK = /^(localhost|127(\.\d+){3}|\[::1\])$/;

  /**
   * Cleans up a typed address, or throws a readable error. A key is never sent over plain
   * http to another machine, where anyone on the network could read it.
   */
  function normalizeBaseUrl(raw, key) {
    let text = String(raw || '').trim();
    if (!text) throw new ProviderError('Enter the API address first.', 0);
    if (!/^[a-z][a-z\d+.-]*:\/\//i.test(text)) {
      text = `${/^(localhost|127\.|\[::1\])/i.test(text) ? 'http' : 'https'}://${text}`;
    }
    let url;
    try { url = new URL(text); } catch (_) { throw new ProviderError('That API address isn\u2019t a valid URL.', 0); }
    if (!/^https?:$/.test(url.protocol)) throw new ProviderError('The API address must start with https:// or http://.', 0);
    if (url.username || url.password || url.search || url.hash) {
      throw new ProviderError('Use the plain API address, with no login, ? or # part.', 0);
    }
    if (url.protocol === 'http:' && key && !LOOPBACK.test(url.hostname)) {
      throw new ProviderError('Use https:// for this address. Over http://, others on the network could read your key.', 0);
    }
    // People often paste the full endpoint from the docs.
    const path = url.pathname.replace(/\/+$/, '').replace(/\/(chat\/completions|embeddings|models)$/, '');
    return url.origin + path;
  }

  const serviceFor = (baseUrl) => SERVICES.find((s) => s.baseUrl === baseUrl) || null;

  function nameOf(conn) {
    if (conn.provider !== 'custom') return PROVIDERS[conn.provider].name;
    const service = serviceFor(conn.baseUrl);
    if (service) return service.name;
    try { return new URL(conn.baseUrl).host; } catch (_) { return 'This service'; }
  }

  const embedModelOf = (conn) => (conn.provider === 'custom' ? conn.embedModel : PROVIDERS[conn.provider].embedModel) || null;

  /** Ready to answer: a model is picked, plus a key (optional for custom, as local servers need none). */
  const isReady = (conn) => Boolean(conn.model && (conn.provider === 'custom' ? conn.baseUrl : conn.key));

  class ProviderError extends Error {
    constructor(message, status) {
      super(message);
      this.name = 'ProviderError';
      this.status = status;
    }
  }

  function friendlyError(conn, status, detail) {
    const name = nameOf(conn);
    if (conn.provider === 'custom') {
      if ((status === 401 || status === 403) && !conn.key) return `${name} needs an API key.`;
      if (status === 404) return `${name} couldn\u2019t find that. Check the API address and the model name.${detail ? ` It said: ${detail}` : ''}`;
    }
    if (status === 401 || status === 403) return `${name} rejected this key. Check that you copied all of it.`;
    if (status === 400 && /api key/i.test(detail)) return `${name} rejected this key. Check that you copied all of it.`;
    if (status === 404) return `${name} doesn\u2019t offer that model to this key. Pick another model.`;
    if (status === 429) return `${name} says you\u2019ve hit a rate or spending limit. Wait a minute, or check your billing.`;
    if (status >= 500) return `${name} is having trouble right now. Try again in a moment.`;
    return detail ? `${name}: ${detail}` : `${name} returned an error (${status}).`;
  }

  /** OpenAI-compatible services disagree on the shape of an error body. */
  function errorDetail(body) {
    if (!body) return '';
    const found = [body.error && body.error.message, body.error, body.message, body.detail].find((v) => typeof v === 'string');
    return (found || '').slice(0, 300);
  }

  async function request(conn, url, options) {
    const isCustom = conn.provider === 'custom';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), isCustom ? CUSTOM_TIMEOUT_MS : TIMEOUT_MS);
    let res;
    try {
      res = await fetch(url, { ...options, signal: controller.signal });
    } catch (err) {
      const name = nameOf(conn);
      if (err.name === 'AbortError') throw new ProviderError(`${name} took too long to answer. Try again.`, 0);
      if (isCustom) throw new ProviderError(`Couldn\u2019t reach ${name}. Check the API address and that the service is running. Some services block calls from web pages (CORS).`, 0);
      throw new ProviderError(`Couldn\u2019t reach ${name}. Check your connection, or whether an extension blocks the request.`, 0);
    } finally {
      clearTimeout(timer);
    }
    let body = null;
    try { body = await res.json(); } catch (_) { /* non-JSON error bodies are handled below */ }
    if (!res.ok) {
      throw new ProviderError(friendlyError(conn, res.status, errorDetail(body)), res.status);
    }
    if (!body) throw new ProviderError(`${nameOf(conn)} didn\u2019t return JSON.${isCustom ? ' Check the API address: it often ends in /v1.' : ''}`, res.status);
    return body;
  }

  // ---------- Model lists (also how we check that a key works) ----------
  const NOT_CHAT = /(embed|tts|whisper|audio|realtime|transcribe|image|dall|moderation|search|computer|davinci|babbage|aqa|imagen|veo|learnlm)/i;

  // Custom services name models freely, so only drop ids that clearly aren't chat models.
  const EMBED_ID = /(embed|\bbge-|\be5-|\bgte-|minilm)/i;
  const CUSTOM_NOT_CHAT = /(whisper|\btts\b|transcribe|moderation|rerank)/i;

  function customHeaders(key) {
    const headers = { 'Content-Type': 'application/json' };
    if (key) headers.Authorization = `Bearer ${key}`;
    return headers;
  }

  /** Suggestions only: some services list no embedding models, or publish the list without checking the key. */
  async function listCustomModels(conn) {
    const body = await request(conn, `${conn.baseUrl}/models`, { headers: conn.key ? { Authorization: `Bearer ${conn.key}` } : {} });
    const rows = Array.isArray(body) ? body : body.data; // Together returns a bare array
    if (!Array.isArray(rows)) throw new ProviderError(`${nameOf(conn)} has no model list. Type the model name instead.`, 200);
    const ids = rows.map((m) => m && m.id).filter((id) => typeof id === 'string').sort((a, b) => a.localeCompare(b));
    return {
      chat: ids.filter((id) => !EMBED_ID.test(id) && !CUSTOM_NOT_CHAT.test(id)),
      embed: ids.filter((id) => EMBED_ID.test(id)),
    };
  }

  /** Proves the address, key and model names with the same calls the lab makes. */
  async function testCustom(conn) {
    await chat(conn, 'You are a connection test.', 'Reply with the single word OK.');
    if (conn.embedModel) await embed(conn, ['connection test']);
  }

  async function listModels(conn) {
    const { provider, key } = conn;
    if (provider === 'openai') {
      const body = await request(conn, 'https://api.openai.com/v1/models', {
        headers: { Authorization: `Bearer ${key}` },
      });
      return body.data
        .map((m) => m.id)
        .filter((id) => /^(gpt-|o\d|chatgpt-)/.test(id) && !NOT_CHAT.test(id))
        .sort(preferSmall);
    }
    if (provider === 'anthropic') {
      const body = await request(conn, 'https://api.anthropic.com/v1/models?limit=100', {
        headers: anthropicHeaders(key),
      });
      const ids = body.data.map((m) => m.id);
      const pref = PROVIDERS.anthropic.preferredModel;
      return ids.includes(pref) ? [pref, ...ids.filter((id) => id !== pref)] : ids;
    }
    if (provider === 'gemini') {
      const body = await request(conn, 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', {
        headers: { 'x-goog-api-key': key },
      });
      return body.models
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => m.name.replace(/^models\//, ''))
        .filter((id) => /^gemini/.test(id) && !NOT_CHAT.test(id))
        .sort(preferSmall);
    }
    throw new ProviderError('Unknown provider.', 0);
  }

  /** Cheap, fast models first: a teaching lab sends many tiny requests. */
  function preferSmall(a, b) {
    const score = (id) => (/(mini|flash|nano|lite)/.test(id) ? 0 : 1) + (/(preview|exp)/.test(id) ? 2 : 0);
    return score(a) - score(b) || b.localeCompare(a);
  }

  function anthropicHeaders(key) {
    return {
      'x-api-key': key,
      'anthropic-version': '2026-10-21',
      // Required for calls made from a web page. Safe here: the key is the user's own and stays in their browser.
      'anthropic-dangerous-direct-browser-access': 'true',
      'content-type': 'application/json',
    };
  }

  // ---------- Chat ----------
  /** Text of a chat message. Some models send a list of parts, or put their reasoning in <think> tags. */
  function messageText(message) {
    const content = message && message.content;
    const text = Array.isArray(content)
      ? content.filter((p) => p && p.type === 'text').map((p) => p.text || '').join('')
      : (content || '');
    return text.replace(/^\s*<think>[\s\S]*?<\/think>/, '').trim();
  }

  async function chat(conn, system, user) {
    const { provider, key, model } = conn;
    if (provider === 'custom') {
      const body = await request(conn, `${conn.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: customHeaders(key),
        body: JSON.stringify({
          model,
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        }),
      });
      const text = messageText(body.choices && body.choices[0] && body.choices[0].message);
      if (!text) throw new ProviderError(`${nameOf(conn)} returned an empty answer. Try again or use another model.`, 200);
      return text;
    }
    if (provider === 'openai') {
      const body = await request(conn, 'https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        }),
      });
      const text = body.choices && body.choices[0] && body.choices[0].message && body.choices[0].message.content;
      if (!text) throw new ProviderError('OpenAI returned an empty answer. Try again or pick another model.', 200);
      return text.trim();
    }
    if (provider === 'anthropic') {
      const body = await request(conn, 'https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: anthropicHeaders(key),
        body: JSON.stringify({ model, max_tokens: 2048, system, messages: [{ role: 'user', content: user }] }),
      });
      if (body.stop_reason === 'refusal') throw new ProviderError('Anthropic declined this request. Try rephrasing the question.', 200);
      const text = (body.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
      if (!text) throw new ProviderError('Anthropic returned an empty answer. Try again.', 200);
      return text.trim();
    }
    if (provider === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const body = await request(conn, url, {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
        }),
      });
      const parts = body.candidates && body.candidates[0] && body.candidates[0].content && body.candidates[0].content.parts;
      const text = (parts || []).map((p) => p.text || '').join('');
      if (!text) throw new ProviderError('Gemini returned no answer. It may have blocked the request. Try rephrasing.', 200);
      return text.trim();
    }
    throw new ProviderError('Unknown provider.', 0);
  }

  // ---------- Embeddings ----------
  const BATCH = 100;
  const CUSTOM_BATCH = 32; // smaller hosts often cap the batch size

  async function embed(conn, texts) {
    const size = conn.provider === 'custom' ? CUSTOM_BATCH : BATCH;
    const out = [];
    for (let i = 0; i < texts.length; i += size) {
      const batch = texts.slice(i, i + size);
      out.push(...(await embedBatch(conn, batch)));
    }
    return out;
  }

  async function embedBatch(conn, texts) {
    const { provider, key } = conn;
    if (provider === 'custom' && conn.embedModel) {
      const body = await request(conn, `${conn.baseUrl}/embeddings`, {
        method: 'POST',
        headers: customHeaders(key),
        body: JSON.stringify({ model: conn.embedModel, input: texts }),
      });
      const rows = Array.isArray(body.data) ? body.data.slice().sort((a, b) => (a.index || 0) - (b.index || 0)) : [];
      if (rows.length !== texts.length || !rows.every((d) => Array.isArray(d.embedding) && d.embedding.length)) {
        throw new ProviderError(`${nameOf(conn)} didn\u2019t return usable vectors. Check that ${conn.embedModel} is an embedding model.`, 200);
      }
      return rows.map((d) => d.embedding);
    }
    if (provider === 'openai') {
      const body = await request(conn, 'https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: PROVIDERS.openai.embedModel, input: texts }),
      });
      return body.data.slice().sort((a, b) => a.index - b.index).map((d) => d.embedding);
    }
    if (provider === 'gemini') {
      const model = `models/${PROVIDERS.gemini.embedModel}`;
      const body = await request(conn, `https://generativelanguage.googleapis.com/v1beta/${model}:batchEmbedContents`, {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ requests: texts.map((text) => ({ model, content: { parts: [{ text }] } })) }),
      });
      return body.embeddings.map((e) => e.values);
    }
    throw new ProviderError(`${nameOf(conn)} has no embeddings API.`, 0);
  }

  const api = {
    PROVIDERS, SERVICES, ProviderError,
    normalizeBaseUrl, serviceFor, nameOf, embedModelOf, isReady,
    listModels, listCustomModels, testCustom, chat, embed,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Providers = api;
})(typeof window !== 'undefined' ? window : globalThis);
