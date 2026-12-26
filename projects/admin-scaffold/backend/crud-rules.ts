/**
 * D01 领域服务 · CRUD 校验与写保护守卫（规格重实现自 scaffold-master validate.ts + SystemManagementService）。
 * 归位依据：写保护是跨对象业务规则（角色×用户、部门×用户/下级）→ D01 领域服务；
 *          规则用 D06 不变量原语（invariant）表达——D06 只收原语不收业务内容（D06.json 边界），业务域用原语写规则。
 * 表单校验规则＋实体写保护，零 IO、零框架。守卫返回错误文案，返回 null 表示通过（文案与判定逐字不变）。
 */
import { invariant } from './invariant.ts';
import type { UserRecord, Role, Post, Dept, UserRole, DictType, Config } from './types.d.ts';

export type FormRule = (value: unknown) => string | undefined;

const isEmpty = (v: unknown): boolean => v === undefined || v === null || String(v).trim() === '';

/* ── 表单字段校验（输入规则，输出 {字段:文案}，与不变量抛错契约不同，独立保留）── */
export const required = (message: string): FormRule => (v) => (isEmpty(v) ? message : undefined);
export const pattern = (regexp: RegExp, message: string): FormRule => (v) => (isEmpty(v) || regexp.test(String(v)) ? undefined : message);
export const maxLength = (max: number, message?: string): FormRule => (v) => (isEmpty(v) || String(v).length <= max ? undefined : message ?? `不能超过 ${max} 个字符`);
export const minLength = (min: number, message?: string): FormRule => (v) => (isEmpty(v) || String(v).length >= min ? undefined : message ?? `至少 ${min} 个字符`);
export const phone = pattern(/^[\d-]{7,20}$/, '手机号格式不正确');
export const email = pattern(/^\S+@\S+\.\S+$/, '邮箱格式不正确');

/** 按字段规则集校验，返回 { 字段: 错误文案 }，空对象表示全部通过。 */
export function validate(form: object, rules: Record<string, readonly FormRule[]>): Record<string, string> {
  const errors: Record<string, string> = {};
  const values = form as Record<string, unknown>;
  for (const key of Object.keys(rules)) {
    for (const rule of rules[key] ?? []) {
      const message = rule(values[key]);
      if (message) { errors[key] = message; break; }
    }
  }
  return errors;
}

/* ── 实体写保护守卫（D06 invariant 规则对象；validate 不抛，取 message 或 null）── */
const guardOf = <T>(rule: { validate(subject: T): { message: string } | null }) => (subject: T): string | null => rule.validate(subject)?.message ?? null;
const dupBy = <T extends { id: number }>(rows: readonly T[], field: keyof T, value: unknown, excludeId?: number): boolean => rows.some((r) => r[field] === value && r.id !== excludeId);

interface UsernameUniqueSubject { users: readonly UserRecord[]; username: string; excludeId?: number | undefined }
interface RoleCodeUniqueSubject { roles: readonly Role[]; code: string; excludeId?: number | undefined }
interface RoleInUseSubject { userRoles: readonly UserRole[]; roleId: number }
interface PostCodeUniqueSubject { posts: readonly Post[]; code: string; excludeId?: number | undefined }
interface DeptChildrenSubject { depts: readonly Dept[]; deptId: number }
interface DeptInUseSubject { users: readonly UserRecord[]; deptId: number }
interface DictTypeUniqueSubject { types: readonly DictType[]; type: string; excludeId?: number | undefined }
interface ConfigKeyUniqueSubject { configs: readonly Config[]; key: string; excludeId?: number | undefined }

const PASSWORD_LENGTH = invariant('PASSWORD_LENGTH', '密码长度必须在6到64位之间', (p: unknown) => { const n = String(p ?? '').length; return n >= 6 && n <= 64; });
const USER_STATUS = invariant('USER_STATUS', '用户状态只能为正常或停用', (s: unknown) => Number(s) === 0 || Number(s) === 1);
const USERNAME_UNIQUE = invariant('USERNAME_UNIQUE', '登录账号已存在', ({ users, username, excludeId }: UsernameUniqueSubject) => !dupBy(users, 'username', username, excludeId));
const BUILTIN_ADMIN_DISABLE = invariant('BUILTIN_ADMIN_DISABLE', '内置管理员不允许停用', (u: UserRecord | null | undefined) => !(u && u.id === 1));
const BUILTIN_ADMIN_REMOVE = invariant('BUILTIN_ADMIN_REMOVE', '内置管理员不允许删除', (u: UserRecord | null | undefined) => !(u && u.id === 1));
const ROLE_CODE_UNIQUE = invariant('ROLE_CODE_UNIQUE', '角色编码已存在', ({ roles, code, excludeId }: RoleCodeUniqueSubject) => !dupBy(roles, 'code', code, excludeId));
const BUILTIN_ROLE = invariant('BUILTIN_ROLE', '角色不存在、已删除或为内置角色', (r: Role | null | undefined) => !(r && r.builtin === 1));
const ROLE_IN_USE = invariant('ROLE_IN_USE', '角色已分配用户，不能删除', ({ userRoles, roleId }: RoleInUseSubject) => !userRoles.some((ur) => ur.roleId === roleId));
const POST_CODE_UNIQUE = invariant('POST_CODE_UNIQUE', '岗位编码已存在', ({ posts, code, excludeId }: PostCodeUniqueSubject) => !dupBy(posts, 'code', code, excludeId));
const DEPT_HAS_CHILDREN = invariant('DEPT_HAS_CHILDREN', '存在下级部门，不能删除', ({ depts, deptId }: DeptChildrenSubject) => !depts.some((d) => d.parentId === deptId));
const DEPT_IN_USE = invariant('DEPT_IN_USE', '部门已关联用户，不能删除', ({ users, deptId }: DeptInUseSubject) => !users.some((u) => u.deptId === deptId));
const DICT_TYPE_UNIQUE = invariant('DICT_TYPE_UNIQUE', '字典类型已存在', ({ types, type, excludeId }: DictTypeUniqueSubject) => !dupBy(types, 'type', type, excludeId));
const CONFIG_KEY_UNIQUE = invariant('CONFIG_KEY_UNIQUE', '参数键名已存在', ({ configs, key, excludeId }: ConfigKeyUniqueSubject) => !dupBy(configs, 'key', key, excludeId));

/** 密码长度 6–64。 */
export const guardPassword = guardOf(PASSWORD_LENGTH);
/** 用户状态只能 0/1。 */
export const guardUserStatus = guardOf(USER_STATUS);
/** 登录账号唯一（excludeId 编辑时排除自身）。 */
export const guardUsernameUnique = (users: readonly UserRecord[], username: string, excludeId?: number): string | null => USERNAME_UNIQUE.validate({ users, username, excludeId })?.message ?? null;
/** 内置管理员（id=1）不允许停用/删除。 */
export function guardBuiltinAdmin(user: UserRecord | null | undefined, action: string): string | null {
  const rule = action === 'disable' ? BUILTIN_ADMIN_DISABLE : action === 'remove' ? BUILTIN_ADMIN_REMOVE : null;
  return rule ? (rule.validate(user)?.message ?? null) : null;
}
/** 角色编码唯一。 */
export const guardRoleCodeUnique = (roles: readonly Role[], code: string, excludeId?: number): string | null => ROLE_CODE_UNIQUE.validate({ roles, code, excludeId })?.message ?? null;
/** 内置角色不可编辑/删除。 */
export const guardBuiltinRole = guardOf(BUILTIN_ROLE);
/** 角色已分配用户不能删除。 */
export const guardRoleInUse = (userRoles: readonly UserRole[], roleId: number): string | null => ROLE_IN_USE.validate({ userRoles, roleId })?.message ?? null;
/** 岗位编码唯一。 */
export const guardPostCodeUnique = (posts: readonly Post[], code: string, excludeId?: number): string | null => POST_CODE_UNIQUE.validate({ posts, code, excludeId })?.message ?? null;
/** 部门存在下级不能删除。 */
export const guardDeptHasChildren = (depts: readonly Dept[], deptId: number): string | null => DEPT_HAS_CHILDREN.validate({ depts, deptId })?.message ?? null;
/** 部门已关联用户不能删除。 */
export const guardDeptInUse = (users: readonly UserRecord[], deptId: number): string | null => DEPT_IN_USE.validate({ users, deptId })?.message ?? null;
/** 字典类型唯一。 */
export const guardDictTypeUnique = (types: readonly DictType[], type: string, excludeId?: number): string | null => DICT_TYPE_UNIQUE.validate({ types, type, excludeId })?.message ?? null;
/** 参数键名唯一。 */
export const guardConfigKeyUnique = (configs: readonly Config[], key: string, excludeId?: number): string | null => CONFIG_KEY_UNIQUE.validate({ configs, key, excludeId })?.message ?? null;
