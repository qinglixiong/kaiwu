/** 项目内自包含权限套选型（拷贝自平台 D09 纯内核，默认 scaffold 基线，可选 cooladmin 变体）。 */
import * as scaffold from './scaffold-permission.ts';
import * as cooladminMenu from './cooladmin-menu-model.ts';
import * as cooladminPerm from './cooladmin-check-perm.ts';

export const PERMISSION_SETS = Object.freeze({
  scaffold: Object.freeze({ name: 'scaffold', ...scaffold }),
  cooladmin: Object.freeze({ name: 'cooladmin', ...cooladminMenu, ...cooladminPerm }),
});

export function resolvePermissionSet(config = {}) {
  return PERMISSION_SETS[config?.permissionSet] ?? PERMISSION_SETS.scaffold;
}
