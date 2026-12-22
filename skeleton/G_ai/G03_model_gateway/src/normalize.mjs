/**
 * G03 模型接入层 · 请求/响应规范化（与供应商无关的统一口径）
 * 权威来源：OpenAI Chat Completions 形状（messages / finish_reason / usage.prompt_tokens·completion_tokens）、
 *           LiteLLM 路由降级（同模型组重试、跨模型组 fallback）。
 */
import { ModelGatewayError } from './errors.mjs';

export const ROLES = new Set(['system', 'user', 'assistant']);
export const FINISH_REASONS = new Set(['stop', 'length', 'content_filter', 'tool_calls']);

/** 校验统一聊天请求：messages 非空且角色/内容合法，可选 temperature(0..2) / maxTokens(正整数)。 */
export function assertChatRequest(request) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) {
    throw new ModelGatewayError('INVALID_REQUEST', 'chat 请求必须是对象');
  }
  const { messages, temperature, maxTokens } = request;
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new ModelGatewayError('INVALID_REQUEST', 'messages 必须是非空数组');
  }
  for (let i = 0; i < messages.length; i += 1) {
    const m = messages[i];
    if (!m || typeof m !== 'object' || Array.isArray(m)) throw new ModelGatewayError('INVALID_REQUEST', `messages[${i}] 必须是对象`);
    if (!ROLES.has(m.role)) throw new ModelGatewayError('INVALID_REQUEST', `messages[${i}].role 不合法：${String(m.role)}`);
    if (typeof m.content !== 'string') throw new ModelGatewayError('INVALID_REQUEST', `messages[${i}].content 必须是字符串`);
  }
  if (temperature !== undefined && (typeof temperature !== 'number' || !Number.isFinite(temperature) || temperature < 0 || temperature > 2)) {
    throw new ModelGatewayError('INVALID_REQUEST', `temperature 必须在 0..2 之间：${String(temperature)}`);
  }
  if (maxTokens !== undefined && (!Number.isInteger(maxTokens) || maxTokens < 1)) {
    throw new ModelGatewayError('INVALID_REQUEST', `maxTokens 必须是正整数：${String(maxTokens)}`);
  }
  return request;
}

export function normalizeUsage(usage, { provider } = {}) {
  const inputTokens = usage?.inputTokens ?? usage?.input_tokens ?? usage?.prompt_tokens ?? 0;
  const outputTokens = usage?.outputTokens ?? usage?.output_tokens ?? usage?.completion_tokens ?? 0;
  if (!Number.isInteger(inputTokens) || inputTokens < 0 || !Number.isInteger(outputTokens) || outputTokens < 0) {
    throw new ModelGatewayError('INVALID_RESPONSE', 'usage token 数必须是非负整数', { provider });
  }
  return { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens };
}

/** 按 千 token 单价（USD/1k tokens）计算本次调用费用，保留 6 位小数。 */
export function estimateCost(usage, price = {}) {
  const input = (usage?.inputTokens ?? 0) / 1000 * (price.inputCostPer1k ?? 0);
  const output = (usage?.outputTokens ?? 0) / 1000 * (price.outputCostPer1k ?? 0);
  return Math.round((input + output) * 1e6) / 1e6;
}

/** 供应商标注的模型清单统一为 Record<modelId, {inputCostPer1k?, outputCostPer1k?, contextWindow?, maxOutputTokens?}>。 */
export function normalizeModelCatalog(models, providerName) {
  if (Array.isArray(models)) {
    return Object.fromEntries(models.map((id) => {
      if (typeof id !== 'string' || id.trim() === '') throw new ModelGatewayError('INVALID_CONFIG', `${providerName}: 模型 id 必须是非空字符串`);
      return [id, {}];
    }));
  }
  if (models && typeof models === 'object') {
    const out = {};
    for (const [id, info] of Object.entries(models)) {
      if (typeof id !== 'string' || id.trim() === '') throw new ModelGatewayError('INVALID_CONFIG', `${providerName}: 模型 id 必须是非空字符串`);
      const price = info ?? {};
      for (const key of ['inputCostPer1k', 'outputCostPer1k']) {
        if (price[key] !== undefined && (typeof price[key] !== 'number' || price[key] < 0)) {
          throw new ModelGatewayError('INVALID_CONFIG', `${providerName}/${id}: ${key} 必须是非负数`);
        }
      }
      out[id] = { ...price };
    }
    return out;
  }
  throw new ModelGatewayError('INVALID_CONFIG', `${providerName}: models 必须是模型 id 数组或对象`);
}
