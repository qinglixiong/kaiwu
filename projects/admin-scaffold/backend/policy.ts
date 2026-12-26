/** 项目内自包含权限套选型（拷贝自平台 D09 纯内核，默认 scaffold 基线，可选 cooladmin 变体）。 */
import * as scaffold from './scaffold-permission.ts';
import * as cooladminMenu from './cooladmin-menu-model.ts';
import * as cooladminPerm from './cooladmin-check-perm.ts';

const scaffoldSet = Object.freeze({ name: 'scaffold', ...scaffold });
const cooladminSet = Object.freeze({ name: 'cooladmin', ...cooladminMenu, ...cooladminPerm });

export const PERMISSION_SETS = Object.freeze({ scaffold: scaffoldSet, cooladmin: cooladminSet });

/**
 * admin-scaffold 只消费 scaffold 权限语义（cooladmin × admin-scaffold 兼容矩阵当前 blocked），
 * 故返回类型按 scaffold 套声明；未知/缺省配置回退基线 scaffold。
 */
export function resolvePermissionSet(config: { permissionSet?: string | undefined } = {}): typeof scaffoldSet {
  const key = config?.permissionSet;
  const picked = key === 'cooladmin' ? cooladminSet : scaffoldSet;
  return picked as unknown as typeof scaffoldSet;
}
