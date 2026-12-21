/**
 * 写入一致性规则（纯规则）：乐观并发控制。
 *
 * 边界（行业通行做法，不造分布式事务）：
 *  - 单库单行并发 = 版本号比较写（compare-and-set），冲突显式报 409，由调用方决定重读或让用户重试；
 *  - 跨行/跨表原子性交给适配器的 transaction（DataSource.transaction），本模块不模拟两阶段提交；
 *  - 表声明里有 version 列才启用；没声明就是普通覆盖写，不假装有并发保护。
 */
export const VERSION_FIELD = 'version';
/** 写入冲突（HTTP 409）：期望版本与库内版本不一致 */
export class ConflictError extends Error {
    status = 409;
    expected;
    actual;
    constructor(message, expected, actual = null) {
        super(message);
        this.name = 'ConflictError';
        this.expected = expected;
        this.actual = actual;
    }
}
export function isConflict(error) {
    return error instanceof ConflictError;
}
/** 新行初始版本 */
export function initialVersion() {
    return 1;
}
/** 成功写入后的版本 */
export function nextVersion(current) {
    return (Number.isFinite(current) ? Math.trunc(current) : 0) + 1;
}
/** 期待版本是否匹配（未声明版本的行按 1 处理） */
export function versionMatches(current, expected) {
    return (current ?? initialVersion()) === expected;
}
export function assertVersion(current, expected, subject = '记录') {
    if (!versionMatches(current, expected)) {
        throw new ConflictError(`${subject}已被其他写入更新（期望版本 ${expected}，当前 ${current ?? initialVersion()}），请重读后再改`, expected, current ?? initialVersion());
    }
}
