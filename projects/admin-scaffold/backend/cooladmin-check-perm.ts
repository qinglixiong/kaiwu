/**
 * cooladmin 权限套 · 权限组合判定（等价内化自 cool-admin 的 checkPerm 业务规则）。
 * 纯函数：把「单一权限点」与「or/and 组合」统一收敛到同一个 can 判定上。
 *   - 字符串：直接 can
 *   - { or: [...] }：任一满足即真
 *   - { and: [...] }：全部满足才真
 * 属 cooladmin 套的权限语义（与 menu-model 的超管/菜单口径配套），非 casbin 内核。
 */
export type PermissionChecker = (value: string) => boolean;

export function checkPerm(can: PermissionChecker, value: unknown): boolean {
  if (!value) return false;
  if (typeof value === 'string') return can(value);
  if (typeof value === 'object' && value !== null) {
    const combo = value as { or?: unknown; and?: unknown };
    if (Array.isArray(combo.or)) return combo.or.some((v) => checkPerm(can, v));
    if (Array.isArray(combo.and)) return combo.and.every((v) => checkPerm(can, v));
  }
  return false;
}
