/**
 * D09 权限套选型门面（变体点 D09_permission_rules）。
 * 基线＝sets/scaffold（scaffold-master 权限＋数据范围）；变体＝sets/cooladmin（cool-admin 菜单/权限语义）。
 * 「按配置装配」由这里落地：resolvePermissionSet(config) 依 config.permissionSet 选套，缺省回退基线 scaffold。
 * 两套共享 casbin 内核（model/policy/enforcer），差异只在权限/菜单语义；数据范围仅 scaffold 套提供。
 */
import * as scaffold from './sets/scaffold/scaffold-permission.mjs';
import * as scaffoldScope from './sets/scaffold/data-scope.mjs';
import * as cooladminMenu from './sets/cooladmin/menu-model.mjs';
import * as cooladminPerm from './sets/cooladmin/check-perm.mjs';

export const PERMISSION_SETS = Object.freeze({
  scaffold: Object.freeze({
    name: 'scaffold',
    ...scaffold,
    ...scaffoldScope,
  }),
  cooladmin: Object.freeze({
    name: 'cooladmin',
    ...cooladminMenu,
    ...cooladminPerm,
  }),
});

/** 依配置选权限套；未知/缺省回退基线 scaffold（失败不抛，回退默认）。 */
export function resolvePermissionSet(config = {}) {
  const key = config && config.permissionSet;
  return PERMISSION_SETS[key] ?? PERMISSION_SETS.scaffold;
}
