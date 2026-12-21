/**
 * 通用状态机（纯函数，零 IO）。
 * 声明"哪些状态可以迁到哪些状态"，检查某次迁移是否合法。失败关闭（默认拒绝）。
 */
/** 是否允许 from → to；同状态视为允许（幂等） */
export function canTransition(transitions, from, to) {
    if (from === to)
        return true;
    const allowed = transitions[from];
    return allowed ? allowed.includes(to) : false;
}
/** 不合法就抛错，合法静默通过 */
export function assertTransition(transitions, from, to, label = '状态迁移') {
    if (!canTransition(transitions, from, to)) {
        throw new Error(`${label}不允许：${from} → ${to}`);
    }
}
