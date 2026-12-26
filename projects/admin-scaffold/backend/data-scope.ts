/**
 * D09 权限策略内核 · 数据范围模型（等价内化自 scaffold-master 的 data_scope 体系）。
 * 纯函数：输入用户/角色/部门/角色部门授权数据，输出数据范围判据与行过滤；零 IO、零框架、零全局状态。
 *
 * 行为规格（取自公开行为，非源码翻译；来源＝用户自有 MIT 项目 scaffold-master）：
 *   - 五种范围：ALL 全部 / DEPT 本部门 / DEPT_AND_CHILD 本部门及以下 / CUSTOM 自定义 / SELF 仅本人。
 *   - resolve：无用户→仅本人(空)；任一启用角色 ALL→全部；否则按角色范围收集部门 id（去重保序、滤空）。
 *       DEPT→本部门；DEPT_AND_CHILD→本部门＋子树（ancestors 链含本部门）；CUSTOM→该角色授权的部门；SELF→不收集。
 *   - 行过滤判据（与查询语义一致）：allScope 为真 → 全部；否则 row.id===userId（本人行）
 *       OR（deptIds 非空且 row.deptId ∈ deptIds）。三者 OR。
 *   - 子树：deptId 自身 ＋ ancestors 逗号链包含 deptId 的部门（FIND_IN_SET 语义）。
 */

import type { DataScopeName, ScopeCriteria, ScopeDept, ScopeRole, RoleDeptGrant, ResolveScopeInput, ScopeRow, TenantRow } from './types.d.ts';

/** 数据范围枚举（封闭词表，不许私自扩展） */
export const DATA_SCOPE = Object.freeze({
  ALL: 'ALL',
  DEPT: 'DEPT',
  DEPT_AND_CHILD: 'DEPT_AND_CHILD',
  CUSTOM: 'CUSTOM',
  SELF: 'SELF',
} as const);

const SCOPE_VALUES = Object.freeze(Object.values(DATA_SCOPE));

/** 是否合法范围值 */
export function isDataScope(value: unknown): value is DataScopeName {
  return (SCOPE_VALUES as readonly unknown[]).includes(value);
}

/** ancestors 归一化为 id 字符串数组（支持 '0,1,2' 字符串或数组） */
function ancestorIds(ancestors: ScopeDept['ancestors']): string[] {
  if (Array.isArray(ancestors)) return ancestors.map((x) => String(x));
  if (ancestors == null || ancestors === '') return [];
  return String(ancestors).split(',').map((s) => s.trim()).filter((s) => s !== '');
}

/**
 * 本部门及以下子树 id（含自身）。depts: [{id, ancestors}]。
 * 语义＝deptId 自身 ＋ ancestors 链包含 deptId 的部门（FIND_IN_SET）。去重保序。
 */
export function deptAndChildIds(deptId: number | null | undefined, depts?: readonly ScopeDept[] | null): number[] {
  if (deptId == null) return [];
  const target = String(deptId);
  const ids = [deptId];
  for (const d of depts || []) {
    if (!d || d.id == null) continue;
    if (String(d.id) === target) continue;
    if (ancestorIds(d.ancestors).includes(target)) ids.push(d.id);
  }
  return [...new Set(ids)];
}

/** 判据构造：全部 */
export function allScope(): ScopeCriteria {
  return Object.freeze({ allScope: true, userId: null, deptIds: Object.freeze([]) });
}
/** 判据构造：仅本人（userId 可空） */
export function selfOnly(userId?: number | null): ScopeCriteria {
  return Object.freeze({ allScope: false, userId: userId ?? null, deptIds: Object.freeze([]) });
}
/** 判据构造：限定部门（去重保序、滤空） */
export function limited(userId: number | null | undefined, deptIds?: readonly (number | null | undefined)[] | null): ScopeCriteria {
  const seen = new Set<number>();
  const ids: number[] = [];
  for (const id of deptIds || []) {
    if (id == null) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return Object.freeze({ allScope: false, userId: userId ?? null, deptIds: Object.freeze(ids) });
}

/**
 * 解析数据范围判据（等价 scaffold-master SystemDataScopeResolver.resolve）。
 * params:
 *   user: {id, deptId} | null（无用户/无 id → 仅本人空）
 *   roles: [{id, dataScope}]（调用方传入「启用」角色集合；准入过滤是适配器职责）
 *   depts: [{id, ancestors}]（用于 DEPT_AND_CHILD 子树）
 *   roleDepts: [{roleId, deptId}]（CUSTOM 范围的角色部门授权）
 * 返回冻结判据 {allScope, userId, deptIds}。纯函数，不修改入参。
 */
export function resolveDataScope({ user, roles, depts, roleDepts }: ResolveScopeInput = {}): ScopeCriteria {
  if (!user || user.id == null) return selfOnly(null);
  const activeRoles = Array.isArray(roles) ? roles : [];
  if (activeRoles.some((r) => r && r.dataScope === DATA_SCOPE.ALL)) return allScope();

  const deptIds: number[] = [];
  for (const role of activeRoles) {
    if (!role) continue;
    const scope = role.dataScope;
    if (scope === DATA_SCOPE.DEPT && user.deptId != null) {
      deptIds.push(user.deptId);
    } else if (scope === DATA_SCOPE.DEPT_AND_CHILD && user.deptId != null) {
      deptIds.push(...deptAndChildIds(user.deptId, depts));
    } else if (scope === DATA_SCOPE.CUSTOM && role.id != null) {
      for (const rd of roleDepts || []) {
        if (rd && rd.roleId === role.id && rd.deptId != null) deptIds.push(rd.deptId);
      }
    }
    // SELF：不收集部门，落到本人行过滤
  }
  return limited(user.id, deptIds);
}

/**
 * 行是否在数据范围内（等价查询 WHERE：allScope OR id=userId OR dept_id IN deptIds）。
 * row: {id, deptId}；criteria: resolveDataScope 产物。纯判定。
 */
export function rowInScope(row: ScopeRow | null | undefined, criteria: ScopeCriteria | null | undefined): boolean {
  if (!row || !criteria) return false;
  if (criteria.allScope) return true;
  if (criteria.userId != null && row.id === criteria.userId) return true;
  const deptIds = criteria.deptIds || [];
  if (deptIds.length > 0 && row.deptId != null && deptIds.includes(row.deptId)) return true;
  return false;
}

/** 按数据范围过滤行集合（保序，不修改入参） */
export function filterByScope<T extends ScopeRow>(rows: readonly T[] | null | undefined, criteria: ScopeCriteria | null | undefined): T[] {
  return (rows || []).filter((row) => rowInScope(row, criteria));
}

/* —— PT-06 多租户：row-tenant 维度隔离（租户键过滤 / 跨租户拒绝） —— */

/** 跨租户访问被拒绝（fail-closed）。 */
export class TenantIsolationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TenantIsolationError';
  }
}

/** 租户判据构造（tenantId 归一为字符串；空值判据为 null，表示未绑定租户）。 */
export function tenantScope(tenantId: unknown): Readonly<{ tenantId: string | null }> {
  if (tenantId == null || tenantId === '') return Object.freeze({ tenantId: null });
  return Object.freeze({ tenantId: String(tenantId) });
}

/** 行是否属于指定租户；行缺租户键、判据为空或不匹配一律拒绝（不放行）。 */
export function rowInTenant(row: TenantRow | null | undefined, tenantId: unknown): boolean {
  if (!row || tenantId == null || tenantId === '') return false;
  if (row.tenantId == null) return false;
  return String(row.tenantId) === String(tenantId);
}

/** 按租户过滤行集合（保序，不修改入参）。 */
export function filterByTenant<T extends TenantRow>(rows: readonly T[] | null | undefined, tenantId: unknown): T[] {
  return (rows || []).filter((row) => rowInTenant(row, tenantId));
}

/** 行同时满足数据范围判据与租户隔离（范围 AND 租户）。 */
export function rowInScopeAndTenant(row: TenantRow | null | undefined, criteria: ScopeCriteria | null | undefined, tenantId: unknown): boolean {
  return rowInScope(row, criteria) && rowInTenant(row, tenantId);
}

/** 写操作租户守卫：跨租户行直接拒绝（抛 TenantIsolationError）；同租户放行。 */
export function assertSameTenant(row: TenantRow | null | undefined, tenantId: unknown): true {
  if (!rowInTenant(row, tenantId)) {
    throw new TenantIsolationError('跨租户访问被拒绝：行租户与当前租户不一致');
  }
  return true;
}
