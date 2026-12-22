/**
 * G03 模型网关 · chatImpl 拆分出的内聚辅助函数（请求校验、成功/失败记录、终态失败）。
 * 仅被 gateway.mjs 使用；行为与原 chatImpl 内联逻辑逐条对齐，不改变公开契约。
 */
import { ModelGatewayError } from './errors.mjs';
import { assertChatRequest, estimateCost } from './normalize.mjs';

/** 校验本次 chat 请求与调用级参数，返回归一化后的模型与尝试次数。 */
export function validateChatRequest(__ctx, request, options) {
  assertChatRequest(request);
  const requestedModel = options.model ?? request.model;
  if (typeof requestedModel !== 'string' || requestedModel.trim() === '') {
    throw new ModelGatewayError('INVALID_REQUEST', '必须提供 model（options.model 或 request.model）');
  }
  const attemptsAllowed = options.maxAttempts ?? __ctx.maxAttempts;
  if (!Number.isInteger(attemptsAllowed) || attemptsAllowed < 1) {
    throw new ModelGatewayError('INVALID_REQUEST', 'maxAttempts 必须是正整数');
  }
  if (options.fallbacks !== undefined && (!Array.isArray(options.fallbacks) || options.fallbacks.some((m) => typeof m !== 'string' || !m.trim()))) {
    throw new ModelGatewayError('INVALID_REQUEST', 'options.fallbacks 必须是模型 id 数组');
  }
  return { requestedModel, attemptsAllowed };
}

/** 构造发送给供应商的请求体：浅拷贝并移除 model（model 由每次 target 单独注入）。 */
export function buildChatPayload(request) {
  const payload = { ...request, model: undefined };
  delete payload.model;
  return payload;
}

/** 处理一次成功的供应商响应：校验形状、计算用量与费用、落调用记录并返回对外结果。 */
export function recordChatSuccess(params) {
  const { raw, entry, model, requestedModel, callId, startedAt, trail, targets, priceOf, now, calls } = params;
  if (!raw || typeof raw.content !== 'string' || !raw.usage) {
    throw new ModelGatewayError('INVALID_RESPONSE', `${entry.provider.name} 返回形状不合法`, { provider: entry.provider.name });
  }
  const servedModel = typeof raw.model === 'string' ? raw.model : model;
  const usage = {
    inputTokens: raw.usage.inputTokens ?? 0,
    outputTokens: raw.usage.outputTokens ?? 0,
  };
  usage.totalTokens = usage.inputTokens + usage.outputTokens;
  const cost = estimateCost(usage, priceOf(entry, model));
  const primary = targets[0];
  const fallbackUsed = entry.provider.name !== primary.entry.provider.name || model !== requestedModel;
  const result = {
    callId,
    provider: entry.provider.name,
    model: servedModel,
    requestedModel,
    content: raw.content,
    finishReason: raw.finishReason ?? 'stop',
    usage,
    cost,
    attempts: trail.length + 1,
    fallbackUsed,
    trial: [...trail, { provider: entry.provider.name, model, ok: true }],
  };
  const recorded = {
    id: callId,
    requestedModel,
    provider: entry.provider.name,
    model: servedModel,
    usage,
    cost,
    fallbackUsed: result.fallbackUsed,
    attempts: result.attempts,
    trail: [...result.trial],
    startedAt,
    finishedAt: now(),
    ok: true,
  };
  calls.push(Object.freeze(recorded));
  return result;
}

/**
 * 处理单次尝试抛出的错误：归一化、写 trail；致命错误（INVALID_REQUEST/MODEL_NOT_SUPPORTED）
 * 记录后直接抛出；可重试错误按退避等待，返回 { error, retry } 由调用方决定是否继续循环。
 */
export async function handleChatAttemptFailure(params) {
  const { err, entry, model, attempt, trail, requestedModel, callId, startedAt, targets, attemptsAllowed, backoffDelay, sleep, now, calls } = params;
  const error = err instanceof ModelGatewayError
    ? err
    : new ModelGatewayError('PROVIDER_ERROR', err?.message ?? String(err), { provider: entry.provider.name, retryable: true, cause: err });
  trail.push({ provider: entry.provider.name, model, ok: false, error: error.code, attempt });
  if (error.code === 'INVALID_REQUEST' || error.code === 'MODEL_NOT_SUPPORTED') {
    // 请求本身无效或该供应商不支持此模型：不重试、不降级，直接抛出
    calls.push(Object.freeze({
      id: callId,
      requestedModel,
      provider: entry.provider.name,
      model,
      fallbackUsed: entry.provider.name !== targets[0].entry.provider.name || model !== requestedModel,
      attempts: trail.length,
      trail: [...trail],
      startedAt,
      finishedAt: now(),
      ok: false,
      error: error.code,
    }));
    throw error;
  }
  const canRetry = error.retryable && attempt < attemptsAllowed;
  if (!canRetry) return { error, retry: false };
  const delay = backoffDelay(attempt, error);
  if (delay > 0) await sleep(delay);
  return { error, retry: true };
}

/** 全部 target 均失败：落一条失败调用记录并构造 ALL_PROVIDERS_FAILED 错误（由调用方抛出）。 */
export function recordAllProvidersFailed(params) {
  const { requestedModel, trail, lastError, callId, startedAt, now, calls } = params;
  const failure = new ModelGatewayError('ALL_PROVIDERS_FAILED', `模型 ${requestedModel} 的全部目标均失败`, {
    details: { model: requestedModel, attempts: [...trail] },
    cause: lastError,
  });
  calls.push(Object.freeze({
    id: callId,
    requestedModel,
    provider: null,
    model: null,
    fallbackUsed: false,
    attempts: trail.length,
    trail: [...trail],
    startedAt,
    finishedAt: now(),
    ok: false,
    error: 'ALL_PROVIDERS_FAILED',
  }));
  return failure;
}
