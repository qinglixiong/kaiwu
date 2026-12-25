/**
 * F03 集成层 · 防腐层适配器（Gateway / Anti-Corruption Layer）
 * 权威来源：Martin Fowler Gateway Pattern（翻译外部接口到本地词汇）、DDD Anti-Corruption Layer（隔离领域模型、封装边界翻译）。
 * 职责：外部厂商 DTO 只在本层出现；对外只暴露翻译后的本地 DTO 与统一 IntegrationError；可选幂等键重放。
 */
import { IntegrationError } from './errors.mjs';
import { createIdempotencyGuard } from './idempotency.mjs';

/**
 * @param {{
 *   name: string,
 *   call: (request: unknown) => Promise<unknown>,
 *   translateRequest?: (input: unknown) => unknown,
 *   translateResponse?: (raw: unknown) => unknown,
 *   translateError?: (err: unknown) => IntegrationError,
 *   idempotency?: ReturnType<typeof createIdempotencyGuard>,
 * }} config
 */
export function createIntegrationAdapter(config) {
  const {
    name,
    call,
    translateRequest = (x) => structuredClone(x),
    translateResponse = (x) => structuredClone(x),
    translateError,
    idempotency,
  } = config ?? {};
  if (typeof name !== 'string' || !name.trim()) throw new IntegrationError('INVALID_ARGUMENT', '适配器必须提供非空 name');
  if (typeof call !== 'function') throw new IntegrationError('INVALID_ARGUMENT', '适配器必须提供 call 函数');
  if (typeof translateRequest !== 'function' || typeof translateResponse !== 'function') {
    throw new IntegrationError('INVALID_ARGUMENT', 'translateRequest/translateResponse 必须是函数');
  }
  if (translateError !== undefined && typeof translateError !== 'function') {
    throw new IntegrationError('INVALID_ARGUMENT', 'translateError 必须是函数');
  }
  if (idempotency !== undefined && (typeof idempotency.run !== 'function')) {
    throw new IntegrationError('INVALID_ARGUMENT', 'idempotency 必须是 createIdempotencyGuard 返回对象');
  }
  const guard = idempotency ?? createIdempotencyGuard();

  function normalizeError(err) {
    if (translateError) {
      const mapped = translateError(err);
      if (mapped instanceof IntegrationError) return mapped;
      return new IntegrationError('UPSTREAM_ERROR', `${name} 适配器 translateError 未返回 IntegrationError`, { provider: name, cause: err });
    }
    if (err instanceof IntegrationError) return err;
    const retryable = Boolean(err && (err.retryable === true || err.code === 'ETIMEDOUT' || err.code === 'ECONNRESET'));
    return new IntegrationError('UPSTREAM_ERROR', `${name} 上游失败：${err?.message ?? String(err)}`, { provider: name, retryable, cause: err });
  }

  async function callOnce(translatedRequest) {
    let raw;
    try {
      raw = await call(translatedRequest);
    } catch (err) {
      throw normalizeError(err);
    }
    try {
      return translateResponse(raw);
    } catch (err) {
      throw new IntegrationError('TRANSLATION_FAILED', `${name} 响应翻译失败：${err?.message ?? String(err)}`, { provider: name, cause: err });
    }
  }

  /**
   * 执行一次集成调用。传 idempotencyKey 时：同键同参重放首次结果，同键不同参报错。
   */
  async function execute(input, { idempotencyKey } = {}) {
    let translatedRequest;
    try {
      translatedRequest = translateRequest(input);
    } catch (err) {
      if (err instanceof IntegrationError) throw err;
      throw new IntegrationError('INVALID_REQUEST', `${name} 请求翻译失败：${err?.message ?? String(err)}`, { provider: name, cause: err });
    }
    if (idempotencyKey === undefined) {
      return { result: await callOnce(translatedRequest), replayed: false };
    }
    const outcome = await guard.run(idempotencyKey, translatedRequest, () => callOnce(translatedRequest));
    return { result: outcome.result, replayed: outcome.replayed };
  }

  return Object.freeze({ name, execute });
}
