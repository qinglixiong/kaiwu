/**
 * G03 模型接入层 · OpenAI 兼容聊天补全供应商适配器（可注入 fetch）
 * 权威来源：OpenAI Chat Completions API（POST /chat/completions；messages / choices[0].message.content /
 *           finish_reason / usage.prompt_tokens·completion_tokens；429 速率限制、5xx 可重试、4xx 不可重试）。
 */
import { ModelGatewayError } from './errors.mjs';
import { assertChatRequest, normalizeModelCatalog, normalizeUsage } from './normalize.mjs';

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';

function parseRetryAfter(headers) {
  if (!headers) return undefined;
  let raw;
  if (typeof headers.get === 'function') raw = headers.get('retry-after');
  else raw = headers['retry-after'] ?? headers['Retry-After'];
  if (raw === undefined || raw === null) return undefined;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);
  return undefined;
}

/**
 * @param {{
 *   name: string,
 *   baseUrl?: string,
 *   apiKey: string,
 *   models: string[] | Record<string, object>,
 *   fetchImpl?: Function,
 *   timeoutMs?: number,
 * }} config
 */
export function createOpenAICompatibleProvider(config) {
  const {
    name,
    baseUrl = DEFAULT_BASE_URL,
    apiKey,
    models,
    fetchImpl = globalThis.fetch,
  } = config ?? {};
  if (typeof name !== 'string' || name.trim() === '') throw new ModelGatewayError('INVALID_CONFIG', 'provider 必须有非空 name');
  if (typeof baseUrl !== 'string' || !/^https?:\/\//.test(baseUrl)) throw new ModelGatewayError('INVALID_CONFIG', `${name}: baseUrl 必须是 http(s) 地址`);
  if (typeof apiKey !== 'string' || apiKey.trim() === '') throw new ModelGatewayError('INVALID_CONFIG', `${name}: apiKey 必须是非空字符串`);
  if (typeof fetchImpl !== 'function') throw new ModelGatewayError('INVALID_CONFIG', `${name}: fetchImpl 必须是函数`);
  const catalog = normalizeModelCatalog(models, name);
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;

  function supports(model) {
    return typeof model === 'string' && Object.prototype.hasOwnProperty.call(catalog, model);
  }

  async function chat(request) {
    assertChatRequest(request);
    const { model, messages, temperature, maxTokens } = request;
    if (!supports(model)) throw new ModelGatewayError('MODEL_NOT_SUPPORTED', `${name} 不支持模型 ${String(model)}`, { provider: name });
    const payload = {
      model,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      ...(temperature !== undefined ? { temperature } : {}),
      ...(maxTokens !== undefined ? { max_tokens: maxTokens } : {}),
    };
    let response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      throw new ModelGatewayError('PROVIDER_ERROR', `${name} 请求失败：${err?.message ?? String(err)}`, { retryable: true, provider: name, cause: err });
    }
    const status = response?.status;
    if (!Number.isInteger(status)) throw new ModelGatewayError('INVALID_RESPONSE', `${name} 响应缺少状态码`, { provider: name });
    const rawBody = typeof response.body === 'string' ? response.body : undefined;
    let data;
    if (rawBody !== undefined) {
      try { data = JSON.parse(rawBody); } catch { data = undefined; }
    } else if (response.json && typeof response.json === 'function') {
      try { data = await response.json(); } catch { data = undefined; }
    } else {
      data = response.body;
    }
    if (status < 200 || status >= 300) {
      const message = data?.error?.message ?? data?.message ?? `HTTP ${status}`;
      if (status === 429) {
        const retryAfterMs = parseRetryAfter(response.headers);
        throw new ModelGatewayError('RATE_LIMITED', `${name} 限流：${message}`, { retryable: true, status, provider: name, ...(retryAfterMs !== undefined ? { details: { retryAfterMs } } : {}) });
      }
      if (status === 400 || status === 422) throw new ModelGatewayError('INVALID_REQUEST', `${name} 拒绝请求：${message}`, { status, provider: name });
      if (status === 401 || status === 403) throw new ModelGatewayError('AUTH_FAILED', `${name} 鉴权失败：${message}`, { status, provider: name });
      if (status === 404) throw new ModelGatewayError('MODEL_NOT_SUPPORTED', `${name} 模型不存在：${message}`, { status, provider: name });
      if (status >= 500) throw new ModelGatewayError('PROVIDER_ERROR', `${name} 服务端错误：${message}`, { retryable: true, status, provider: name });
      throw new ModelGatewayError('PROVIDER_ERROR', `${name} 返回 HTTP ${status}：${message}`, { status, provider: name });
    }
    const choice = data?.choices?.[0];
    const content = choice?.message?.content;
    if (typeof content !== 'string') {
      throw new ModelGatewayError('INVALID_RESPONSE', `${name} 响应缺少 choices[0].message.content`, { provider: name });
    }
    const finishReason = choice?.finish_reason ?? 'stop';
    const usage = normalizeUsage({ prompt_tokens: data?.usage?.prompt_tokens ?? 0, completion_tokens: data?.usage?.completion_tokens ?? 0 }, { provider: name });
    return {
      provider: name,
      model: typeof data?.model === 'string' ? data.model : model,
      content,
      finishReason,
      usage,
      raw: undefined,
    };
  }

  return Object.freeze({
    name,
    endpoint,
    models: Object.freeze(catalog),
    supports,
    chat,
  });
}
