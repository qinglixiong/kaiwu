/**
 * G03 模型接入层 · 统一出口
 * 层内标准：G_ai/G03_model_gateway/docs/层内结构标准.md
 */
export { ModelGatewayError } from './errors.mjs';
export { ROLES, FINISH_REASONS, assertChatRequest, normalizeUsage, estimateCost, normalizeModelCatalog } from './normalize.mjs';
export { createOpenAICompatibleProvider } from './provider-openai.mjs';
export { createModelGateway } from './gateway.mjs';