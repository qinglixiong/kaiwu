/**
 * E04 持久化引擎层 · 版本写入规则（内存类适配器共用：memory / kv / local）
 * 规则唯一来源：D06 optimistic-concurrency（ConflictError / assertVersion / initialVersion / nextVersion）
 * 与 data-source 契约「版本语义」：新行落 1；普通 save 库自增（不信任实体旧版本）；
 * expectVersion 比较写，不匹配 409；expectVersion 指向不存在的行同样 409（不猜、不插）。
 */
import {
  ConflictError,
  assertVersion,
  initialVersion,
  nextVersion,
} from '../../../D_domain/D06_invariant/src/optimistic-concurrency.mjs';

export function assertWritableEntity(entity) {
  if (!entity || typeof entity !== 'object' || Array.isArray(entity)) throw new TypeError('实体必须是对象');
  if (typeof entity.id !== 'string' || entity.id.trim() === '') throw new TypeError('实体必须带非空字符串 id');
}

/** 计算本次写入后的版本号；不匹配或行不存在直接抛 ConflictError(409)。 */
export function planVersionedSave(existing, options) {
  if (options?.expectVersion !== undefined) {
    const expected = options.expectVersion;
    const actual = existing ? (existing.version ?? initialVersion()) : null;
    if (!Number.isInteger(expected) || expected < 1) throw new ConflictError(`期望版本不合法：${String(expected)}`, expected, actual);
    if (!existing) throw new ConflictError(`记录不存在，无法按期望版本 ${expected} 比较写`, expected, null);
    assertVersion(actual, expected);
    return nextVersion(expected);
  }
  return existing ? nextVersion(existing.version ?? initialVersion()) : initialVersion();
}