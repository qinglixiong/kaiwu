/**
 * D09 CRUD 校验套 · 纯函数内核（规格重实现自 scaffold-master validate.ts + SystemManagementService 写保护守卫）。
 * 表单校验规则＋实体写保护（内置管理员/内置角色/唯一编码/引用完整性），零 IO、零框架。
 * 规则返回错误文案，返回 undefined/null 表示通过。
 */

const isEmpty = (v) => v === undefined || v === null || String(v).trim() === '';

export const required = (message) => (v) => (isEmpty(v) ? message : undefined);
export const pattern = (regexp, message) => (v) => (isEmpty(v) || regexp.test(String(v)) ? undefined : message);
export const maxLength = (max, message) => (v) => (isEmpty(v) || String(v).length <= max ? undefined : message ?? `不能超过 ${max} 个字符`);
export const minLength = (min, message) => (v) => (isEmpty(v) || String(v).length >= min ? undefined : message ?? `至少 ${min} 个字符`);
export const phone = pattern(/^[\d-]{7,20}$/, '手机号格式不正确');
export const email = pattern(/^\S+@\S+\.\S+$/, '邮箱格式不正确');

/** 按字段规则集校验，返回 { 字段: 错误文案 }，空对象表示全部通过。 */
export function validate(form, rules) {
  const errors = {};
  for (const key of Object.keys(rules)) {
    for (const rule of rules[key] ?? []) {
      const message = rule(form[key]);
      if (message) { errors[key] = message; break; }
    }
  }
  return errors;
}

/* ── 实体写保护守卫（返回错误文案或 null）── */

/** 密码长度 6–64。 */
export function guardPassword(password) {
  const len = String(password ?? '').length;
  return len < 6 || len > 64 ? '密码长度必须在6到64位之间' : null;
}

/** 用户状态只能 0/1。 */
export function guardUserStatus(status) {
  return Number(status) === 0 || Number(status) === 1 ? null : '用户状态只能为正常或停用';
}

/** 登录账号唯一（excludeId 编辑时排除自身）。 */
export function guardUsernameUnique(users, username, excludeId) {
  const dup = users.some((u) => u.username === username && u.id !== excludeId);
  return dup ? '登录账号已存在' : null;
}

/** 内置管理员（id=1）不允许停用/删除。 */
export function guardBuiltinAdmin(user, action) {
  if (user && user.id === 1) {
    if (action === 'disable') return '内置管理员不允许停用';
    if (action === 'remove') return '内置管理员不允许删除';
  }
  return null;
}

/** 角色编码唯一。 */
export function guardRoleCodeUnique(roles, code, excludeId) {
  return roles.some((r) => r.code === code && r.id !== excludeId) ? '角色编码已存在' : null;
}

/** 内置角色不可编辑/删除。 */
export function guardBuiltinRole(role) {
  return role && role.builtin === 1 ? '角色不存在、已删除或为内置角色' : null;
}

/** 角色已分配用户不能删除。 */
export function guardRoleInUse(userRoles, roleId) {
  return userRoles.some((ur) => ur.roleId === roleId) ? '角色已分配用户，不能删除' : null;
}

/** 岗位编码唯一。 */
export function guardPostCodeUnique(posts, code, excludeId) {
  return posts.some((p) => p.code === code && p.id !== excludeId) ? '岗位编码已存在' : null;
}

/** 部门存在下级不能删除。 */
export function guardDeptHasChildren(depts, deptId) {
  return depts.some((d) => d.parentId === deptId) ? '存在下级部门，不能删除' : null;
}

/** 部门已关联用户不能删除。 */
export function guardDeptInUse(users, deptId) {
  return users.some((u) => u.deptId === deptId) ? '部门已关联用户，不能删除' : null;
}

/** 字典类型唯一。 */
export function guardDictTypeUnique(types, type, excludeId) {
  return types.some((t) => t.type === type && t.id !== excludeId) ? '字典类型已存在' : null;
}

/** 参数键名唯一。 */
export function guardConfigKeyUnique(configs, key, excludeId) {
  return configs.some((c) => c.key === key && c.id !== excludeId) ? '参数键名已存在' : null;
}