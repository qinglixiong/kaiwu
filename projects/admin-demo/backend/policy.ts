/**
 * 自包含 RBAC 权限内核（替代旧 D09 门面）：模型即配置、策略即数据、零框架依赖。
 * 角色 → 权限点（admin 通配 '*'），支持 can / permissionsOf / visibleNav 剪枝。
 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import type { NavItem, Permission, Role, UserInfo } from '../contracts/types.d.ts';

export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = Object.freeze(
  CONSTANTS.ROLE_PERMISSIONS as Record<Role, readonly Permission[]>
);

export const NAV_ITEMS: readonly NavItem[] = Object.freeze(CONSTANTS.NAV_ITEMS as NavItem[]);

export const ROLES: readonly Role[] = Object.freeze(CONSTANTS.ROLES as Role[]);

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(ROLE_PERMISSIONS, value);
}

export function can(user: UserInfo | null, perm: Permission): boolean {
  if (!user || typeof perm !== 'string' || !perm) return false;
  const grants = ROLE_PERMISSIONS[user.role];
  if (!grants) return false;
  return grants.includes('*') || grants.includes(perm);
}

export function permissionsOf(user: UserInfo | null): Permission[] {
  if (!user) return [];
  return [...(ROLE_PERMISSIONS[user.role] ?? [])];
}

export function visibleNav(user: UserInfo | null): NavItem[] {
  const prune = (items: readonly NavItem[]): NavItem[] => items
    .filter((item) => can(user, item.perm))
    .map((item) => ({ ...item, children: prune(item.children ?? []) }));
  return prune(NAV_ITEMS);
}
