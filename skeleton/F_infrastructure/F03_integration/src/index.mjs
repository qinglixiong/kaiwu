/**
 * F03 集成层 · 统一出口
 * 层内标准：J_governance/J02_docs/层内结构/F03_外部集成适配层层内结构标准.md
 */
export { IntegrationError } from './errors.mjs';
export { createIdempotencyGuard, stableStringify, MAX_IDEMPOTENCY_KEY_LENGTH } from './idempotency.mjs';
export { createIntegrationAdapter } from './adapter.mjs';
export { signWebhook, verifyWebhook, createWebhookReceiver, createMemorySeenStore } from './webhook.mjs';
export { createOutboundWebhookClient, assertSafeOutboundUrl, isPrivateAddress } from './outbound-webhook.mjs';
