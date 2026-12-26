/**
 * D09 权限策略内核 · 菜单权限模型（等价内化自 cool-admin 的 用户-角色-菜单/按钮 模型）。
 * 纯函数：输入角色/菜单数据，输出权限字符串与可见菜单；零 IO、零框架、零全局状态。
 *
 * 语义对照 cool-admin（midway）：
 *   - getPerms(roleIds)：roleIds 含超管(1) → 全部菜单；否则按 role_menu 关联过滤；菜单 perms 逗号拆分去重
 *   - getMenus(roleIds, isAdmin)：isAdmin → 全部菜单；否则按 role_menu 过滤；orderNum 升序去重
 *   - isAdmin：角色 label 含 'admin'
 */

import type { MenuRow, MenuTreeNode, RoleMenuEdge } from './types.d.ts';

/** 菜单类型（对照 cool-admin：0-目录 1-菜单 2-按钮） */
export const MENU_TYPE = Object.freeze({ DIR: 0, MENU: 1, BUTTON: 2 });
/** 超管角色 ID（cool-admin：roleIds.includes(1) 即超级管理员） */
export const SUPER_ROLE_ID = 1;

/** 是否超管角色（label 含 admin） */
export function isAdminRole(roleLabels: readonly string[]): boolean {
  return Array.isArray(roleLabels) && roleLabels.includes('admin');
}

/** 角色集合里是否存在超管（roleIds 含 SUPER_ROLE_ID） */
export function isSuperRole(roleIds: readonly number[], adminRoleId = SUPER_ROLE_ID): boolean {
  return Array.isArray(roleIds) && roleIds.includes(adminRoleId);
}

/** 按 role_menu 关联取某组角色可用的 menuId 集合；roleMenus: [{roleId, menuId}] */
export function allowedMenuIds(roleIds: readonly number[], roleMenus?: readonly RoleMenuEdge[]): Set<number> {
  const ids = new Set<number>();
  for (const rm of roleMenus || []) {
    if (roleIds.includes(rm.roleId)) ids.add(rm.menuId);
  }
  return ids;
}

/** collectPerms 入参（全部可选，缺省视为空集合） */
export interface CollectPermsParams {
  roleIds?: readonly number[];
  menus?: readonly MenuRow[];
  roleMenus?: readonly RoleMenuEdge[];
  adminRoleId?: number;
}

/** visibleMenus 入参（全部可选，缺省视为空集合） */
export interface VisibleMenusParams {
  roleIds?: readonly number[];
  menus?: readonly MenuRow[];
  roleMenus?: readonly RoleMenuEdge[];
  isAdmin?: boolean;
}

/**
 * 收集权限字符串（对照 cool-admin getPerms）。
 * params: { roleIds, menus, roleMenus, adminRoleId? }
 * 返回去重后的权限点数组。roleIds 为空 → []。
 */
export function collectPerms({ roleIds, menus, roleMenus, adminRoleId = SUPER_ROLE_ID }: CollectPermsParams = {}): string[] {
  if (!Array.isArray(roleIds) || roleIds.length === 0) return [];
  const superRole = isSuperRole(roleIds, adminRoleId);
  const allowed = superRole ? null : allowedMenuIds(roleIds, roleMenus);
  const perms: string[] = [];
  for (const m of menus || []) {
    if (!m || m.perms == null) continue;
    if (allowed !== null && !allowed.has(m.id)) continue;
    for (const raw of String(m.perms).split(',')) {
      const p = raw.trim();
      if (p) perms.push(p);
    }
  }
  return [...new Set(perms)];
}

/**
 * 可见菜单（对照 cool-admin getMenus）。
 * params: { roleIds, menus, roleMenus, isAdmin? }
 * isAdmin=true（角色 label 含 admin）→ 全部菜单；否则按 role_menu 过滤。
 * 结果去重并按 orderNum 升序。
 */
export function visibleMenus({ roleIds, menus, roleMenus, isAdmin = false }: VisibleMenusParams = {}): MenuRow[] {
  const allowed = isAdmin ? null : allowedMenuIds(roleIds || [], roleMenus);
  const seen = new Set<number>();
  const list: MenuRow[] = [];
  for (const m of menus || []) {
    if (!m) continue;
    if (allowed !== null && !allowed.has(m.id)) continue;
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    list.push(m);
  }
  return list.sort((a, b) => (a.orderNum ?? 0) - (b.orderNum ?? 0));
}

/**
 * 菜单树（对照 cool-admin parentId 层级）：根节点 parentId 为空/0。
 * 输入菜单数组，返回带 children 的树；纯函数不修改入参。
 */
export function buildMenuTree(menus: readonly MenuRow[]): MenuTreeNode[] {
  const nodes = new Map<number, MenuTreeNode>();
  for (const m of menus || []) {
    if (!m) continue;
    nodes.set(m.id, { ...m, children: [] });
  }
  const roots: MenuTreeNode[] = [];
  for (const node of nodes.values()) {
    const pid = node.parentId;
    const parent = pid != null && pid !== 0 ? nodes.get(pid) : null;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}
