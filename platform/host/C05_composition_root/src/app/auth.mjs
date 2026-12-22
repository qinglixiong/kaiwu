// C05 应用宿主 · 全局身份与会话（一份账号，跨项目单点登录；权限判定用 D09 策略内核）
// 账号、角色、审计存 <dataDir>/auth/*.json（不进 Git）；会话在内存，重启需重新登录。
// 安全默认：首次启动不存在默认弱口令——未显式提供初始口令时生成随机口令并只在首次启动输出；
// 首次登录须改密由 mustChangePassword 标记并在宿主侧强制；同账号+IP 15 分钟内失败 5 次锁 15 分钟（D08 auth 契约）。
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { createJsonFileStore } from '#e04';
import { createPolicySet, createEnforcer } from '#d09';
import { validationError, notFoundError, forbiddenError } from './action-errors.mjs';

export const SESSION_COOKIE = 'kaiwu_sid';
export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_LOCK_MS = 15 * 60 * 1000;
const SESSION_TTL_MS = 7 * 24 * 3600 * 1000;
const MIN_PASSWORD_LENGTH = 6;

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

/** 生成随机初始管理员口令（12 位 URL 安全字符，非弱口令）。 */
export function generateInitialPassword() {
  return randomBytes(9).toString('base64url');
}

const DEFAULT_ROLES = [
  { id: 'admin', name: '管理员', description: '全部项目的全部权限（通配 *:*）', permissions: ['*:*'], builtin: true },
  { id: 'editor', name: '编辑', description: '可读写业务分区、只读查看管理分区', permissions: ['business:view', 'business:write', 'manage:view'], builtin: true },
  { id: 'viewer', name: '访客', description: '全部项目只读', permissions: ['business:view', 'manage:view', 'catalog:view', 'orders:view'], builtin: true },
];

/**
 * @param {{ dataDir: string, initialPassword?: string, mustChangeOnInit?: boolean, now?: () => number }} opts
 */
export function createAuth({ dataDir, initialPassword, mustChangeOnInit, now } = {}) {
  if (typeof dataDir !== 'string' || !dataDir) throw new Error('createAuth 需要 dataDir');
  const clock = typeof now === 'function' ? now : () => Date.now();
  const firstRun = !fs.existsSync(path.join(dataDir, 'auth', 'users.json'));
  const explicitInitial = typeof initialPassword === 'string' && initialPassword.length >= MIN_PASSWORD_LENGTH;
  const bootstrapPassword = explicitInitial ? initialPassword : generateInitialPassword();
  const requireChangeOnInit = firstRun && !explicitInitial ? true : Boolean(mustChangeOnInit);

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
          passwordHash: hashPassword(bootstrapPassword),
          mustChangePassword: requireChangeOnInit,
        },
      ],
    },
  });

  const sessions = new Map();
  /** 登录失败记录：key=`用户名|IP` → { count, windowStart, lockedUntil } */
  const loginFailures = new Map();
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
        at: new Date(clock()).toISOString(),
        actor: entry.actor ?? 'system',
        role: entry.role ?? '',
        project: entry.project ?? '',
        action: entry.action ?? 'unknown',
        detail: entry.detail ?? '',
        result: entry.result ?? 'ok',
        code: entry.code ?? '',
        target: entry.target ?? '',
        ip: entry.ip ?? '',
        requestId: entry.requestId ?? '',
      });
    } catch {
      /* 审计失败不打断业务（调用方/宿主负责可观测） */
    }
  }

  const failKey = (username, ip) => `${String(username ?? '').trim().toLowerCase()}|${String(ip ?? '')}`;

  function activeFailure(username, ip) {
    const key = failKey(username, ip);
    const rec = loginFailures.get(key);
    if (!rec) return null;
    const t = clock();
    if (rec.windowStart && t - rec.windowStart > LOGIN_WINDOW_MS) {
      loginFailures.delete(key);
      return null;
    }
    return { key, ...rec };
  }

  /** 当前是否因连续失败被锁定（供宿主给出明确提示）。 */
  function isLocked(username, ip = '') {
    const rec = activeFailure(username, ip);
    return Boolean(rec && rec.lockedUntil && rec.lockedUntil > clock());
  }

  function noteLoginFailure(username, ip, requestId = '') {
    const key = failKey(username, ip);
    const t = clock();
    const rec = activeFailure(username, ip) ?? { count: 0, windowStart: t, lockedUntil: 0 };
    const next = { ...rec, count: rec.count + 1 };
    loginFailures.set(key, next);
    audit({ actor: String(username ?? ''), action: 'auth.login.failed', detail: `登录失败：${username}`, ip, requestId, result: 'fail', code: 'UNAUTHORIZED' });
    if (next.count >= LOGIN_MAX_FAILURES) {
      next.lockedUntil = t + LOGIN_LOCK_MS;
      loginFailures.set(key, next);
      audit({ actor: String(username ?? ''), action: 'auth.login.locked', detail: `连续失败 ${next.count} 次，锁定 15 分钟`, ip, requestId, result: 'denied', code: 'UNAUTHORIZED' });
    }
  }

  function login(username, password, ip = '', meta = {}) {
    const requestId = meta.requestId ?? '';
    const uname = String(username ?? '').trim();
    if (isLocked(uname, ip)) {
      audit({ actor: uname, action: 'auth.login.locked', detail: `账号已锁定，拒绝登录：${uname}`, ip, requestId, result: 'denied', code: 'UNAUTHORIZED' });
      return null;
    }
    const user = store.list('users').find((u) => u.username === uname);
    if (!user || user.active === false || !verifyPassword(password, user.passwordHash)) {
      noteLoginFailure(uname, ip, requestId);
      return null;
    }
    loginFailures.delete(failKey(uname, ip));
    const token = randomBytes(24).toString('hex');
    const session = {
      token,
      userId: user.id,
      csrf: randomBytes(16).toString('hex'),
      createdAt: clock(),
      expiresAt: clock() + SESSION_TTL_MS,
    };
    sessions.set(token, session);
    audit({ actor: user.username, role: user.role, action: 'auth.login', detail: user.mustChangePassword ? '登录成功（须先修改初始密码）' : '登录成功', ip, requestId, result: 'ok' });
    return session;
  }

  function resolve(token) {
    if (!token) return null;
    const session = sessions.get(token);
    if (!session) return null;
    if (session.expiresAt < clock()) {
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

  function logout(token, actor = '', meta = {}) {
    if (!token) return;
    sessions.delete(token);
    if (actor) audit({ actor, role: meta.role ?? '', action: 'auth.logout', detail: '退出登录', ip: meta.ip ?? '', requestId: meta.requestId ?? '' });
  }

  function can(session, section, act) {
    if (!session) return false;
    const enf = rebuildEnforcer();
    if (!enf) return false;
    return enf.enforce(session.user.role, section, act);
  }

  function publicUser(u) {
    return {
      id: u.id,
      username: u.username,
      name: u.name ?? u.username,
      role: u.role,
      active: u.active !== false,
      mustChangePassword: Boolean(u.mustChangePassword),
    };
  }
  function publicRole(r) {
    return { id: r.id, name: r.name ?? r.id, description: r.description ?? '', permissions: [...(r.permissions ?? [])], builtin: Boolean(r.builtin) };
  }

  function listUsers() {
    return store.list('users').map(publicUser);
  }
  function createUser({ username, name, role, password, mustChangePassword = false }) {
    const uname = String(username ?? '').trim();
    if (!/^[a-zA-Z0-9_.-]{2,32}$/.test(uname)) throw validationError('用户名需为 2-32 位字母/数字/下划线/点/连字符');
    if (store.list('users').some((u) => u.username === uname)) throw validationError(`用户名已存在：${uname}`);
    if (String(password ?? '').length < MIN_PASSWORD_LENGTH) throw validationError('密码至少 6 位');
    const validRole = store.get('roles', role);
    if (!validRole) throw validationError(`角色不存在：${role}`);
    return publicUser(store.save('users', { id: '', username: uname, name: name || uname, role, active: true, passwordHash: hashPassword(password), mustChangePassword: Boolean(mustChangePassword) }));
  }
  function setUserRole(userId, role) {
    const user = store.get('users', userId);
    if (!user) throw notFoundError('账号不存在');
    if (!store.get('roles', role)) throw notFoundError('角色不存在');
    if (user.username === 'admin') throw validationError('内置 admin 账号角色不可更改');
    return publicUser(store.save('users', { ...user, role }));
  }
  function toggleUser(userId) {
    const user = store.get('users', userId);
    if (!user) throw notFoundError('账号不存在');
    if (user.username === 'admin') throw validationError('内置 admin 账号不可停用');
    return publicUser(store.save('users', { ...user, active: !(user.active !== false) }));
  }
  function changeOwnPassword(session, current, next) {
    const user = store.get('users', session.user.id);
    if (!user) throw notFoundError('账号不存在');
    if (!verifyPassword(current, user.passwordHash)) throw validationError('当前密码不正确');
    if (String(next ?? '').length < MIN_PASSWORD_LENGTH) throw validationError('新密码至少 6 位');
    if (String(next) === String(current)) throw validationError('新密码不能与当前密码相同');
    store.save('users', { ...user, passwordHash: hashPassword(next), mustChangePassword: false });
    return true;
  }
  function resetOtherPassword(actorSession, userId, next) {
    if (!can(actorSession, 'manage', 'write')) throw forbiddenError('无权操作');
    const user = store.get('users', userId);
    if (!user) throw notFoundError('账号不存在');
    if (user.username === 'admin' && actorSession.user.username !== 'admin') throw validationError('内置 admin 密码只能本人修改');
    if (String(next ?? '').length < MIN_PASSWORD_LENGTH) throw validationError('新密码至少 6 位');
    store.save('users', { ...user, passwordHash: hashPassword(next), mustChangePassword: true });
    return true;
  }

  function listRoles() {
    return store.list('roles').map(publicRole);
  }
  function saveRole({ id, name, description, permissions }) {
    const rid = String(id ?? '').trim();
    if (!/^[a-z][a-z0-9_-]{1,24}$/.test(rid)) throw validationError('角色 ID 需为小写字母开头的 2-25 位字母/数字/下划线/连字符');
    const perms = String(permissions ?? '').split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
    for (const p of perms) {
      if (!/^(\*|[a-z][a-z0-9_-]*):(\*|[a-z][a-z0-9_-]*)$/.test(p)) throw validationError(`权限项格式应为 资源:动作（如 business:write 或 *:*）：${p}`);
    }
    return publicRole(store.save('roles', { id: rid, name: name || rid, description: description || '', permissions: perms, builtin: false }));
  }
  function deleteRole(roleId) {
    const role = store.get('roles', roleId);
    if (!role) throw notFoundError('角色不存在');
    if (role.builtin) throw validationError('内置角色不可删除');
    if (store.list('users').some((u) => u.role === roleId)) throw validationError('仍有账号使用该角色，不能删除');
    store.remove('roles', roleId);
    return true;
  }

  function listAudit(limit = 200) {
    return store.list('audit').slice(-limit).reverse();
  }

  return {
    store,
    login, resolve, logout, can, audit, isLocked,
    listUsers, createUser, setUserRole, toggleUser, changeOwnPassword, resetOtherPassword,
    listRoles, saveRole, deleteRole, listAudit,
    publicRole,
    getRole: (id) => { const r = store.get('roles', id); return r ? publicRole(r) : null; },
    findUserByUsername: (name) => { const u = store.list('users').find((x) => x.username === name); return u ? publicUser(u) : null; },
    /** 仅首次启动且未显式提供初始口令时存在；供启动器一次性输出，不落盘明文。 */
    initialAdminPassword: firstRun && !explicitInitial ? bootstrapPassword : null,
  };
}
