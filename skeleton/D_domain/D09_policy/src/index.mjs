/**
 * D09 权限策略内核 · 统一出口。
 * 纯内核：模型即配置、策略即数据、判定即纯函数。零 IO、零框架、零全局状态。
 */

export {
  MODEL_RBAC,
  MODEL_RBAC_DOMAIN,
  builtinModel,
  validateModel,
  bindRequest,
  bindPolicy,
} from './model.mjs';

export { createPolicySet } from './policy.mjs';

export { WILDCARD, createEnforcer, checkPerm, enforceWith } from './enforcer.mjs';

export {
  MENU_TYPE,
  SUPER_ROLE_ID,
  isAdminRole,
  isSuperRole,
  allowedMenuIds,
  collectPerms,
  visibleMenus,
  buildMenuTree,
} from './menu-model.mjs';

// scaffold-master 套（菜单/按钮权限＋超管 bypass＋数据范围；多套并存，按配置装配）
export {
  SUPER_ADMIN_CODE,
  SCAFFOLD_MENU_TYPE,
  isSuperAdmin,
  hasPermission,
  allowedMenuIds as scaffoldAllowedMenuIds,
  collectPermissions,
  visibleMenus as scaffoldVisibleMenus,
  buildMenuTree as scaffoldBuildMenuTree,
} from './scaffold-permission.mjs';

export {
  DATA_SCOPE,
  isDataScope,
  deptAndChildIds,
  allScope,
  selfOnly,
  limited,
  resolveDataScope,
  rowInScope,
  filterByScope,
} from './data-scope.mjs';
