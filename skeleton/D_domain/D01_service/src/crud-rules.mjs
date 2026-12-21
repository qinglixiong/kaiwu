/**
 * D01 领域服务 · CRUD 校验与写保护守卫（规格重实现自 scaffold-master validate.ts + SystemManagementService）。
 * 归位依据：写保护是跨对象业务规则（角色×用户、部门×用户/下级）→ D01 领域服务；
 *          规则用 D06 不变量原语（invariant）表达——D06 只收原语不收业务内容（D06.json 边界），业务域用原语写规则。
 * 表单校验规则＋实体写保护，零 IO、零框架。守卫返回错误文案，返回 null 表示通过（文案与判定逐字不变）。
 */
import { invariant } from '../../D06_invariant/src/invariant.mjs';

const isEmpty = (v) => v === undefined || v === null || String(v).trim() === '';

/* ── 表单字段校验（输入规则，输出 {字段:文案}，与不变量抛错契约不同，独立保留）── */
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

/* ── 实体写保护守卫（D06 invariant 规则对象；validate 不抛，取 message 或 null）── */
const guardOf = (rule) => (subject) => rule.validate(subject)?.message ?? null;
const dupBy = (rows, field, value, excludeId) => rows.some((r) => r[field] === value && r.id !== excludeId);

const PASSWORD_LENGTH = invariant('PASSWORD_LENGTH', '密码长度必须在6到64位之间', (p) => { const n = String(p ?? '').length; return n >= 6 && n <= 64; });
const USER_STATUS = invariant('USER_STATUS', '用户状态只能为正常或停用', (s) => Number(s) === 0 || Number(s) === 1);
const USERNAME_UNIQUE = invariant('USERNAME_UNIQUE', '登录账号已存在', ({ users, username, excludeId }) => !dupBy(users, 'username', username, excludeId));
const BUILTIN_ADMIN_DISABLE = invariant('BUILTIN_ADMIN_DISABLE', '内置管理员不允许停用', (u) => !(u && u.id === 1));
const BUILTIN_ADMIN_REMOVE = invariant('BUILTIN_ADMIN_REMOVE', '内置管理员不允许删除', (u) => !(u && u.id === 1));
const ROLE_CODE_UNIQUE = invariant('ROLE_CODE_UNIQUE', '角色编码已存在', ({ roles, code, excludeId }) => !dupBy(roles, 'code', code, excludeId));
const BUILTIN_ROLE = invariant('BUILTIN_ROLE', '角色不存在、已删除或为内置角色', (r) => !(r && r.builtin === 1));
const ROLE_IN_USE = invariant('ROLE_IN_USE', '角色已分配用户，不能删除', ({ userRoles, roleId }) => !userRoles.some((ur) => ur.roleId === roleId));
const POST_CODE_UNIQUE = invariant('POST_CODE_UNIQUE', '岗位编码已存在', ({ posts, code, excludeId }) => !dupBy(posts, 'code', code, excludeId));
const DEPT_HAS_CHILDREN = invariant('DEPT_HAS_CHILDREN', '存在下级部门，不能删除', ({ depts, deptId }) => !depts.some((d) => d.parentId === deptId));
const DEPT_IN_USE = invariant('DEPT_IN_USE', '部门已关联用户，不能删除', ({ users, deptId }) => !users.some((u) => u.deptId === deptId));
const DICT_TYPE_UNIQUE = invariant('DICT_TYPE_UNIQUE', '字典类型已存在', ({ types, type, excludeId }) => !dupBy(types, 'type', type, excludeId));
const CONFIG_KEY_UNIQUE = invariant('CONFIG_KEY_UNIQUE', '参数键名已存在', ({ configs, key, excludeId }) => !dupBy(configs, 'key', key, excludeId));

/** 密码长度 6–64。 */
export const guardPassword = guardOf(PASSWORD_LENGTH);
/** 用户状态只能 0/1。 */
export const guardUserStatus = guardOf(USER_STATUS);
/** 登录账号唯一（excludeId 编辑时排除自身）。 */
export const guardUsernameUnique = (users, username, excludeId) => USERNAME_UNIQUE.validate({ users, username, excludeId })?.message ?? null;
/** 内置管理员（id=1）不允许停用/删除。 */
export function guardBuiltinAdmin(user, action) {
  const rule = action === 'disable' ? BUILTIN_ADMIN_DISABLE : action === 'remove' ? BUILTIN_ADMIN_REMOVE : null;
  return rule ? (rule.validate(user)?.message ?? null) : null;
}
/** 角色编码唯一。 */
export const guardRoleCodeUnique = (roles, code, excludeId) => ROLE_CODE_UNIQUE.validate({ roles, code, excludeId })?.message ?? null;
/** 内置角色不可编辑/删除。 */
export const guardBuiltinRole = guardOf(BUILTIN_ROLE);
/** 角色已分配用户不能删除。 */
export const guardRoleInUse = (userRoles, roleId) => ROLE_IN_USE.validate({ userRoles, roleId })?.message ?? null;
/** 岗位编码唯一。 */
export const guardPostCodeUnique = (posts, code, excludeId) => POST_CODE_UNIQUE.validate({ posts, code, excludeId })?.message ?? null;
/** 部门存在下级不能删除。 */
export const guardDeptHasChildren = (depts, deptId) => DEPT_HAS_CHILDREN.validate({ depts, deptId })?.message ?? null;
/** 部门已关联用户不能删除。 */
export const guardDeptInUse = (users, deptId) => DEPT_IN_USE.validate({ users, deptId })?.message ?? null;
/** 字典类型唯一。 */
export const guardDictTypeUnique = (types, type, excludeId) => DICT_TYPE_UNIQUE.validate({ types, type, excludeId })?.message ?? null;
/** 参数键名唯一。 */
export const guardConfigKeyUnique = (configs, key, excludeId) => CONFIG_KEY_UNIQUE.validate({ configs, key, excludeId })?.message ?? null;