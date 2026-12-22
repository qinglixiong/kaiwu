/**
 * G09 训练与微调层 · 超参数校验（SFT 常用项）
 * 权威来源：OpenAI Supervised fine-tuning（n_epochs / batch_size / learning_rate_multiplier，默认 auto 或推荐区间）；
 *           LoRA 论文（r ≪ min(d, k)，低秩适配矩阵；B 零初始化）。
 */
import { TrainingError } from './errors.mjs';

export const HYPERPARAM_DEFAULTS = Object.freeze({ epochs: 3, batchSize: 8, learningRateMultiplier: 1, loraRank: 0 });

function inRange(num, min, max) {
  return typeof num === 'number' && Number.isFinite(num) && num >= min && num <= max;
}

/**
 * 校验并规范化微调超参：
 *  epochs: 1..10（整数）；batchSize: 1..64（整数）；learningRateMultiplier: 0.01..10；
 *  loraRank: 0 表示全参微调，1..256 表示启用 LoRA（秩越小可训练参数越少）。
 */
export function validateHyperparams(input = {}) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) throw new TrainingError('INVALID_ARGUMENT', '超参数必须是对象');
  const merged = { ...HYPERPARAM_DEFAULTS, ...input };
  const { epochs, batchSize, learningRateMultiplier, loraRank } = merged;
  const errors = [];
  if (!Number.isInteger(epochs) || epochs < 1 || epochs > 10) errors.push(`epochs 必须是 1..10 的整数：${String(epochs)}`);
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 64) errors.push(`batchSize 必须是 1..64 的整数：${String(batchSize)}`);
  if (!inRange(learningRateMultiplier, 0.01, 10)) errors.push(`learningRateMultiplier 必须在 0.01..10 之间：${String(learningRateMultiplier)}`);
  if (!Number.isInteger(loraRank) || loraRank < 0 || loraRank > 256) errors.push(`loraRank 必须是 0..256 的整数：${String(loraRank)}`);
  if (errors.length > 0) throw new TrainingError('INVALID_ARGUMENT', `超参数不合法：${errors.join('；')}`, { errors });
  return { epochs, batchSize, learningRateMultiplier, loraRank };
}
