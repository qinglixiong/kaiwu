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

// scaffold-master 代码生成器套（表结构→命名→7文件模板；ZIP 打包属端侧编排）
export {
  lowerCamel,
  upperCamel,
  decapitalize,
  moduleName,
  businessName,
  javaType,
  formType,
  queryField,
  tableRow,
  columnRow,
  renderFiles,
  preview as codegenPreview,
} from './codegen.mjs';

// scaffold-master 监控日志套（过滤/分页/概览/趋势/热力/泳道/CSV；时间由入参注入）
export {
  parseTime,
  normalizePage,
  paginate,
  filterOperLogs,
  filterLoginLogs,
  operStats,
  loginStats,
  loginHeatmap,
  operTimeline,
  operLogsCsv,
  loginLogsCsv,
  DEFAULT_ALERT_THRESHOLD,
  MERGE_GAP_SECONDS,
  BLOCK_ID_LIMIT,
} from './log-query.mjs';

// scaffold-master CRUD 校验套（表单规则＋实体写保护守卫）
export {
  required,
  pattern,
  maxLength,
  minLength,
  phone,
  email,
  validate,
  guardPassword,
  guardUserStatus,
  guardUsernameUnique,
  guardBuiltinAdmin,
  guardRoleCodeUnique,
  guardBuiltinRole,
  guardRoleInUse,
  guardPostCodeUnique,
  guardDeptHasChildren,
  guardDeptInUse,
  guardDictTypeUnique,
  guardConfigKeyUnique,
} from './crud-rules.mjs';
