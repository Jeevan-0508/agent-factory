import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_OLLAMA_URL,
  DEFAULT_OMNIROUTE_URL,
  ModelProviderError,
  createOllamaAdapter,
  createOmniRouteAdapter,
  normalizeOllamaResponse,
  normalizeOpenAIResponse,
  validateProviderUrl
} from '../../server/model-providers.mjs';

function response(status, body, headers = {}) {
  const raw = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get(name) { return headers[name.toLowerCase()] ?? null; } },
    text: async () => raw
  };
}

test('real adapters are disabled by default and do not call fetch', async () => {
  let calls = 0;
  const ollama = createOllamaAdapter({ fetchImpl: async () => { calls += 1; return response(200, {}); } });
  const omniRoute = createOmniRouteAdapter({ fetchImpl: async () => { calls += 1; return response(200, {}); } });
  assert.equal(ollama.enabled, false);
  assert.equal(omniRoute.enabled, false);
  await assert.rejects(ollama.complete({ model: 'llama3', messages: [{ role: 'user', content: 'hello' }] }), (error) => error.code === 'provider_disabled');
  await assert.rejects(omniRoute.complete({ model: 'router-model', messages: [{ role: 'user', content: 'hello' }] }), (error) => error.code === 'provider_disabled');
  assert.equal(calls, 0);
});

test('URL validation permits loopback HTTP and HTTPS but rejects unsafe HTTP and URL state', () => {
  assert.equal(validateProviderUrl(DEFAULT_OLLAMA_URL, '/api/chat'), DEFAULT_OLLAMA_URL);
  assert.equal(validateProviderUrl('https://models.example.test/api/chat', '/api/chat'), 'https://models.example.test/api/chat');
  for (const url of [
    'http://models.example.test/api/chat',
    'file:///api/chat',
    'http://user:pass@127.0.0.1:11434/api/chat',
    'http://127.0.0.1:11434/api/chat?stream=true',
    'http://127.0.0.1:11434/other'
  ]) assert.throws(() => validateProviderUrl(url, '/api/chat'), (error) => error.code === 'provider_config_invalid');
});

test('enabled Ollama adapter sends the native non-streaming request and normalizes its response', async () => {
  const calls = [];
  const adapter = createOllamaAdapter({ enabled: true, defaultModel: 'llama3.2', fetchImpl: async (url, options) => {
    calls.push({ url, options });
    return response(200, { model: 'llama3.2', message: { role: 'assistant', content: 'hello from Ollama' }, done: true, prompt_eval_count: 7, eval_count: 4 });
  } });
  const result = await adapter.complete({ messages: [{ role: 'user', content: 'hello' }], max_tokens: 32, temperature: 0.2 });
  assert.deepEqual(result, { content: 'hello from Ollama', model: 'llama3.2', finish_reason: 'stop', usage: { prompt_tokens: 7, completion_tokens: 4, total_tokens: 11 }, cost_cents: 0 });
  assert.equal(calls[0].url, DEFAULT_OLLAMA_URL);
  assert.deepEqual(JSON.parse(calls[0].options.body), { model: 'llama3.2', messages: [{ role: 'user', content: 'hello' }], stream: false, options: { num_predict: 32, temperature: 0.2 } });
  assert.equal(calls[0].options.redirect, 'error');
  assert.equal(calls[0].options.signal instanceof AbortSignal, true);
});

test('enabled Ollama adapter parses bounded native streaming NDJSON', async () => {
  const calls = [];
  const lines = [
    JSON.stringify({ model: 'llama3.2', message: { content: 'hello ' }, done: false }),
    JSON.stringify({ model: 'llama3.2', message: { content: 'stream' }, done: false }),
    JSON.stringify({ model: 'llama3.2', message: { content: '' }, done: true, prompt_eval_count: 7, eval_count: 2 })
  ].join('\n') + '\n';
  const adapter = createOllamaAdapter({ enabled: true, defaultModel: 'llama3.2', fetchImpl: async (url, options) => {
    calls.push({ url, options });
    return { ok: true, status: 200, body: new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode(lines)); controller.close(); } }) };
  } });
  const chunks = [];
  for await (const chunk of adapter.stream({ messages: [{ role: 'user', content: 'hello' }], max_tokens: 32, temperature: 0.2 })) chunks.push(chunk);
  assert.deepEqual(chunks.map((chunk) => chunk.content), ['hello ', 'stream', '']);
  assert.equal(chunks.at(-1).finish_reason, 'stop');
  assert.deepEqual(JSON.parse(calls[0].options.body), { model: 'llama3.2', messages: [{ role: 'user', content: 'hello' }], stream: true, options: { num_predict: 32, temperature: 0.2 } });
  assert.equal(calls[0].options.signal instanceof AbortSignal, true);
});

test('enabled OmniRoute adapter sends OpenAI-compatible requests and normalizes usage', async () => {
  const calls = [];
  const adapter = createOmniRouteAdapter({ enabled: true, defaultModel: 'router-model', apiKey: 'secret-token', fetchImpl: async (url, options) => {
    calls.push({ url, options });
    return response(200, { model: 'served-model', choices: [{ message: { role: 'assistant', content: [{ type: 'text', text: 'hello' }] }, finish_reason: 'length' }], usage: { prompt_tokens: 3, completion_tokens: 5, total_tokens: 8 } });
  } });
  const result = await adapter.complete({ messages: [{ role: 'user', content: 'hello' }], max_tokens: 16 });
  assert.equal(result.content, 'hello');
  assert.equal(result.model, 'served-model');
  assert.equal(result.finish_reason, 'length');
  assert.deepEqual(result.usage, { prompt_tokens: 3, completion_tokens: 5, total_tokens: 8 });
  assert.equal(calls[0].url, DEFAULT_OMNIROUTE_URL);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer secret-token');
  assert.equal(JSON.stringify(adapter).includes('secret-token'), false);
});

test('adapters pass caller abort signals and map timeouts without live calls', async () => {
  let observedSignal;
  const adapter = createOllamaAdapter({ enabled: true, timeoutMs: 20, fetchImpl: async (_url, options) => {
    observedSignal = options.signal;
    return new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => { const error = new Error('aborted'); error.name = 'AbortError'; reject(error); }));
  } });
  await assert.rejects(adapter.complete({ model: 'llama3', messages: [{ role: 'user', content: 'wait' }] }), (error) => error.code === 'provider_timeout');
  assert.equal(observedSignal.aborted, true);

  const controller = new AbortController();
  const aborted = createOllamaAdapter({ enabled: true, timeoutMs: 1_000, fetchImpl: async (_url, options) => new Promise((_resolve, reject) => {
    options.signal.addEventListener('abort', () => { const error = new Error('aborted'); error.name = 'AbortError'; reject(error); });
  }) });
  const pending = aborted.complete({ model: 'llama3', messages: [{ role: 'user', content: 'stop' }], signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, (error) => error.code === 'provider_aborted');
});

test('response limits fail closed for declared and actual oversized bodies', async () => {
  const declared = createOmniRouteAdapter({ enabled: true, maxResponseBytes: 32, fetchImpl: async () => response(200, { choices: [] }, { 'content-length': '33' }) });
  await assert.rejects(declared.complete({ model: 'router', messages: [{ role: 'user', content: 'x' }] }), (error) => error.code === 'provider_response_too_large');
  const actual = createOmniRouteAdapter({ enabled: true, maxResponseBytes: 32, fetchImpl: async () => response(200, 'x'.repeat(33)) });
  await assert.rejects(actual.complete({ model: 'router', messages: [{ role: 'user', content: 'x' }] }), (error) => error.code === 'provider_response_too_large');
});

test('malformed provider responses and HTTP failures are normalized to safe errors', async () => {
  const malformed = createOllamaAdapter({ enabled: true, fetchImpl: async () => response(200, { done: true }) });
  await assert.rejects(malformed.complete({ model: 'llama3', messages: [{ role: 'user', content: 'x' }] }), (error) => error.code === 'provider_response_invalid');
  const failed = createOmniRouteAdapter({ enabled: true, fetchImpl: async () => response(503, { error: { message: 'do not expose this' } }) });
  await assert.rejects(failed.complete({ model: 'router', messages: [{ role: 'user', content: 'x' }] }), (error) => error.code === 'provider_request_failed' && !error.message.includes('do not expose this'));
});

test('normalizers reject missing content and preserve zero-cost local semantics', () => {
  assert.throws(() => normalizeOllamaResponse({ message: {} }), (error) => error instanceof ModelProviderError && error.code === 'provider_response_invalid');
  assert.throws(() => normalizeOpenAIResponse({ choices: [] }), (error) => error instanceof ModelProviderError && error.code === 'provider_response_invalid');
  assert.equal(normalizeOpenAIResponse({ choices: [{ message: { content: 'ok' } }] }).cost_cents, 0);
});
