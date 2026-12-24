/**
 * admin-scaffold 端侧配置（变体点 D09_permission_rules 的装配开关）。
 * permissionSet 选权限套：scaffold（基线，默认）/ cooladmin（变体）。
 * 兼容矩阵：cooladmin × admin-scaffold 当前 blocked（种子/超管语义不同），故默认 scaffold；
 * 环境变量 PERMISSION_SET 可覆盖，未知值由 resolvePermissionSet 回退基线。
 */
export const config = Object.freeze({
  permissionSet: process.env.PERMISSION_SET || 'scaffold',
});
