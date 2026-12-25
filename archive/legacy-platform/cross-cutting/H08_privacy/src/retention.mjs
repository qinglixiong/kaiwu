/**
 * H08 隐私 · 留存策略评估（纯函数，零 IO）。
 *
 * 口径：按目的（purpose）声明留存天数；记录到期（now > createdAt + retainDays）判为 expired，
 * 进入擦除/匿名化候选。留存天数未声明（null）的字段不在此自动判定，交业务策略。
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** 留存策略条目非法。 */
export class RetentionPolicyError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RetentionPolicyError';
  }
}

/**
 * 评估单条记录留存状态。
 * @param {{createdAt: number, now?: number, retainDays: number}} input
 * @returns {Readonly<{status: 'active'|'expired', expiresAt: number, ageMs: number}>}
 */
export function evaluateRetention({ createdAt, now = Date.now(), retainDays }) {
  if (!Number.isFinite(createdAt)) throw new RetentionPolicyError('createdAt 必须为时间戳');
  if (!Number.isInteger(retainDays) || retainDays < 0) throw new RetentionPolicyError('retainDays 必须为非负整数');
  const expiresAt = createdAt + retainDays * DAY_MS;
  const expired = now > expiresAt;
  return Object.freeze({
    status: expired ? 'expired' : 'active',
    expiresAt,
    ageMs: Math.max(0, now - createdAt),
  });
}

/**
 * 从记录集合中筛出已到期候选。
 * @param {Array<{purpose: string, createdAt: number}>} records
 * @param {Array<{purpose: string, retainDays: number}>} rules
 * @param {{now?: number}} [options]
 */
export function selectExpired(records, rules, options = {}) {
  const now = options.now || Date.now();
  const byPurpose = new Map(rules.map((r) => [r.purpose, r.retainDays]));
  return (records || []).filter((record) => {
    const retainDays = byPurpose.get(record.purpose);
    if (retainDays == null) return false; // 未声明留存策略：不自动判到期
    return evaluateRetention({ createdAt: record.createdAt, now, retainDays }).status === 'expired';
  });
}
