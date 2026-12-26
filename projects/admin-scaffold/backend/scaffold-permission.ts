/**
 * D09 权限策略内核 · scaffold-master 权限套（菜单/按钮权限 ＋ 超管 bypass ＋ 状态门）。
 * 等价内化自用户自有 MIT 项目 scaffold-master 的公开行为规格；纯函数，零 IO、零框架、零全局状态。
 *
 * 行为规格：
 *   - hasPermission：用户不存在或 status≠1 → false；角色码含 super_admin → true；否则权限点集合含该码。
 *   - 菜单/按钮：menu_type ∈ dir(目录)/menu(页面)/btn(操作)；permission 为权限码（dir 通常空）。
 *   - 超管（角色码 super_admin）可见全部「启用且可见」菜单并拥有全部操作权限；
 *     其余角色按 role_menu 关联过滤；无可用菜单 → 空（登录后「暂未分配可用菜单」）。
 *   - 与 cool-admin 套差异：超管判定按 role_code='super_admin'（非 label 含 admin / roleId=1）；
 *     菜单类型为字符串 dir/menu/btn（非 0/1/2）；permission 单码（非逗号多码）。多套并存，按配置装配。
 */

import type { PermissionQuery, PermissionCheckInput, MenuLike, MenuLikeNode, RoleMenu } from './types.d.ts';

/** 超管角色码（scaffold-master：role_code='super_admin'） */
export const SUPER_ADMIN_CODE = 'super_admin';

/** 菜单类型（封闭词表） */
export const SCAFFOLD_MENU_TYPE = Object.freeze({ DIR: 'dir', MENU: 'menu', BTN: 'btn' });

/** 角色码集合是否含超管 */
export function isSuperAdmin(roleCodes: unknown): boolean {
  return Array.isArray(roleCodes) && (roleCodes as readonly unknown[]).includes(SUPER_ADMIN_CODE);
}

/**
 * 权限判定（等价 SystemPermissionResolver.hasPermission）。
 * params: { user:{status}|null, roleCodes:[], permissions:[] }, permission:string
 * 用户缺失/停用 → false；超管 → true；否则 permissions 含 permission。
 */
export function hasPermission({ user, roleCodes, permissions }: PermissionCheckInput = {}, permission: string): boolean {
  if (!user || user.status !== 1) return false;
  if (isSuperAdmin(roleCodes)) return true;
  return Array.isArray(permissions) && (permissions as readonly string[]).includes(permission);
}

/** 按 role_menu 取角色集合可用 menuId 集合。roleMenus:[{roleId,menuId}] */
export function allowedMenuIds(roleIds: readonly number[] | null | undefined, roleMenus: readonly RoleMenu[] | null | undefined): Set<number> {
  const ids = new Set<number>();
  for (const rm of roleMenus || []) {
    if (rm && Array.isArray(roleIds) && roleIds.includes(rm.roleId)) ids.add(rm.menuId);
  }
  return ids;
}

/** 菜单是否「启用且可见」（status===1 && visible===1） */
function enabledVisible(m: MenuLike | null | undefined): boolean {
  return Boolean(m && m.status === 1 && m.visible === 1);
}

/**
 * 收集权限点（含按钮）。超管→全部启用可见菜单的 permission；否则按 role_menu 过滤。
 * menus:[{id,permission,menuType,status,visible}]；返回去重非空权限码数组。
 */
export function collectPermissions({ roleIds, menus, roleMenus, roleCodes }: PermissionQuery = {}): string[] {
  const superAdmin = isSuperAdmin(roleCodes);
  const allowed = superAdmin ? null : allowedMenuIds(roleIds || [], roleMenus);
  const perms: string[] = [];
  for (const m of menus || []) {
    if (!enabledVisible(m)) continue;
    if (allowed && !allowed.has(m.id)) continue;
    const p = m.permission == null ? '' : String(m.permission).trim();
    if (p) perms.push(p);
  }
  return [...new Set(perms)];
}

/**
 * 可见菜单（dir/menu，排除 btn 操作点）。超管→全部启用可见；否则 role_menu 过滤。
 * 去重并按 sort 升序（同 sort 按 id）。返回菜单数组（不含 children）。
 */
export function visibleMenus({ roleIds, menus, roleMenus, roleCodes }: PermissionQuery = {}): MenuLike[] {
  const superAdmin = isSuperAdmin(roleCodes);
  const allowed = superAdmin ? null : allowedMenuIds(roleIds || [], roleMenus);
  const seen = new Set<number>();
  const list: MenuLike[] = [];
  for (const m of menus || []) {
    if (!enabledVisible(m)) continue;
    if (m.menuType === SCAFFOLD_MENU_TYPE.BTN) continue;
    if (allowed && !allowed.has(m.id)) continue;
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    list.push(m);
  }
  return list.sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || (a.id ?? 0) - (b.id ?? 0));
}

/**
 * 菜单树（parentId 层级，根 parentId=0）。输入可见菜单数组，输出带 children 的树；不修改入参。
 */
export function buildMenuTree(menus: readonly MenuLike[] | null | undefined): MenuLikeNode[] {
  const nodes = new Map<number, MenuLikeNode>();
  for (const m of menus || []) {
    if (!m) continue;
    nodes.set(m.id, { ...m, children: [] });
  }
  const roots: MenuLikeNode[] = [];
  for (const node of nodes.values()) {
    const pid = node.parentId;
    const parent = pid != null && pid !== 0 ? nodes.get(pid) : null;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}
