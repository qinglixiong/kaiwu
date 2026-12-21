/**
 * 权限点匹配（纯函数，零 IO）。失败关闭（默认拒绝）。
 * 支持三种匹配：
 *   - `*`           超级权限，放行一切
 *   - `模块:*`       前缀通配，放行该模块全部权限点
 *   - `模块:动作`    精确匹配
 *
 * 这里只管"这个点位有没有"，不关心主体是谁、通道是什么、数据范围多大：
 * 判定入口在 `@kernel/domain/policy.ts`（主体 + 策略 + 资源 + 上下文），
 * 行级可见性在 `@kernel/domain/scope.ts`，关系在 `@kernel/domain/relations.ts`。
 */
export function permissionGranted(granted, required) {
    if (granted.includes('*'))
        return true;
    if (granted.includes(required))
        return true;
    // 点位用 `模块.动作`（点号）为主，也接受 `模块:动作`（冒号）；通配写 `模块:*` 或 `模块.*`
    const prefix = required.split(/[:.]/)[0];
    if (!prefix)
        return false;
    if (granted.includes(`${prefix}:*`) || granted.includes(`${prefix}.*`))
        return true;
    return false;
}
/** 任一权限点满足即放行 */
export function canAny(granted, required) {
    return required.some((r) => permissionGranted(granted, r));
}
/** 全部权限点都满足才放行 */
export function canAll(granted, required) {
    return required.every((r) => permissionGranted(granted, r));
}
