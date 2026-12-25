/**
 * G03 模型接入层 · 统一模型网关（路由、同供应商重试、跨模型降级、用量与费用、调用日志）
 * 权威来源：LiteLLM Router（同模型组重试、跨模型组 fallbacks、切冷却/限流）、OpenAI 错误分类。
 */
import { ModelGatewayError } from './errors.mjs';
import {
  buildChatPayload,
  handleChatAttemptFailure,
  recordAllProvidersFailed,
  recordChatSuccess,
  validateChatRequest,
} from './gateway-helpers.mjs';

function normalizeProviders(providers) {
  const list = Array.isArray(providers) ? providers : providers && typeof providers === 'object' ? Object.values(providers) : null;
  if (!list) throw new ModelGatewayError('INVALID_CONFIG', 'providers 必须是数组或对象');
  const seen = new Set();
  const out = [];
  for (const p of list) {
    if (!p || typeof p.chat !== 'function' || typeof p.name !== 'string' || !p.name.trim()) {
      throw new ModelGatewayError('INVALID_CONFIG', 'provider 必须有 name 与 chat 函数');
    }
    if (seen.has(p.name)) throw new ModelGatewayError('INVALID_CONFIG', `provider 名称重复：${p.name}`);
    seen.add(p.name);
    const models = p.models && typeof p.models === 'object' ? Object.keys(p.models) : [];
    out.push({ provider: p, models });
  }
  return out;
}

/**
 * @param {{
 *   providers: Array<{ name: string, models?: Record<string, object>, chat: Function, supports?: Function }>,
 *   fallbacks?: Record<string, string[]>,
 *   maxAttempts?: number,
 *   backoff?: { initialMs?: number, maxMs?: number, multiplier?: number },
 *   maxRetryAfterMs?: number,
 *   now?: () => number,
 *   sleep?: (ms: number) => Promise<void>,
 *   idPrefix?: string,
 * }} config
 */
function supportsImpl(__ctx, entry, model) {
  const { supports, models } = __ctx;

    return typeof entry.provider.supports === 'function' ? entry.provider.supports(model) : entry.models.includes(model);

}

function targetsForImpl(__ctx, model, extraFallbacks) {
  const { entries, fallbacks, supports } = __ctx;

    const modelChain = [model];
    for (const m of [...(fallbacks[model] ?? []), ...(extraFallbacks ?? [])]) {
      if (typeof m !== 'string' || m.trim() === '') throw new ModelGatewayError('INVALID_REQUEST', 'fallbacks 中的模型 id 必须是非空字符串');
      if (!modelChain.includes(m)) modelChain.push(m);
    }
    const targets = [];
    for (const m of modelChain) {
      for (const entry of entries) {
        if (supports(entry, m)) targets.push({ entry, model: m });
      }
    }
    return targets;

}

function priceOfImpl(__ctx, entry, model) {
  const { models } = __ctx;

    const p = entry.models.find((m) => m === model);
    if (!p) return {};
    return entry.provider.models?.[model] ?? {};

}

function backoffDelayImpl(__ctx, attempt, err) {
  const { initialMs, maxMs, multiplier, maxRetryAfterMs } = __ctx;

    const base = Math.min(maxMs, initialMs * multiplier ** (attempt - 1));
    const retryAfter = err?.details?.retryAfterMs;
    if (typeof retryAfter === 'number' && retryAfter > 0) return Math.max(base, Math.min(retryAfter, maxRetryAfterMs));
    return base;

}

async function chatImpl(__ctx, request, options = {}) {
  const { calls, now, sleep, idPrefix, targetsFor, priceOf, backoffDelay } = __ctx;

    const { requestedModel, attemptsAllowed } = validateChatRequest(__ctx, request, options);
    const targets = targetsFor(requestedModel, options.fallbacks);
    if (targets.length === 0) {
      throw new ModelGatewayError('NO_PROVIDER', `没有供应商支持模型 ${requestedModel}`, { details: { model: requestedModel } });
    }
    const callId = `${idPrefix}-${now().toString(36)}-${++__ctx.sequence}`;
    const startedAt = now();
    const trail = [];
    const payload = buildChatPayload(request);
    let lastError;

    for (const { entry, model } of targets) {
      for (let attempt = 1; attempt <= attemptsAllowed; attempt += 1) {
        try {
          const raw = await entry.provider.chat({ ...payload, model });
          return recordChatSuccess({ raw, entry, model, requestedModel, callId, startedAt, trail, targets, priceOf, now, calls });
        } catch (err) {
          const decision = await handleChatAttemptFailure({
            err, entry, model, attempt, trail, requestedModel, callId, startedAt, targets, attemptsAllowed, backoffDelay, sleep, now, calls,
          });
          lastError = decision.error;
          if (!decision.retry) break;
        }
      }
    }
    throw recordAllProvidersFailed({ requestedModel, trail, lastError, callId, startedAt, now, calls });

}

function modelsImpl(__ctx) {
  const { entries, models } = __ctx;

    const catalog = {};
    for (const entry of entries) {
      for (const model of entry.models) {
        catalog[model] = catalog[model] ?? [];
        catalog[model].push({ provider: entry.provider.name, ...(entry.provider.models?.[model] ?? {}) });
      }
    }
    return catalog;

}

function logImpl(__ctx, { ok, provider, limit } = {}) {
  const { calls } = __ctx;

    let rows = calls;
    if (ok !== undefined) rows = rows.filter((r) => r.ok === ok);
    if (provider !== undefined) rows = rows.filter((r) => r.provider === provider);
    if (limit !== undefined) {
      if (!Number.isInteger(limit) || limit < 0) throw new ModelGatewayError('INVALID_REQUEST', 'limit 必须是非负整数');
      rows = limit === 0 ? [] : rows.slice(-limit);
    }
    return rows.map((r) => structuredClone(r));

}

function statsImpl(__ctx) {
  const { calls } = __ctx;

    const out = { calls: calls.length, succeeded: 0, failed: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, cost: 0, byProvider: {} };
    for (const c of calls) {
      if (c.ok) {
        out.succeeded += 1;
        out.inputTokens += c.usage.inputTokens;
        out.outputTokens += c.usage.outputTokens;
        out.totalTokens += c.usage.totalTokens;
        out.cost = Math.round((out.cost + c.cost) * 1e6) / 1e6;
        out.byProvider[c.provider] = out.byProvider[c.provider] ?? { calls: 0, tokens: 0, cost: 0 };
        out.byProvider[c.provider].calls += 1;
        out.byProvider[c.provider].tokens += c.usage.totalTokens;
        out.byProvider[c.provider].cost = Math.round((out.byProvider[c.provider].cost + c.cost) * 1e6) / 1e6;
      } else {
        out.failed += 1;
      }
    }
    return out;

}

export function createModelGateway(config = {}) {
  const __ctx = {};
  const {
    providers,
    fallbacks = {},
    maxAttempts = 2,
    backoff = {},
    maxRetryAfterMs = 30000,
    now = Date.now,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
    idPrefix = 'call',
  } = config;
  const entries = normalizeProviders(providers);
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) throw new ModelGatewayError('INVALID_CONFIG', `maxAttempts 必须是正整数：${String(maxAttempts)}`);
  if (typeof now !== 'function' || typeof sleep !== 'function') throw new ModelGatewayError('INVALID_CONFIG', 'now/sleep 必须是函数');
  if (fallbacks === null || typeof fallbacks !== 'object' || Array.isArray(fallbacks)) throw new ModelGatewayError('INVALID_CONFIG', 'fallbacks 必须是 { model: [model...] } 对象');
  for (const [from, chain] of Object.entries(fallbacks)) {
    if (!Array.isArray(chain) || chain.some((m) => typeof m !== 'string' || m.trim() === '')) {
      throw new ModelGatewayError('INVALID_CONFIG', `fallbacks[${from}] 必须是模型 id 字符串数组`);
    }
  }
  const initialMs = backoff.initialMs ?? 100;
  const maxMs = backoff.maxMs ?? 1000;
  const multiplier = backoff.multiplier ?? 2;
  if (!(initialMs >= 0) || !(maxMs >= initialMs) || !(multiplier >= 1)) throw new ModelGatewayError('INVALID_CONFIG', 'backoff 参数不合法');
  if (!(maxRetryAfterMs >= 0)) throw new ModelGatewayError('INVALID_CONFIG', 'maxRetryAfterMs 必须是非负数');

  const calls = [];
  let sequence = 0;

  const supports = (...args) => supportsImpl(__ctx, ...args);

  const targetsFor = (...args) => targetsForImpl(__ctx, ...args);

  const priceOf = (...args) => priceOfImpl(__ctx, ...args);

  const backoffDelay = (...args) => backoffDelayImpl(__ctx, ...args);

  /**
   * 发起一次模型调用。targets 顺序：请求模型 → 配置 fallbacks[model] → 调用级 fallbacks；
   * 同一 target 上对可重试错误最多尝试 maxAttempts 次，耗尽后切下一个 target。
   */
  const chat = (...args) => chatImpl(__ctx, ...args);

  const models = (...args) => modelsImpl(__ctx, ...args);

  const log = (...args) => logImpl(__ctx, ...args);

  const stats = (...args) => statsImpl(__ctx, ...args);

  Object.assign(__ctx, { config, entries, initialMs, maxMs, multiplier, calls, sequence, providers, fallbacks, maxAttempts, backoff, maxRetryAfterMs, now, sleep, idPrefix, supports, targetsFor, priceOf, backoffDelay, chat, models, log, stats });
  return Object.freeze({ chat, models, log, stats });
}
