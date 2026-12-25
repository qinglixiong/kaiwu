/**
 * H08 隐私 · 删除权请求处理（被遗忘权流程记录 + PII 擦除）。
 *
 * 口径（GDPR 第 17 条 / 数据主体权利流程）：
 *   - 删除请求状态机：requested → erased（已擦除）/ rejected（拒绝，留理由）；
 *   - 擦除动作按 PII 登记表的脱敏策略执行（mask/hash/drop/tokenize），未登记字段不自动擦除；
 *   - 请求与处理结果留痕（请求人、范围、理由、时间、擦除字段）；存储经注入端口，默认内存件。
 */
import { redact } from './privacy.mjs';

/** 删除请求状态封闭词表。 */
export const DELETION_STATUS = Object.freeze(['requested', 'erased', 'rejected']);

/** 删除请求非法（参数/状态转移阶段拒绝）。 */
export class DeletionRequestError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DeletionRequestError';
  }
}

/**
 * 创建删除请求记录器。
 * @param {{now?: () => number, idGen?: () => string}} [options]
 */
export function createDeletionRequests(options = {}) {
  const now = options.now || (() => Date.now());
  const idGen = options.idGen || (() => `del-${now()}-${Math.random().toString(36).slice(2, 10)}`);
  /** @type {Map<string, object>} */
  const records = new Map();

  function request(input = {}) {
    if (typeof input.userId !== 'string' || !input.userId.trim()) throw new DeletionRequestError('删除请求缺少 userId');
    const record = Object.freeze({
      id: idGen(),
      userId: input.userId,
      scope: input.scope || 'all',
      reason: input.reason || '',
      status: 'requested',
      requestedAt: now(),
      resolvedAt: null,
      erasedFields: [],
    });
    records.set(record.id, record);
    return record;
  }

  function resolve(id, status, { reason = '', erasedFields = [] } = {}) {
    const existing = records.get(id);
    if (!existing) throw new DeletionRequestError(`删除请求不存在：${String(id)}`);
    if (!DELETION_STATUS.includes(status)) throw new DeletionRequestError(`非法删除状态：${String(status)}`);
    const next = Object.freeze({
      ...existing,
      status,
      resolvedAt: now(),
      reason: existing.reason || reason,
      erasedFields: status === 'erased' ? [...erasedFields] : [],
    });
    records.set(id, next);
    return next;
  }

  return {
    /** 登记删除请求。 */
    request,
    /** 标记已擦除并记录擦除字段。 */
    markErased(id, input = {}) {
      return resolve(id, 'erased', input);
    },
    /** 拒绝删除请求（留理由）。 */
    reject(id, input = {}) {
      return resolve(id, 'rejected', input);
    },
    get(id) {
      return records.get(id) || null;
    },
    /** 按状态过滤请求列表（保序快照）。 */
    list({ status } = {}) {
      const all = [...records.values()];
      return status ? all.filter((r) => r.status === status) : all;
    },
  };
}

/**
 * 按 PII 登记表擦除记录中的敏感字段。
 * 仅擦除登记表内且声明了 maskedBy 的字段；返回擦除后深拷贝与实际擦除字段清单。
 * @param {object} record 待擦除记录
 * @param {{list: () => Array<{field: string, maskedBy: string|null}>}} registry PII 登记表
 */
export function erasePii(record, registry) {
  const rules = registry.list()
    .filter((entry) => entry.maskedBy)
    .map((entry) => ({ path: entry.field, strategy: entry.maskedBy }));
  const erasedFields = rules.map((r) => r.path);
  const erased = redact(record, rules);
  return Object.freeze({ erased, erasedFields });
}
