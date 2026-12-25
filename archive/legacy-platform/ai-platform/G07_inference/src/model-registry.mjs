/**
 * G07 模型托管与推理层 · 模型注册表（已托管模型清单元数据）
 * 权威来源：vLLM 服务部署（--served-model-name / --max-model-len 等模型级上限配置）；OpenAI Models 列表（模型可用状态与能力边界）。
 */
import { InferenceError } from './errors.mjs';

const MODEL_ID_RE = /^[A-Za-z0-9_.:/-]{1,128}$/;
export const MODEL_STATUSES = ['available', 'unavailable', 'deprecated'];

/**
 * @param {{ contextWindow?: number, maxOutputTokens?: number, status?: string, metadata?: object }} def
 */
export function createModelRegistry() {
  const models = new Map();

  function register(id, def = {}) {
    if (typeof id !== 'string' || !MODEL_ID_RE.test(id)) throw new InferenceError('INVALID_ARGUMENT', `模型 id 非法：${String(id)}`);
    if (models.has(id)) throw new InferenceError('MODEL_CONFLICT', `模型已注册：${id}`);
    if (def === null || typeof def !== 'object' || Array.isArray(def)) throw new InferenceError('INVALID_ARGUMENT', '模型定义必须是对象');
    const { contextWindow = 4096, maxOutputTokens = 1024, status = 'available', metadata = {} } = def;
    if (!Number.isInteger(contextWindow) || contextWindow < 1) throw new InferenceError('INVALID_ARGUMENT', 'contextWindow 必须是正整数');
    if (!Number.isInteger(maxOutputTokens) || maxOutputTokens < 1) throw new InferenceError('INVALID_ARGUMENT', 'maxOutputTokens 必须是正整数');
    if (maxOutputTokens > contextWindow) throw new InferenceError('INVALID_ARGUMENT', 'maxOutputTokens 不能大于 contextWindow');
    if (!MODEL_STATUSES.includes(status)) throw new InferenceError('INVALID_ARGUMENT', `status 必须是 ${MODEL_STATUSES.join('/')}：${String(status)}`);
    if (metadata === null || typeof metadata !== 'object' || Array.isArray(metadata)) throw new InferenceError('INVALID_ARGUMENT', 'metadata 必须是对象');
    const entry = { id, contextWindow, maxOutputTokens, status, metadata: structuredClone(metadata) };
    models.set(id, entry);
    return clone(entry);
  }

  function clone(entry) {
    return { ...entry, metadata: structuredClone(entry.metadata) };
  }

  function get(id) {
    const entry = models.get(id);
    return entry ? clone(entry) : null;
  }

  /** 解析可用模型：不存在 → MODEL_NOT_FOUND；非 available → MODEL_NOT_AVAILABLE。 */
  function resolve(id) {
    const entry = models.get(id);
    if (!entry) throw new InferenceError('MODEL_NOT_FOUND', `模型未注册：${String(id)}`);
    if (entry.status !== 'available') throw new InferenceError('MODEL_NOT_AVAILABLE', `模型 ${id} 当前状态为 ${entry.status}`);
    return clone(entry);
  }

  function setStatus(id, status) {
    const entry = models.get(id);
    if (!entry) throw new InferenceError('MODEL_NOT_FOUND', `模型未注册：${String(id)}`);
    if (!MODEL_STATUSES.includes(status)) throw new InferenceError('INVALID_ARGUMENT', `status 必须是 ${MODEL_STATUSES.join('/')}`);
    entry.status = status;
    return clone(entry);
  }

  function list() {
    return [...models.values()].map(clone);
  }

  return Object.freeze({ register, get, resolve, setStatus, list, has: (id) => models.has(id) });
}
