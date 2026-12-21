const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_TIMEOUT_MS = 120_000;
const DEFAULT_MAX_RESPONSE_BYTES = 1_000_000;
const MAX_RESPONSE_BYTES = 16_000_000;
const MAX_MESSAGES = 64;
const MAX_MESSAGE_CONTENT_CHARS = 1_000_000;
const MAX_MODEL_CHARS = 256;

export const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434/api/chat';
export const DEFAULT_OMNIROUTE_URL = 'http://127.0.0.1:20128/v1/chat/completions';

export class ModelProviderError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'ModelProviderError';
    this.code = code;
    this.details = details;
  }
}

function configError(message) {
  return new ModelProviderError('provider_config_invalid', message);
}

function assertEnabled(enabled) {
  if (typeof enabled !== 'boolean') throw configError('enabled must be a boolean');
  return enabled;
}

function assertPositiveInteger(value, label, { max }) {
  if (!Number.isSafeInteger(value) || value < 1 || value > max) throw configError(`${label} is outside the safety bounds`);
  return value;
}

function headerValue(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === 'function') return headers.get(name);
  if (typeof headers === 'object') {
    const key = Object.keys(headers).find((candidate) => candidate.toLowerCase() === name.toLowerCase());
    return key ? headers[key] : null;
  }
  return null;
}

function isLoopbackHost(hostname) {
  return LOOPBACK_HOSTS.has(hostname.toLowerCase());
}

export function validateProviderUrl(value, expectedPath) {
  let url;
  try { url = new URL(value); } catch { throw configError('provider URL is invalid'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw configError('provider URL must use HTTP or HTTPS');
  if (url.username || url.password) throw configError('provider URL must not contain credentials');
  if (url.search || url.hash) throw configError('provider URL must not contain query or fragment state');
  if (url.protocol === 'http:' && !isLoopbackHost(url.hostname)) throw configError('non-loopback provider URLs must use HTTPS');
  if (expectedPath && url.pathname !== expectedPath) throw configError(`provider URL must use path ${expectedPath}`);
  return url.href;
}

function validateCredential(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > 4096) throw configError('provider credential is invalid');
  return value;
}

function normalizeMessages(messages) {
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > MAX_MESSAGES) {
    throw new ModelProviderError('invalid_request', `messages must contain between 1 and ${MAX_MESSAGES} items`);
  }
  return messages.map((message) => {
    if (!message || typeof message !== 'object' || Array.isArray(message)) throw new ModelProviderError('invalid_request', 'each message must be an object');
    if (!['system', 'user', 'assistant', 'tool'].includes(message.role) || typeof message.content !== 'string') {
      throw new ModelProviderError('invalid_request', 'each message requires a supported role and string content');
    }
    if (message.content.length > MAX_MESSAGE_CONTENT_CHARS) throw new ModelProviderError('invalid_request', 'message content exceeds the safety limit');
    return { role: message.role, content: message.content };
  });
}

function normalizeRequest(request, defaultModel) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) throw new ModelProviderError('invalid_request', 'request must be an object');
  const model = request.model ?? defaultModel;
  if (typeof model !== 'string' || model.length < 1 || model.length > MAX_MODEL_CHARS) throw new ModelProviderError('invalid_request', 'model is invalid');
  const messages = normalizeMessages(request.messages);
  const maxTokens = request.max_tokens === undefined ? undefined : request.max_tokens;
  if (maxTokens !== undefined && (!Number.isSafeInteger(maxTokens) || maxTokens < 1 || maxTokens > 1_000_000)) throw new ModelProviderError('invalid_request', 'max_tokens is invalid');
  const temperature = request.temperature === undefined ? undefined : request.temperature;
  if (temperature !== undefined && (typeof temperature !== 'number' || !Number.isFinite(temperature) || temperature < 0 || temperature > 2)) throw new ModelProviderError('invalid_request', 'temperature is invalid');
  return { model, messages, maxTokens, temperature, signal: request.signal };
}

function textContent(value) {
  if (typeof value === 'string') return value;
  if (!Array.isArray(value)) return null;
  const parts = value.map((part) => {
    if (typeof part === 'string') return part;
    if (part && typeof part === 'object' && part.type === 'text' && typeof part.text === 'string') return part.text;
    return null;
  });
  return parts.every((part) => part !== null) ? parts.join('') : null;
}

function tokenCount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function usage(promptTokens, completionTokens, totalTokens) {
  const prompt = tokenCount(promptTokens);
  const completion = tokenCount(completionTokens);
  const total = tokenCount(totalTokens) || prompt + completion;
  return { prompt_tokens: prompt, completion_tokens: completion, total_tokens: total };
}

export function normalizeOllamaResponse(payload) {
  const content = textContent(payload?.message?.content);
  if (content === null) throw new ModelProviderError('provider_response_invalid', 'Ollama returned no assistant content');
  return {
    content,
    model: typeof payload.model === 'string' ? payload.model : undefined,
    finish_reason: payload.done === false ? null : 'stop',
    usage: usage(payload.prompt_eval_count, payload.eval_count, payload.prompt_eval_count + payload.eval_count),
    cost_cents: 0
  };
}

export function normalizeOpenAIResponse(payload) {
  const choice = Array.isArray(payload?.choices) ? payload.choices[0] : null;
  const content = textContent(choice?.message?.content ?? choice?.text);
  if (content === null) throw new ModelProviderError('provider_response_invalid', 'OpenAI-compatible provider returned no assistant content');
  const reportedUsage = payload.usage && typeof payload.usage === 'object' ? payload.usage : {};
  return {
    content,
    model: typeof payload.model === 'string' ? payload.model : undefined,
    finish_reason: choice.finish_reason ?? 'stop',
    usage: usage(reportedUsage.prompt_tokens, reportedUsage.completion_tokens, reportedUsage.total_tokens),
    cost_cents: 0
  };
}

function byteLength(value) {
  return typeof Buffer === 'undefined' ? new TextEncoder().encode(value).byteLength : Buffer.byteLength(value, 'utf8');
}

async function readResponseText(response, maxResponseBytes) {
  const declaredLength = Number(headerValue(response?.headers, 'content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > maxResponseBytes) throw new ModelProviderError('provider_response_too_large', 'provider response exceeded the safety limit');
  if (response?.body?.getReader) {
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = value instanceof Uint8Array ? value : new TextEncoder().encode(String(value));
        size += chunk.byteLength;
        if (size > maxResponseBytes) throw new ModelProviderError('provider_response_too_large', 'provider response exceeded the safety limit');
        chunks.push(chunk);
      }
    } finally { reader.releaseLock?.(); }
    const bytes = chunks.reduce((total, chunk) => total + chunk.byteLength, 0);
    if (typeof Buffer !== 'undefined') return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString('utf8');
    const combined = new Uint8Array(bytes);
    let offset = 0;
    for (const chunk of chunks) { combined.set(chunk, offset); offset += chunk.byteLength; }
    return new TextDecoder().decode(combined);
  }
  if (typeof response?.text !== 'function') throw new ModelProviderError('provider_response_invalid', 'provider response has no readable body');
  const raw = await response.text();
  if (typeof raw !== 'string' || byteLength(raw) > maxResponseBytes) throw new ModelProviderError('provider_response_too_large', 'provider response exceeded the safety limit');
  return raw;
}

function createAbortContext(timeoutMs, callerSignal) {
  if (callerSignal !== undefined && (!callerSignal || typeof callerSignal.addEventListener !== 'function')) throw new ModelProviderError('invalid_request', 'signal must be an AbortSignal');
  const controller = new AbortController();
  let reason = null;
  const onCallerAbort = () => { reason = 'caller'; controller.abort(); };
  if (callerSignal?.aborted) onCallerAbort();
  else callerSignal?.addEventListener('abort', onCallerAbort, { once: true });
  const timer = setTimeout(() => { reason = 'timeout'; controller.abort(); }, timeoutMs);
  return {
    signal: controller.signal,
    getReason: () => reason,
    cleanup() { clearTimeout(timer); callerSignal?.removeEventListener?.('abort', onCallerAbort); }
  };
}

function abortPromise(signal, getReason) {
  return new Promise((_, reject) => {
    const rejectAbort = () => reject(new ModelProviderError(getReason() === 'timeout' ? 'provider_timeout' : 'provider_aborted', getReason() === 'timeout' ? 'provider request timed out' : 'provider request was aborted'));
    if (signal.aborted) rejectAbort();
    else signal.addEventListener('abort', rejectAbort, { once: true });
  });
}

function responseIsOk(response) {
  return typeof response?.ok === 'boolean' ? response.ok : Number(response?.status) >= 200 && Number(response?.status) < 300;
}

function createAdapter({ id, url, expectedPath, enabled = false, fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS, maxResponseBytes = DEFAULT_MAX_RESPONSE_BYTES, apiKey = null, defaultModel = undefined, requestBody, normalize, streamRequestBody = null, streamChunk = null }) {
  const active = assertEnabled(enabled);
  const endpoint = validateProviderUrl(url, expectedPath);
  if (typeof fetchImpl !== 'function') throw configError('adapter requires a fetch implementation');
  assertPositiveInteger(timeoutMs, 'timeout', { max: MAX_TIMEOUT_MS });
  assertPositiveInteger(maxResponseBytes, 'maximum response size', { max: MAX_RESPONSE_BYTES });
  const credential = validateCredential(apiKey);
  if (defaultModel !== undefined && (typeof defaultModel !== 'string' || defaultModel.length < 1 || defaultModel.length > MAX_MODEL_CHARS)) throw configError('default model is invalid');

  async function complete(request = {}) {
    if (!active) throw new ModelProviderError('provider_disabled', `${id} provider is disabled`);
    const normalized = normalizeRequest(request, defaultModel);
    const abortContext = createAbortContext(timeoutMs, normalized.signal);
    if (abortContext.signal.aborted) {
      abortContext.cleanup();
      throw new ModelProviderError('provider_aborted', 'provider request was aborted');
    }
    const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
    if (credential) headers.Authorization = `Bearer ${credential}`;
    try {
      const requestOptions = {
        method: 'POST',
        headers,
        body: JSON.stringify(requestBody(normalized)),
        signal: abortContext.signal,
        redirect: 'error'
      };
      const response = await Promise.race([fetchImpl(endpoint, requestOptions), abortPromise(abortContext.signal, abortContext.getReason)]);
      const raw = await Promise.race([readResponseText(response, maxResponseBytes), abortPromise(abortContext.signal, abortContext.getReason)]);
      let payload;
      try { payload = raw ? JSON.parse(raw) : null; } catch { throw new ModelProviderError('provider_response_invalid', 'provider returned invalid JSON'); }
      if (!responseIsOk(response)) throw new ModelProviderError('provider_request_failed', 'provider request failed', { provider: id, status: Number(response?.status) || 0 });
      return normalize(payload);
    } catch (error) {
      if (error instanceof ModelProviderError) throw error;
      if (abortContext.getReason() === 'caller') throw new ModelProviderError('provider_aborted', 'provider request was aborted');
      if (abortContext.getReason() === 'timeout' || error?.name === 'AbortError') throw new ModelProviderError('provider_timeout', 'provider request timed out');
      throw new ModelProviderError('provider_unavailable', 'provider is unavailable', { provider: id });
    } finally { abortContext.cleanup(); }
  }

  async function* stream(request = {}) {
    if (!active) throw new ModelProviderError('provider_disabled', `${id} provider is disabled`);
    if (!streamRequestBody || !streamChunk) throw new ModelProviderError('provider_stream_unsupported', `${id} streaming is not supported`);
    const normalized = normalizeRequest(request, defaultModel);
    const abortContext = createAbortContext(timeoutMs, normalized.signal);
    const headers = { Accept: 'application/x-ndjson', 'Content-Type': 'application/json' };
    if (credential) headers.Authorization = `Bearer ${credential}`;
    try {
      const response = await Promise.race([fetchImpl(endpoint, { method: 'POST', headers, body: JSON.stringify(streamRequestBody(normalized)), signal: abortContext.signal, redirect: 'error' }), abortPromise(abortContext.signal, abortContext.getReason)]);
      if (!responseIsOk(response) || !response.body?.getReader) throw new ModelProviderError('provider_request_failed', 'provider streaming request failed', { provider: id, status: Number(response?.status) || 0 });
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let bytes = 0;
      try {
        while (true) {
          const { done, value } = await Promise.race([reader.read(), abortPromise(abortContext.signal, abortContext.getReason)]);
          if (done) break;
          bytes += value?.byteLength || 0;
          if (bytes > maxResponseBytes) throw new ModelProviderError('provider_response_too_large', 'provider response exceeded the safety limit');
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';
          for (const line of lines) {
            if (!line.trim()) continue;
            let payload;
            try { payload = JSON.parse(line); } catch { throw new ModelProviderError('provider_response_invalid', 'provider returned invalid streaming JSON'); }
            yield streamChunk(payload);
          }
        }
      } finally { reader.releaseLock?.(); }
    } catch (error) {
      if (error instanceof ModelProviderError) throw error;
      if (abortContext.getReason() === 'caller') throw new ModelProviderError('provider_aborted', 'provider request was aborted');
      if (abortContext.getReason() === 'timeout' || error?.name === 'AbortError') throw new ModelProviderError('provider_timeout', 'provider request timed out');
      throw new ModelProviderError('provider_unavailable', 'provider is unavailable', { provider: id });
    } finally { abortContext.cleanup(); }
  }

  return {
    id,
    models: defaultModel ? [defaultModel] : [],
    network: 'loopback-or-https',
    credentials: credential ? 'server-side bearer credential' : 'not_applicable',
    enabled: active,
    url: endpoint,
    complete,
    ...(streamRequestBody && streamChunk ? { stream } : {})
  };
}

export function createOllamaAdapter({ url = DEFAULT_OLLAMA_URL, enabled = false, fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS, maxResponseBytes = DEFAULT_MAX_RESPONSE_BYTES, defaultModel, model, apiKey } = {}) {
  return createAdapter({
    id: 'ollama',
    url,
    expectedPath: '/api/chat',
    enabled,
    fetchImpl,
    timeoutMs,
    maxResponseBytes,
    apiKey,
    defaultModel: defaultModel ?? model,
    requestBody: ({ model: requestModel, messages, maxTokens, temperature }) => ({
      model: requestModel,
      messages,
      stream: false,
      ...(maxTokens === undefined && temperature === undefined ? {} : { options: { ...(maxTokens === undefined ? {} : { num_predict: maxTokens }), ...(temperature === undefined ? {} : { temperature }) } })
    }),
    normalize: normalizeOllamaResponse,
    streamRequestBody: ({ model: requestModel, messages, maxTokens, temperature }) => ({
      model: requestModel,
      messages,
      stream: true,
      ...(maxTokens === undefined && temperature === undefined ? {} : { options: { ...(maxTokens === undefined ? {} : { num_predict: maxTokens }), ...(temperature === undefined ? {} : { temperature }) } })
    }),
    streamChunk: (payload) => ({ content: textContent(payload?.message?.content) || '', model: typeof payload?.model === 'string' ? payload.model : undefined, finish_reason: payload?.done ? 'stop' : null, done: payload?.done === true, usage: usage(payload?.prompt_eval_count, payload?.eval_count, payload?.prompt_eval_count + payload?.eval_count), cost_cents: 0 })
  });
}

export function createOmniRouteAdapter({ url = DEFAULT_OMNIROUTE_URL, enabled = false, fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS, maxResponseBytes = DEFAULT_MAX_RESPONSE_BYTES, defaultModel, model, apiKey, token } = {}) {
  return createAdapter({
    id: 'omniroute',
    url,
    expectedPath: '/v1/chat/completions',
    enabled,
    fetchImpl,
    timeoutMs,
    maxResponseBytes,
    apiKey: apiKey ?? token,
    defaultModel: defaultModel ?? model,
    requestBody: ({ model: requestModel, messages, maxTokens, temperature }) => ({
      model: requestModel,
      messages,
      stream: false,
      ...(maxTokens === undefined ? {} : { max_tokens: maxTokens }),
      ...(temperature === undefined ? {} : { temperature })
    }),
    normalize: normalizeOpenAIResponse
  });
}

export const createOmnirouteAdapter = createOmniRouteAdapter;
