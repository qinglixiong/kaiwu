/**
 * scaffold-master 内化演示 · 核心逻辑（零依赖、可测）。
 * 消费骨架：权限判定与数据范围走 D09 内核 scaffold-master 套（纯函数）；
 *          本文件只做编排与端侧状态，不写业务规则（规则在 D09）。
 * 这是「示例应用」，消费骨架层但不被骨架层表当作业务层。
 */
import { createHash, randomBytes } from 'node:crypto';
import {
  hasPermission, collectPermissions, visibleMenus, buildMenuTree,
  resolveDataScope, filterByScope,
} from '../../skeleton/D_domain/D09_policy/src/index.mjs';
import {
  DEPTS, POSTS, ROLES, USERS, USER_ROLE, USER_POST, MENUS, ROLE_MENU, ROLE_DEPTS,
  DICT_TYPES, DICT_DATA, CONFIGS,
} from './seed.mjs';

/** 口令哈希（演示用 sha256+salt；生产走 F04 的 PBKDF2/bcrypt 适配器） */
function hashPassword(password, salt = randomBytes(8).toString('hex')) {
  return `${salt}:${createHash('sha256').update(`${salt}:${password}`).digest('hex')}`;
}
function verifyPassword(password, stored) {
  const [salt, digest] = String(stored).split(':');
  if (!salt || !digest) return false;
  return createHash('sha256').update(`${salt}:${password}`).digest('hex') === digest;
}

export function createAppState() {
  const users = USERS.map((u) => ({ ...u, passwordHash: hashPassword(u.password) }));
  const sessions = new Map(); // token -> userId

  const rolesOf = (userId) => {
    const ids = USER_ROLE.filter((ur) => ur.userId === userId).map((ur) => ur.roleId);
    return ROLES.filter((r) => ids.includes(r.id) && r.status === 1);
  };
  const roleCodesOf = (userId) => rolesOf(userId).map((r) => r.code);
  const roleIdsOf = (userId) => rolesOf(userId).map((r) => r.id);

  const permissionsOf = (user) => collectPermissions({
    roleIds: roleIdsOf(user.id), menus: MENUS, roleMenus: ROLE_MENU, roleCodes: roleCodesOf(user.id),
  });
  const can = (user, permission) => hasPermission({
    user, roleCodes: roleCodesOf(user.id), permissions: permissionsOf(user),
  }, permission);

  const scopeOf = (user) => resolveDataScope({
    user, roles: rolesOf(user.id), depts: DEPTS, roleDepts: ROLE_DEPTS,
  });

  const deptName = (id) => (DEPTS.find((d) => d.id === id) || {}).name || '';
  const postNames = (userId) => USER_POST.filter((up) => up.userId === userId)
    .map((up) => (POSTS.find((p) => p.id === up.postId) || {}).name).filter(Boolean).join(',');
  const roleNames = (userId) => rolesOf(userId).map((r) => r.name).join(',');

  /** 用户列表：先按数据范围过滤（内核），再投影展示字段 */
  const listUsers = (user) => {
    const scope = scopeOf(user);
    return filterByScope(users, scope).map((u) => ({
      id: u.id, username: u.username, nickname: u.nickname,
      deptName: deptName(u.deptId), postName: postNames(u.id), roleName: roleNames(u.id),
      status: u.status,
    }));
  };

  return {
    login(username, password) {
      const u = users.find((x) => x.username === username);
      if (!u || u.status !== 1 || !verifyPassword(password, u.passwordHash)) return null;
      const token = randomBytes(16).toString('hex');
      sessions.set(token, u.id);
      return { token, user: { id: u.id, username: u.username, nickname: u.nickname } };
    },
    currentUser(token) {
      const id = sessions.get(token);
      const u = users.find((x) => x.id === id);
      return u ? { id: u.id, username: u.username, nickname: u.nickname, status: u.status, deptId: u.deptId } : null;
    },
    logout(token) { sessions.delete(token); },
    can,
    permissionsOf,
    visibleNav(user) {
      const vis = visibleMenus({ roleIds: roleIdsOf(user.id), menus: MENUS, roleMenus: ROLE_MENU, roleCodes: roleCodesOf(user.id) });
      return buildMenuTree(vis);
    },
    listUsers,
    scopeOf,
    roles: () => ROLES.map((r) => ({ id: r.id, name: r.name, code: r.code, dataScope: r.dataScope, status: r.status, builtin: r.builtin })),
    depts: () => DEPTS.map((d) => ({ ...d, deptName: d.name })),
    posts: () => POSTS.map((p) => ({ ...p })),
    dictTypes: () => DICT_TYPES.map((d) => ({ ...d })),
    dictData: (type) => DICT_DATA.filter((d) => !type || d.type === type).map((d) => ({ ...d })),
    configs: () => CONFIGS.map((c) => ({ ...c })),
    dashboard(user) {
      const scope = scopeOf(user);
      return {
        nickname: user.nickname,
        roleName: roleNames(user.id),
        deptName: deptName(user.deptId),
        dataScope: scope.allScope ? 'ALL' : (scope.deptIds.length ? `部门[${scope.deptIds.join(',')}]＋本人` : '仅本人'),
        visibleUserCount: filterByScope(users, scope).length,
        totalUsers: users.length,
        menuCount: visibleMenus({ roleIds: roleIdsOf(user.id), menus: MENUS, roleMenus: ROLE_MENU, roleCodes: roleCodesOf(user.id) }).length,
      };
    },
  };
}