/**
 * G09 训练与微调层 · 统一出口
 * 层内标准：J_governance/J02_docs/层内结构/G09_模型训练与微调层层内结构标准.md
 */
export { TrainingError } from './errors.mjs';
export {
  TRAIN_ROLES,
  dedupeDataset,
  exportJsonl,
  normalizeDataset,
  parseJsonl,
  splitDataset,
  validateDataset,
} from './dataset.mjs';
export { HYPERPARAM_DEFAULTS, validateHyperparams } from './hyperparams.mjs';
export { createFineTuneManager } from './finetune.mjs';
export { createTrainingRegistry } from './registry.mjs';
