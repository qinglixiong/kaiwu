/**
 * 管理后台演示 · 核心逻辑（零依赖、可测）。
 * 消费骨架：权限判定走 D09 内核（模型即配置、策略即数据）；
 *          口令策略/角色口径对齐 F04 冻结契约。
 * 这是「示例应用」，消费骨架层但不被骨架层表当作业务层。
 */
import { createHash, randomBytes } from 'node:crypto';
import { createPolicySet, createEnforcer, MODEL_RBAC } from '../../skeleton/D_domain/D09_policy/src/index.mjs';

/** 角色 → 权限点（演示数据；admin 用内核通配 '*'） */
export const ROLE_PERMISSIONS = Object.freeze({
  admin: Object.freeze(['*']),
  manager: Object.freeze(['menu:dashboard', 'user:read', 'user:write', 'role:read', 'report:read']),
  viewer: Object.freeze(['menu:dashboard', 'user:read', 'report:read']),
});

/** 菜单/按钮树：每项带所需权限点（前端按 can 渲染） */
export const NAV_ITEMS = Object.freeze([
  { id: 'dashboard', label: '工作台', perm: 'menu:dashboard', children: [] },
  { id: 'users', label: '用户管理', perm: 'user:read', children: [
    { id: 'user:create', label: '新建用户', perm: 'user:write' },
    { id: 'user:edit', label: '编辑用户', perm: 'user:write' },
  ] },
  { id: 'roles', label: '角色管理', perm: 'role:read', children: [] },
  { id: 'reports', label: '报表中心', perm: 'report:read', children: [] },
  { id: 'settings', label: '系统设置', perm: 'system:write', children: [] },
]);

const RES = '__app__';

/** 口令哈希（演示用 sha256+salt；生产走 F04 的 PBKDF2 适配器） */
function hashPassword(password, salt = randomBytes(8).toString('hex')) {
  return `${salt}:${createHash('sha256').update(`${salt}:${password}`).digest('hex')}`;
}
function verifyPassword(password, stored) {
  const [salt, digest] = String(stored).split(':');
  if (!salt || !digest) return false;
  return createHash('sha256').update(`${salt}:${password}`).digest('hex') === digest;
}

/**
 * 创建应用状态。返回纯对象，方法均为同步内存操作。
 */
export function createAppState() {
  const users = new Map();
  const sessions = new Map();
  let seq = 0;

  // 权限内核：D09 —— 把角色权限表翻译成策略行
  const ps = createPolicySet();
  for (const [role, perms] of Object.entries(ROLE_PERMISSIONS)) {
    for (const perm of perms) ps.addPolicy(role, RES, perm);
  }
  const enforcer = createEnforcer('rbac', ps);

  function seed() {
    const admin = addUser({ username: 'admin', password: 'admin123', role: 'admin', displayName: '管理员' });
    addUser({ username: 'manager', password: 'manager123', role: 'manager', displayName: '王经理' });
    addUser({ username: 'viewer', password: 'viewer123', role: 'viewer', displayName: '访客' });
    return admin;
  }

  function addUser({ username, password, role, displayName }) {
    const u = String(username ?? '').trim().toLowerCase();
    if (!u) throw new Error('用户名不能为空');
    if (users.has(u)) throw new Error('用户已存在');
    if (!ROLE_PERMISSIONS[role]) throw new Error('角色非法');
    const rec = { id: `u${++seq}`, username: u, displayName: displayName || u, role, passwordHash: hashPassword(password) };
    users.set(u, rec);
    return publicUser(rec);
  }

  function publicUser(u) {
    return { id: u.id, username: u.username, displayName: u.displayName, role: u.role };
  }

  function login(username, password) {
    const u = users.get(String(username ?? '').trim().toLowerCase());
    if (!u || !verifyPassword(password, u.passwordHash)) return null;
    const token = randomBytes(24).toString('hex');
    sessions.set(token, { userId: u.id, username: u.username });
    return { token, user: publicUser(u) };
  }

  function logout(token) {
    return sessions.delete(token);
  }

  function currentUser(token) {
    const s = sessions.get(token);
    if (!s) return null;
    for (const u of users.values()) if (u.id === s.userId) return publicUser(u);
    return null;
  }

  function can(user, perm) {
    if (!user || typeof perm !== 'string' || !perm) return false;
    return enforcer.enforce(user.role, RES, perm);
  }

  function visibleNav(user) {
    const prune = (items) => items
      .filter((it) => can(user, it.perm))
      .map((it) => ({ ...it, children: prune(it.children || []) }));
    return prune(NAV_ITEMS);
  }

  function permissionsOf(user) {
    return user ? enforcer.permissionsOf(user.role, RES) : [];
  }

  function setUserRole(username, role) {
    const u = users.get(String(username ?? '').trim().toLowerCase());
    if (!u) throw new Error('用户不存在');
    if (!ROLE_PERMISSIONS[role]) throw new Error('角色非法');
    u.role = role;
    return publicUser(u);
  }

  function listUsers() {
    return [...users.values()].map(publicUser);
  }

  function removeUser(username) {
    const u = String(username ?? '').trim().toLowerCase();
    if (u === 'admin') throw new Error('不可删除内置管理员');
    return users.delete(u);
  }

  const state = {
    seed, addUser, login, logout, currentUser, can, visibleNav, permissionsOf,
    setUserRole, listUsers, removeUser,
    roles: () => Object.keys(ROLE_PERMISSIONS),
  };
  state.seed();
  return state;
}
