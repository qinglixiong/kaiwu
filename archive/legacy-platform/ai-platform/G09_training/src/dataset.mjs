/**
 * G09 训练与微调层 · 微调数据集（校验、规范化、去重、确定性切分、JSONL 互转）
 * 权威来源：OpenAI Fine-tuning API Reference（JSONL：每行一条训练样本）；Azure OpenAI 微调对话格式（messages 多轮，system/user/assistant，weight 0/1 控制是否计入损失）。
 */
import { TrainingError } from './errors.mjs';

export const TRAIN_ROLES = ['system', 'user', 'assistant'];

/**
 * 校验数据集，收集全部违规（不抛错）：返回 { valid, count, errors: [{ index, path, message }] }。
 * 规则：非空数组；每条为 { messages: 非空数组 }；角色 ∈ system/user/assistant；content 非空字符串；weight（可选）只能是 0 或 1；最后一条必须是 assistant。
 */
export function validateDataset(records) {
  if (!Array.isArray(records)) return { valid: false, count: 0, errors: [{ index: -1, path: '', message: '数据集必须是数组' }] };
  const errors = [];
  if (records.length === 0) errors.push({ index: -1, path: '', message: '数据集不能为空' });
  records.forEach((rec, index) => {
    if (rec === null || typeof rec !== 'object' || Array.isArray(rec)) {
      errors.push({ index, path: '', message: '每条样本必须是对象' });
      return;
    }
    const { messages } = rec;
    if (!Array.isArray(messages) || messages.length === 0) {
      errors.push({ index, path: 'messages', message: 'messages 必须是非空数组' });
      return;
    }
    messages.forEach((m, j) => {
      const p = `messages[${j}]`;
      if (m === null || typeof m !== 'object' || Array.isArray(m)) {
        errors.push({ index, path: p, message: '消息必须是对象' });
        return;
      }
      if (!TRAIN_ROLES.includes(m.role)) errors.push({ index, path: `${p}.role`, message: `role 必须是 ${TRAIN_ROLES.join('/')}：${String(m.role)}` });
      if (typeof m.content !== 'string' || m.content.trim() === '') errors.push({ index, path: `${p}.content`, message: 'content 必须是非空字符串' });
      if (m.weight !== undefined && m.weight !== 0 && m.weight !== 1) errors.push({ index, path: `${p}.weight`, message: 'weight 只能是 0 或 1' });
    });
    const last = messages.at(-1);
    if (last && typeof last === 'object' && last.role !== 'assistant') {
      errors.push({ index, path: `messages[${messages.length - 1}].role`, message: '最后一条消息必须是 assistant（训练目标）' });
    }
    if (rec.metadata !== undefined && (rec.metadata === null || typeof rec.metadata !== 'object' || Array.isArray(rec.metadata))) {
      errors.push({ index, path: 'metadata', message: 'metadata 必须是对象' });
    }
  });
  return { valid: errors.length === 0, count: records.length, errors };
}

function assertDatasetValid(records) {
  const report = validateDataset(records);
  if (!report.valid) {
    const summary = report.errors.slice(0, 3).map((e) => `#${e.index}:${e.path || '(root)'} ${e.message}`).join('; ');
    throw new TrainingError('DATASET_INVALID', `数据集校验失败（${report.errors.length} 处）：${summary}`, { errors: report.errors });
  }
  return records;
}

function normalizeRecord(rec) {
  const messages = rec.messages.map((m) => ({
    role: m.role,
    content: m.content.trim(),
    weight: m.weight === undefined ? 1 : m.weight,
  }));
  const out = { messages };
  if (rec.metadata !== undefined) {
    if (rec.metadata === null || typeof rec.metadata !== 'object' || Array.isArray(rec.metadata)) {
      throw new TrainingError('DATASET_INVALID', 'metadata 必须是对象', { errors: [{ index: -1, path: 'metadata', message: 'metadata 必须是对象' }] });
    }
    out.metadata = structuredClone(rec.metadata);
  }
  return out;
}

/** 规范化：校验 → 去首尾空白 → weight 缺省补 1；返回新数组（不改入参）。 */
export function normalizeDataset(records) {
  assertDatasetValid(records);
  return records.map(normalizeRecord);
}

function canonicalKey(rec) {
  return JSON.stringify(rec.messages.map((m) => [m.role, m.content, m.weight]));
}

/** 去重：按规范化后的对话内容判重，保留首次出现的顺序。 */
export function dedupeDataset(records) {
  const normalized = normalizeDataset(records);
  const seen = new Set();
  const kept = [];
  let removed = 0;
  for (const rec of normalized) {
    const key = canonicalKey(rec);
    if (seen.has(key)) {
      removed += 1;
      continue;
    }
    seen.add(key);
    kept.push(rec);
  }
  return { records: kept, removed };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 确定性切分：同 seed 同输入 → 同结果；validationRatio ∈ [0,1)。返回 { train, validation }，互不重叠且并集等于全集。 */
export function splitDataset(records, { validationRatio = 0.1, seed = 42 } = {}) {
  const normalized = normalizeDataset(records);
  if (typeof validationRatio !== 'number' || Number.isNaN(validationRatio) || validationRatio < 0 || validationRatio >= 1) {
    throw new TrainingError('INVALID_ARGUMENT', `validationRatio 必须在 [0, 1) 之间：${String(validationRatio)}`);
  }
  if (!Number.isInteger(seed)) throw new TrainingError('INVALID_ARGUMENT', 'seed 必须是整数');
  const rng = mulberry32(seed);
  const order = normalized.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  let valCount = Math.floor(normalized.length * validationRatio);
  if (validationRatio > 0 && valCount === 0 && normalized.length >= 2) valCount = 1;
  const valSet = new Set(order.slice(0, valCount));
  const train = [];
  const validation = [];
  normalized.forEach((rec, i) => (valSet.has(i) ? validation : train).push(rec));
  return { train, validation };
}

/** 导出 JSONL：每行一条 { messages: [{ role, content, weight }], metadata? }。 */
export function exportJsonl(records) {
  const normalized = normalizeDataset(records);
  return normalized.map((r) => JSON.stringify(r)).join('\n');
}

/** 解析 JSONL：空行跳过；某行不是合法 JSON 或样本不合法 → DATASET_INVALID（带行号）。 */
export function parseJsonl(text) {
  if (typeof text !== 'string') throw new TrainingError('INVALID_ARGUMENT', 'parseJsonl 需要字符串');
  const lines = text.split(/\r?\n/).map((l, i) => ({ line: i + 1, raw: l.trim() })).filter((l) => l.raw !== '');
  const records = [];
  for (const { line, raw } of lines) {
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      throw new TrainingError('DATASET_INVALID', `第 ${line} 行不是合法 JSON`, { line, errors: [{ index: -1, path: `line ${line}`, message: err.message }] });
    }
    records.push(parsed);
  }
  const report = validateDataset(records);
  if (!report.valid) {
    const first = report.errors[0];
    throw new TrainingError('DATASET_INVALID', `第 ${lines[first.index]?.line ?? '?'} 行样本不合法：${first.path} ${first.message}`, { errors: report.errors });
  }
  return normalizeDataset(records);
}
