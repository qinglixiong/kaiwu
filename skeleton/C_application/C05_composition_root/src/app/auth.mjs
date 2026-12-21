// C05 应用宿主 · 全局身份与会话（一份账号，跨项目单点登录；权限判定用 D09 策略内核）
// 账号、角色、审计存 <dataDir>/auth/*.json（不进 Git）；会话在内存，重启需重新登录。
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { createJsonFileStore } from '#e04';
import { createPolicySet, createEnforcer } from '#d09';

export const SESSION_COOKIE = 'kaiwu_sid';
const SESSION_TTL_MS = 7 * 24 * 3600 * 1000;

export function parseCookies(header = '') {
  const out = {};
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k) { try { out[k] = decodeURIComponent(v); } catch { out[k] = v; } }
  }
  return out;
}

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(String(password), salt, 32).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password, stored) {
  const parts = String(stored ?? '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const actual = scryptSync(String(password), parts[1], 32);
  const expected = Buffer.from(parts[2], 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

const DEFAULT_ROLES = [
  { id: 'admin', name: '管理员', description: '全部项目的全部权限（通配 *:*）', permissions: ['*:*'], builtin: true },
  { id: 'editor', name: '编辑', description: '可读写业务分区、只读查看管理分区', permissions: ['business:view', 'business:write', 'manage:view'], builtin: true },
  { id: 'viewer', name: '访客', description: '全部项目只读', permissions: ['business:view', 'manage:view', 'catalog:view', 'orders:view'], builtin: true },
];

export function createAuth({ dataDir }) {
  const store = createJsonFileStore({
    dir: `${dataDir}/auth`,
    seed: {
      roles: DEFAULT_ROLES,
      users: [
        {
          id: 'u-admin',
          username: 'admin',
          name: '管理员',
          role: 'admin',
          active: true,
          passwordHash: hashPassword('admin123'),
        },
      ],
    },
  });

  const sessions = new Map();
  let enforcer = null;
  let enforcerStamp = '';

  function rebuildEnforcer() {
    const roles = store.list('roles');
    const stamp = JSON.stringify(roles.map((r) => [r.id, r.permissions]));
    if (enforcer && stamp === enforcerStamp) return enforcer;
    const policy = createPolicySet({ domain: false });
    for (const role of roles) {
      for (const perm of role.permissions ?? []) {
        const [obj, act] = String(perm).split(':');
        if (obj && act) policy.addPolicy(role.id, obj, act);
      }
    }
    enforcer = createEnforcer('rbac', policy);
    enforcerStamp = stamp;
    return enforcer;
  }

  function audit(entry) {
    try {
      store.save('audit', {
        id: '',
        at: new Date().toISOString(),
        actor: entry.actor ?? 'system',
        action: entry.action ?? 'unknown',
        detail: entry.detail ?? '',
        ip: entry.ip ?? '',
      });
    } catch {
      /* 审计失败不打断业务 */
    }
  }

  function login(username, password, ip = '') {
    const user = store.list('users').find((u) => u.username === String(username ?? '').trim());
    if (!user || user.active === false || !verifyPassword(password, user.passwordHash)) {
      audit({ actor: String(username ?? ''), action: 'auth.login.failed', detail: `登录失败：${username}`, ip });
      return null;
    }
    const token = randomBytes(24).toString('hex');
    const session = {
      token,
      userId: user.id,
      csrf: randomBytes(16).toString('hex'),
      createdAt: Date.now(),
      expiresAt: Date.now() + SESSION_TTL_MS,
    };
    sessions.set(token, session);
    audit({ actor: user.username, action: 'auth.login', detail: '登录成功', ip });
    return session;
  }

  function resolve(token) {
    if (!token) return null;
    const session = sessions.get(token);
    if (!session) return null;
    if (session.expiresAt < Date.now()) {
      sessions.delete(token);
      return null;
    }
    const user = store.get('users', session.userId);
    if (!user || user.active === false) return null;
    const role = store.list('roles').find((r) => r.id === user.role) ?? { id: user.role, name: user.role, permissions: [] };
    return {
      token,
      csrf: session.csrf,
      user: publicUser(user),
      role: publicRole(role),
    };
  }

  function logout(token, actor = '') {
    if (!token) return;
    sessions.delete(token);
    if (actor) audit({ actor, action: 'auth.logout', detail: '退出登录' });
  }

  function can(session, section, act) {
    if (!session) return false;
    const enf = rebuildEnforcer();
    if (!enf) return false;
    return enf.enforce(session.user.role, section, act);
  }

  function publicUser(u) {
    return { id: u.id, username: u.username, name: u.name ?? u.username, role: u.role, active: u.active !== false };
  }
  function publicRole(r) {
    return { id: r.id, name: r.name ?? r.id, description: r.description ?? '', permissions: [...(r.permissions ?? [])], builtin: Boolean(r.builtin) };
  }

  function listUsers() {
    return store.list('users').map(publicUser);
  }
  function createUser({ username, name, role, password }) {
    const uname = String(username ?? '').trim();
    if (!/^[a-zA-Z0-9_.-]{2,32}$/.test(uname)) throw new Error('用户名需为 2-32 位字母/数字/下划线/点/连字符');
    if (store.list('users').some((u) => u.username === uname)) throw new Error(`用户名已存在：${uname}`);
    if (String(password ?? '').length < 6) throw new Error('密码至少 6 位');
    const validRole = store.get('roles', role);
    if (!validRole) throw new Error(`角色不存在：${role}`);
    return publicUser(store.save('users', { id: '', username: uname, name: name || uname, role, active: true, passwordHash: hashPassword(password) }));
  }
  function setUserRole(userId, role) {
    const user = store.get('users', userId);
    if (!user) throw new Error('账号不存在');
    if (!store.get('roles', role)) throw new Error('角色不存在');
    if (user.username === 'admin') throw new Error('内置 admin 账号角色不可更改');
    return publicUser(store.save('users', { ...user, role }));
  }
  function toggleUser(userId) {
    const user = store.get('users', userId);
    if (!user) throw new Error('账号不存在');
    if (user.username === 'admin') throw new Error('内置 admin 账号不可停用');
    return publicUser(store.save('users', { ...user, active: !(user.active !== false) }));
  }
  function changeOwnPassword(session, current, next) {
    const user = store.get('users', session.user.id);
    if (!user) throw new Error('账号不存在');
    if (!verifyPassword(current, user.passwordHash)) throw new Error('当前密码不正确');
    if (String(next ?? '').length < 6) throw new Error('新密码至少 6 位');
    store.save('users', { ...user, passwordHash: hashPassword(next) });
    return true;
  }
  function resetOtherPassword(actorSession, userId, next) {
    if (!can(actorSession, 'manage', 'write')) throw new Error('无权操作');
    const user = store.get('users', userId);
    if (!user) throw new Error('账号不存在');
    if (user.username === 'admin' && actorSession.user.username !== 'admin') throw new Error('内置 admin 密码只能本人修改');
    if (String(next ?? '').length < 6) throw new Error('新密码至少 6 位');
    store.save('users', { ...user, passwordHash: hashPassword(next) });
    return true;
  }

  function listRoles() {
    return store.list('roles').map(publicRole);
  }
  function saveRole({ id, name, description, permissions }) {
    const rid = String(id ?? '').trim();
    if (!/^[a-z][a-z0-9_-]{1,24}$/.test(rid)) throw new Error('角色 ID 需为小写字母开头的 2-25 位字母/数字/下划线/连字符');
    const perms = String(permissions ?? '').split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
    for (const p of perms) {
      if (!/^(\*|[a-z][a-z0-9_-]*):(\*|[a-z][a-z0-9_-]*)$/.test(p)) throw new Error(`权限项格式应为 资源:动作（如 business:write 或 *:*）：${p}`);
    }
    return publicRole(store.save('roles', { id: rid, name: name || rid, description: description || '', permissions: perms, builtin: false }));
  }
  function deleteRole(roleId) {
    const role = store.get('roles', roleId);
    if (!role) throw new Error('角色不存在');
    if (role.builtin) throw new Error('内置角色不可删除');
    if (store.list('users').some((u) => u.role === roleId)) throw new Error('仍有账号使用该角色，不能删除');
    store.remove('roles', roleId);
    return true;
  }

  function listAudit(limit = 200) {
    return store.list('audit').slice(-limit).reverse();
  }

  return {
    store,
    login, resolve, logout, can, audit,
    listUsers, createUser, setUserRole, toggleUser, changeOwnPassword, resetOtherPassword,
    listRoles, saveRole, deleteRole, listAudit,
    publicRole,
    getRole: (id) => { const r = store.get('roles', id); return r ? publicRole(r) : null; },
    findUserByUsername: (name) => { const u = store.list('users').find((x) => x.username === name); return u ? publicUser(u) : null; },
  };
}