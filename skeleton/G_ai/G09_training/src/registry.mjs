/**
 * G09 训练与微调层 · 训练产物模型注册表与发布准入
 * 权威来源：MLflow Model Registry（Registered Model / Model Version / Stage Transitions / Alias，如 champion）；
 *           微调模型上线前以评测分数与基线对比做准入门禁（分数下限 + 相对基线最大回退）。
 */
import { TrainingError } from './errors.mjs';

const NAME_RE = /^[A-Za-z0-9_.:/-]{1,128}$/;

/**
 * @param {{ now?: () => number }} config
 */
function cloneTrainingEntry(entry) { return { ...entry, meta: structuredClone(entry.meta), audit: entry.audit.map((a) => structuredClone(a)) }; }

function registerTrainingModel(models, now, name, meta = {}) {
  if (typeof name !== 'string' || !NAME_RE.test(name)) throw new TrainingError('INVALID_ARGUMENT', `模型名非法：${String(name)}`);
  if (meta === null || typeof meta !== 'object' || Array.isArray(meta)) throw new TrainingError('INVALID_ARGUMENT', 'meta 必须是对象');
  if (!models.has(name)) models.set(name, new Map());
  const versions = models.get(name);
  let version = meta.version;
  if (version === undefined) version = versions.size === 0 ? 1 : Math.max(...versions.keys()) + 1;
  if (!Number.isInteger(version) || version < 1) throw new TrainingError('INVALID_ARGUMENT', `version 必须是正整数：${String(version)}`);
  if (versions.has(version)) throw new TrainingError('VERSION_CONFLICT', `模型 ${name} 版本 ${version} 已存在`);
  const extra = {};
  for (const key of ['baseModel', 'jobId', 'metrics', 'metadata']) {
    if (meta[key] !== undefined) extra[key] = structuredClone(meta[key]);
  }
  const entry = { name, version, status: 'candidate', createdAt: now(), meta: extra, audit: [] };
  versions.set(version, entry);
  return cloneTrainingEntry(entry);
}

function admitTrainingModel({ requireEntry, now }, name, version, { eval: evalInput, thresholds = {} } = {}) {
  const entry = requireEntry(name, version);
  if (entry.status === 'approved') throw new TrainingError('INVALID_STATE', `模型 ${name} 版本 ${version} 已通过准入`);
  if (!evalInput || typeof evalInput !== 'object' || typeof evalInput.score !== 'number' || Number.isNaN(evalInput.score)) {
    throw new TrainingError('INVALID_ARGUMENT', 'admit 需要 eval.score（数值）');
  }
  const { score, baseline } = evalInput;
  if (score < 0 || score > 1) throw new TrainingError('INVALID_ARGUMENT', 'eval.score 必须在 0..1 之间');
  if (baseline !== undefined && (typeof baseline !== 'number' || Number.isNaN(baseline) || baseline < 0 || baseline > 1)) {
    throw new TrainingError('INVALID_ARGUMENT', 'eval.baseline 必须在 0..1 之间');
  }
  if (thresholds === null || typeof thresholds !== 'object') throw new TrainingError('INVALID_ARGUMENT', 'thresholds 必须是对象');
  const minScore = thresholds.minScore ?? 0.8;
  const maxRegression = thresholds.maxRegression ?? 0.02;
  if (typeof minScore !== 'number' || minScore < 0 || minScore > 1) throw new TrainingError('INVALID_ARGUMENT', 'thresholds.minScore 必须在 0..1 之间');
  if (typeof maxRegression !== 'number' || maxRegression < 0) throw new TrainingError('INVALID_ARGUMENT', 'thresholds.maxRegression 必须是非负数');

  const reasons = [];
  if (score < minScore) reasons.push(`得分 ${score} 低于最低要求 ${minScore}`);
  if (baseline !== undefined && score < Math.round((baseline - maxRegression) * 1e9) / 1e9) {
    reasons.push(`得分 ${score} 相对基线 ${baseline} 回退超过容忍 ${maxRegression}`);
  }
  const decision = reasons.length === 0 ? 'approved' : 'rejected';
  entry.status = decision;
  entry.audit.push({ action: 'admit', at: now(), decision, eval: { score, ...(baseline !== undefined ? { baseline } : {}) }, thresholds: { minScore, maxRegression }, reasons });
  return { name, version, decision, status: entry.status, reasons, audit: entry.audit.length };
}

export function createTrainingRegistry({ now = Date.now } = {}) {
  if (typeof now !== 'function') throw new TrainingError('INVALID_ARGUMENT', 'now 必须是函数');
  const models = new Map(); // name → Map(version(number) → entry)
  const aliases = new Map(); // name → Map(alias → version)

  function requireName(name) {
    if (typeof name !== 'string' || !NAME_RE.test(name)) throw new TrainingError('INVALID_ARGUMENT', `模型名非法：${String(name)}`);
    if (!models.has(name)) throw new TrainingError('MODEL_NOT_FOUND', `模型未注册：${String(name)}`);
    return models.get(name);
  }

  function requireEntry(name, version) {
    const versions = requireName(name);
    const entry = versions.get(version);
    if (!entry) throw new TrainingError('VERSION_NOT_FOUND', `模型 ${name} 不存在版本 ${String(version)}`);
    return entry;
  }

  const clone = (entry) => ({ ...entry, meta: structuredClone(entry.meta), audit: entry.audit.map((a) => structuredClone(a)) });

  /**
   * 注册微调产物模型版本：version 缺省自动递增（1,2,3…）；初始状态 candidate。
   * @param {string} name
   * @param {{ version?: number, baseModel?: string, jobId?: string, metrics?: object, metadata?: object }} meta
   */
  const register = (name, meta = {}) => registerTrainingModel(models, now, name, meta);

  /**
   * 发布准入：score ≥ minScore 且（若给 baseline）score ≥ baseline - maxRegression → approved，否则 rejected。
   * @param {string} name
   * @param {number} version
   * @param {{ eval: { score: number, baseline?: number }, thresholds?: { minScore?: number, maxRegression?: number } }} input
   */
  const admit = (name, version, input = {}) => admitTrainingModel({ requireEntry, now }, name, version, input);

  /** 晋升：仅 approved 版本可设别名（默认 champion），同一别名指向新版本即切换线上模型。 */
  function promote(name, version, { alias = 'champion' } = {}) {
    const entry = requireEntry(name, version);
    if (typeof alias !== 'string' || alias.trim() === '') throw new TrainingError('INVALID_ARGUMENT', 'alias 必须是非空字符串');
    if (entry.status !== 'approved') throw new TrainingError('INVALID_STATE', `模型 ${name} 版本 ${version} 当前为 ${entry.status}，只有 approved 可以晋升`);
    if (!aliases.has(name)) aliases.set(name, new Map());
    const prev = aliases.get(name).get(alias);
    aliases.get(name).set(alias, version);
    entry.audit.push({ action: 'promote', at: now(), alias, ...(prev !== undefined ? { previousVersion: prev } : {}) });
    return { name, version, alias, ...(prev !== undefined ? { previousVersion: prev } : {}) };
  }

  /** 按别名解析线上版本（默认 champion）。 */
  function resolve(name, { alias = 'champion' } = {}) {
    requireName(name);
    const version = aliases.get(name)?.get(alias);
    if (version === undefined) throw new TrainingError('ALIAS_NOT_FOUND', `模型 ${name} 没有别名 ${alias}`);
    return clone(requireEntry(name, version));
  }

  function get(name, version) {
    const versions = models.get(name);
    if (!versions) return null;
    if (version === undefined) return [...versions.values()].map(clone);
    const entry = versions.get(version);
    return entry ? clone(entry) : null;
  }

  function list() {
    const out = [];
    for (const [name, versions] of models) {
      for (const entry of versions.values()) out.push(clone(entry));
    }
    return out;
  }

  return Object.freeze({ register, admit, promote, resolve, get, list, names: () => [...models.keys()] });
}
