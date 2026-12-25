/**
 * H08 隐私 · PII 字段登记表（声明式登记 + 校验，纯函数）。
 *
 * 口径（GDPR / NIST 800-122 / OWASP Privacy）：
 *   - 每个 PII 字段登记：字段路径、数据类型、敏感度、处理目的、留存天数（null=随业务策略）、脱敏策略；
 *   - 登记阶段校验封闭词表与必填项；重复字段、未知类型/敏感度/策略一律拒绝（fail-closed）；
 *   - 登记表是最小事实源：哪些字段属 PII、按什么目的留存、删除时如何擦除，都从这里取。
 */

/** PII 字段类型封闭词表。 */
export const PII_TYPES = Object.freeze(['string', 'number', 'boolean', 'email', 'phone', 'address', 'identifier']);

/** 敏感度封闭词表。 */
export const PII_SENSITIVITY = Object.freeze(['low', 'medium', 'high']);

/** 擦除/脱敏策略封闭词表（与 privacy.mjs redact 策略对齐）。 */
export const PII_MASK_STRATEGIES = Object.freeze(['mask', 'hash', 'drop', 'tokenize']);

/** 登记表非法条目（登记阶段拒绝）。 */
export class PiiRegistryError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PiiRegistryError';
  }
}

function validateEntry(entry, index) {
  const where = `#${index + 1}`;
  if (!entry || typeof entry !== 'object') throw new PiiRegistryError(`${where} 条目必须是对象`);
  if (typeof entry.field !== 'string' || !entry.field.trim()) throw new PiiRegistryError(`${where} 缺少 field 字段路径`);
  if (!PII_TYPES.includes(entry.type)) throw new PiiRegistryError(`${where} 字段 ${entry.field} 类型非法：${String(entry.type)}`);
  if (!PII_SENSITIVITY.includes(entry.sensitivity)) throw new PiiRegistryError(`${where} 字段 ${entry.field} 敏感度非法：${String(entry.sensitivity)}`);
  if (typeof entry.purpose !== 'string' || !entry.purpose.trim()) throw new PiiRegistryError(`${where} 字段 ${entry.field} 缺少处理目的 purpose`);
  if (entry.retentionDays != null && (!Number.isInteger(entry.retentionDays) || entry.retentionDays < 0)) {
    throw new PiiRegistryError(`${where} 字段 ${entry.field} retentionDays 必须为非负整数或 null`);
  }
  if (entry.maskedBy != null && !PII_MASK_STRATEGIES.includes(entry.maskedBy)) {
    throw new PiiRegistryError(`${where} 字段 ${entry.field} 脱敏策略非法：${String(entry.maskedBy)}`);
  }
}

/**
 * 创建 PII 登记表。
 * @param {Array<{field: string, type: string, sensitivity: string, purpose: string,
 *   retentionDays?: number|null, maskedBy?: 'mask'|'hash'|'drop'|'tokenize'|null}>} fields
 */
export function createPiiRegistry(fields = []) {
  /** @type {Map<string, object>} */
  const map = new Map();
  fields.forEach((entry, index) => {
    validateEntry(entry, index);
    if (map.has(entry.field)) throw new PiiRegistryError(`PII 字段重复登记：${entry.field}`);
    map.set(entry.field, Object.freeze({
      field: entry.field,
      type: entry.type,
      sensitivity: entry.sensitivity,
      purpose: entry.purpose,
      retentionDays: entry.retentionDays ?? null,
      maskedBy: entry.maskedBy ?? null,
    }));
  });

  return {
    /** 全部 PII 字段描述符快照（冻结拷贝）。 */
    list() {
      return [...map.values()].map((r) => ({ ...r }));
    },
    /** 取单字段描述符；未登记返回 null。 */
    get(field) {
      const row = map.get(field);
      return row ? { ...row } : null;
    },
    has(field) {
      return map.has(field);
    },
    /** 已登记字段路径集合。 */
    fields() {
      return [...map.keys()];
    },
  };
}
