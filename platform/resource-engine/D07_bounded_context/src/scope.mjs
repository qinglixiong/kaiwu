export const SCOPE_DEFAULT_FIELD = { member: 'projectId', own: '' };
export const SCOPE_DEFAULT_DIMENSION = 'project';
/** 规则的一句话描述（审计与拒绝原因用） */
export function describeScope(scope) {
    if (!scope)
        return 'none';
    if (scope.kind === 'all')
        return 'all';
    if (scope.kind === 'member') {
        return `member:${scope.field ?? SCOPE_DEFAULT_FIELD.member}:${scope.dimension ?? SCOPE_DEFAULT_DIMENSION}`;
    }
    if (scope.kind === 'own')
        return `own:${scope.field ?? '(未声明)'}`;
    return `unknown:${String(scope.kind)}`;
}
function ownIds(subject) {
    const id = subject.actorId.trim();
    return id ? [id] : [];
}
/** 判定规则在当前主体下是否可用，可用时返回应合并的过滤条件（null = 不按行过滤） */
export function decideScope(scope, subject) {
    if (!scope)
        return { allow: true, filter: null };
    if (!subject)
        return { allow: false, reason: '缺少主体：无法判定数据范围' };
    if (subject.global)
        return { allow: true, filter: null };
    if (scope.kind === 'all')
        return { allow: true, filter: null };
    if (scope.kind === 'member') {
        const field = scope.field ?? SCOPE_DEFAULT_FIELD.member;
        if (!field)
            return { allow: false, reason: '数据范围缺少归属字段' };
        const dimension = scope.dimension ?? SCOPE_DEFAULT_DIMENSION;
        const ids = (subject.memberships?.[dimension] ?? []).filter((id) => Boolean(id));
        if (!ids.length)
            return { allow: false, reason: `主体不属于任何 ${dimension}：拒绝访问` };
        return { allow: true, filter: { field, op: 'in', value: [...ids] } };
    }
    if (scope.kind === 'own') {
        const field = scope.field;
        if (!field)
            return { allow: false, reason: '自有范围未声明归属字段' };
        const ids = ownIds(subject);
        if (!ids.length)
            return { allow: false, reason: '缺少主体标识：拒绝访问' };
        return { allow: true, filter: { field, op: 'in', value: ids } };
    }
    return { allow: false, reason: `未知数据范围规则：${describeScope(scope)}` };
}
/** 便捷形态：过滤条件 / null（不按行过滤）/ 'deny'（该主体在此范围内没有任何行） */
export function scopeFilter(scope, subject) {
    const decision = decideScope(scope, subject);
    if (!decision.allow)
        return 'deny';
    return decision.filter;
}
/** 把范围条件并入查询/聚合规格（filters 是"与"，与调用方已有条件叠加） */
export function applyScope(spec, scope, subject) {
    const decision = decideScope(scope, subject);
    if (!decision.allow)
        return 'deny';
    if (!decision.filter)
        return (spec ?? {});
    const base = (spec ?? {});
    return { ...base, filters: [...(base.filters ?? []), decision.filter] };
}
/** 单行判定（写入前核对、详情回读）：与过滤条件语义必须一致 */
export function inScope(scope, subject, row) {
    const decision = decideScope(scope, subject);
    if (!decision.allow)
        return false;
    if (!decision.filter)
        return true;
    if (!row)
        return false;
    const value = row[decision.filter.field];
    const expected = decision.filter.value;
    return Array.isArray(expected) && expected.includes(value);
}
/**
 * 取值形态（给"先取全量再按标识裁剪"的读接口用）：
 *  - 'all'：不裁剪；
 *  - 'deny'：一行都不允许（调用方应返回空，而不是泄露全集）；
 *  - 数组：只允许这些标识（与 decideScope 生成的 in 条件同源）。
 */
export function scopeValues(scope, subject) {
    const decision = decideScope(scope, subject);
    if (!decision.allow)
        return 'deny';
    if (!decision.filter)
        return 'all';
    return Array.isArray(decision.filter.value) ? decision.filter.value : 'deny';
}
