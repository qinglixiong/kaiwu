/** 写入一致性规则（E02 · 纯规则）：乐观并发控制（版本号比较写），对齐 D08 consistency 契约。 */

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

export function initialVersion() {
  return 1;
}

export function nextVersion(current) {
  return (Number.isFinite(current) ? Math.trunc(current) : 0) + 1;
}

/** 期待版本是否匹配（未声明版本的行按 1 处理）。 */
export function versionMatches(current, expected) {
  return (current ?? initialVersion()) === expected;
}

export function assertVersion(current, expected, subject = '记录') {
  if (!versionMatches(current, expected)) {
    throw new ConflictError(
      `${subject}已被其他写入更新（期望版本 ${expected}，当前 ${current ?? initialVersion()}），请重读后再改`,
      expected,
      current ?? initialVersion(),
    );
  }
}