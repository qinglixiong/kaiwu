/**
 * D06 不变量与规则层 · 乐观并发守卫（纯，零 IO / 零外部依赖）
 *
 * 契约锚：contracts/D08_port/contracts/data-source.md「版本语义」与 consistency.md：
 *  - 新行落 1；普通 save 由库自增（不信任实体带来的旧版本）；
 *  - 带 expectVersion 走 WHERE version = ? 比较写，只有命中才成功；
 *  - 不匹配抛 ConflictError（status=409），表示「别人先改了」，绝不静默覆盖。
 * 迁移源：foundation/kernel/domain/consistency.ts（语义与常量一致）。
 */

export const VERSION_FIELD = 'version';

/** 写入冲突（HTTP 409）：期望版本与库内版本不一致。 */
export class ConflictError extends Error {
  constructor(message, expected, actual = null) {
    super(message);
    this.name = 'ConflictError';
    this.status = 409;
    this.expected = expected;
    this.actual = actual;
  }
}

export function isConflict(error) {
  return error instanceof ConflictError;
}

/** 新行初始版本。 */
export function initialVersion() {
  return 1;
}

/** 成功写入后的版本（undefined/非数按 0 起算 → 1）。 */
export function nextVersion(current) {
  return (Number.isFinite(current) ? Math.trunc(current) : 0) + 1;
}

/** 期待版本是否匹配（未声明版本的行按 1 处理）。 */
export function versionMatches(current, expected) {
  return (current ?? initialVersion()) === expected;
}

/** 不匹配抛 ConflictError（409），匹配静默通过。 */
export function assertVersion(current, expected, subject = '记录') {
  if (!versionMatches(current, expected)) {
    const actual = current ?? initialVersion();
    throw new ConflictError(`${subject}已被其他写入更新（期望版本 ${expected}，当前 ${actual}），请重读后再改`, expected, actual);
  }
  return true;
}

/** 版本号本身必须合法：正整数（缺省 undefined 视为初始版本 1）。 */
export function isValidVersion(version) {
  if (version === undefined) return true;
  return Number.isInteger(version) && version >= 1;
}
