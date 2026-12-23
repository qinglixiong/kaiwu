/**
 * D09 策略规则层 · 统一出口（只收可插拔策略：casbin 权限内核＋权限套＋数据范围）。
 * 代码生成/日志统计/CRUD 守卫属领域服务，已归位 D01_service（S22 / ADR-0006）。
 * 权限套经变体点 D09_permission_rules 装配：基线 sets/scaffold，变体 sets/cooladmin；
 * 端侧用 resolvePermissionSet(config) 按配置选套；下列稳定别名保持消费方零改动。
 */

export {
  MODEL_RBAC,
  MODEL_RBAC_DOMAIN,
  MODEL_ABAC,
  MODEL_ABAC_DENY_OVERRIDE,
  builtinModel,
  validateModel,
  bindRequest,
  bindPolicy,
} from './model.mjs';

export {
  EFFECTS,
  EFFECT_STRATEGIES,
  ABAC_MAX_DEPTH,
  ABAC_MAX_NODES,
  validateTerm,
  validateCondition,
  resolveAttr,
  compileCondition,
  evaluateCondition,
  isValidEffect,
} from './abac.mjs';

export { createPolicySet } from './policy.mjs';

export { WILDCARD, createEnforcer, enforceWith } from './enforcer.mjs';

// 权限套选型门面（变体点 D09_permission_rules）
export { PERMISSION_SETS, resolvePermissionSet } from './permission-sets.mjs';

// cooladmin 套（菜单/超管/权限组合口径）
export {
  MENU_TYPE,
  SUPER_ROLE_ID,
  isAdminRole,
  isSuperRole,
  allowedMenuIds,
  collectPerms,
  visibleMenus,
  buildMenuTree,
} from './sets/cooladmin/menu-model.mjs';
export { checkPerm } from './sets/cooladmin/check-perm.mjs';

// scaffold 套（菜单/按钮权限＋超管 bypass；与 cooladmin 同名函数以 scaffold* 别名区分）
export {
  SUPER_ADMIN_CODE,
  SCAFFOLD_MENU_TYPE,
  isSuperAdmin,
  hasPermission,
  allowedMenuIds as scaffoldAllowedMenuIds,
  collectPermissions,
  visibleMenus as scaffoldVisibleMenus,
  buildMenuTree as scaffoldBuildMenuTree,
} from './sets/scaffold/scaffold-permission.mjs';

// scaffold 套数据范围（cooladmin 套不提供）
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
  tenantScope,
  rowInTenant,
  filterByTenant,
  rowInScopeAndTenant,
  assertSameTenant,
  TenantIsolationError,
} from './sets/scaffold/data-scope.mjs';
