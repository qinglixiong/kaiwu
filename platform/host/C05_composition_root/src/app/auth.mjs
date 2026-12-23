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
function rebuildEnforcerImpl(__ctx) {
  const { store } = __ctx;

    const roles = store.list('roles');
    const stamp = JSON.stringify(roles.map((r) => [r.id, r.permissions]));
    if (__ctx.enforcer && stamp === __ctx.enforcerStamp) return __ctx.enforcer;
    const policy = createPolicySet({ domain: false });
    for (const role of roles) {
      for (const perm of role.permissions ?? []) {
        const [obj, act] = String(perm).split(':');
        if (obj && act) policy.addPolicy(role.id, obj, act);
      }
    }
    __ctx.enforcer = createEnforcer('rbac', policy);
    __ctx.enforcerStamp = stamp;
    return __ctx.enforcer;

}

function auditImpl(__ctx, entry) {
  const { clock, store, audit } = __ctx;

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

function activeFailureImpl(__ctx, username, ip) {
  const { clock, loginFailures, failKey } = __ctx;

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

function isLockedImpl(__ctx, username, ip = '') {
  const { clock, activeFailure } = __ctx;

    const rec = activeFailure(username, ip);
    return Boolean(rec && rec.lockedUntil && rec.lockedUntil > clock());

}

function noteLoginFailureImpl(__ctx, username, ip, requestId = '') {
  const { clock, loginFailures, failKey, audit, activeFailure, login } = __ctx;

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

function loginImpl(__ctx, username, password, ip = '', meta = {}) {
  const { clock, store, sessions, loginFailures, failKey, audit, isLocked, noteLoginFailure, login } = __ctx;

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

function resolveImpl(__ctx, token) {
  const { clock, store, sessions, publicUser, publicRole } = __ctx;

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

function logoutImpl(__ctx, token, actor = '', meta = {}) {
  const { sessions, audit, logout } = __ctx;

    if (!token) return;
    sessions.delete(token);
    if (actor) audit({ actor, role: meta.role ?? '', action: 'auth.logout', detail: '退出登录', ip: meta.ip ?? '', requestId: meta.requestId ?? '' });

}

function canImpl(__ctx, session, section, act) {
  const { rebuildEnforcer } = __ctx;

    if (!session) return false;
    const enf = rebuildEnforcer();
    if (!enf) return false;
    return enf.enforce(session.user.role, section, act);

}

function publicUserImpl(__ctx, u) {

    return {
      id: u.id,
      username: u.username,
      name: u.name ?? u.username,
      role: u.role,
      active: u.active !== false,
      mustChangePassword: Boolean(u.mustChangePassword),
      // 账号级偏好（设置中心）：空值＝跟随项目；取值合法性由宿主 settings-center 按已登记外壳/主题清单校验
      preferences: { shell: u.preferences?.shell ?? null, theme: u.preferences?.theme ?? null },
    };

}

function publicRoleImpl(__ctx, r) {

    return { id: r.id, name: r.name ?? r.id, description: r.description ?? '', permissions: [...(r.permissions ?? [])], builtin: Boolean(r.builtin) };

}

function listUsersImpl(__ctx) {
  const { store, publicUser } = __ctx;

    return store.list('users').map(publicUser);

}

function createUserImpl(__ctx, { username, name, role, password, mustChangePassword = false }) {
  const { store, publicUser } = __ctx;

    const uname = String(username ?? '').trim();
    if (!/^[a-zA-Z0-9_.-]{2,32}$/.test(uname)) throw validationError('用户名需为 2-32 位字母/数字/下划线/点/连字符');
    if (store.list('users').some((u) => u.username === uname)) throw validationError(`用户名已存在：${uname}`);
    if (String(password ?? '').length < MIN_PASSWORD_LENGTH) throw validationError('密码至少 6 位');
    const validRole = store.get('roles', role);
    if (!validRole) throw validationError(`角色不存在：${role}`);
    return publicUser(store.save('users', { id: '', username: uname, name: name || uname, role, active: true, passwordHash: hashPassword(password), mustChangePassword: Boolean(mustChangePassword) }));

}

function setUserRoleImpl(__ctx, userId, role) {
  const { store, publicUser } = __ctx;

    const user = store.get('users', userId);
    if (!user) throw notFoundError('账号不存在');
    if (!store.get('roles', role)) throw notFoundError('角色不存在');
    if (user.username === 'admin') throw validationError('内置 admin 账号角色不可更改');
    return publicUser(store.save('users', { ...user, role }));

}

function toggleUserImpl(__ctx, userId) {
  const { store, publicUser } = __ctx;

    const user = store.get('users', userId);
    if (!user) throw notFoundError('账号不存在');
    if (user.username === 'admin') throw validationError('内置 admin 账号不可停用');
    return publicUser(store.save('users', { ...user, active: !(user.active !== false) }));

}

function changeOwnPasswordImpl(__ctx, session, current, next) {
  const { store } = __ctx;

    const user = store.get('users', session.user.id);
    if (!user) throw notFoundError('账号不存在');
    if (!verifyPassword(current, user.passwordHash)) throw validationError('当前密码不正确');
    if (String(next ?? '').length < MIN_PASSWORD_LENGTH) throw validationError('新密码至少 6 位');
    if (String(next) === String(current)) throw validationError('新密码不能与当前密码相同');
    store.save('users', { ...user, passwordHash: hashPassword(next), mustChangePassword: false });
    return true;

}

function resetOtherPasswordImpl(__ctx, actorSession, userId, next) {
  const { store, can } = __ctx;

    if (!can(actorSession, 'manage', 'write')) throw forbiddenError('无权操作');
    const user = store.get('users', userId);
    if (!user) throw notFoundError('账号不存在');
    if (user.username === 'admin' && actorSession.user.username !== 'admin') throw validationError('内置 admin 密码只能本人修改');
    if (String(next ?? '').length < MIN_PASSWORD_LENGTH) throw validationError('新密码至少 6 位');
    store.save('users', { ...user, passwordHash: hashPassword(next), mustChangePassword: true });
    return true;

}

/** 修改本人显示名称（设置中心 · 个人中心）：只改 name，不禁用/不越权改角色。 */
function updateOwnProfileImpl(__ctx, session, patch = {}) {
  const { store, publicUser } = __ctx;
  const user = store.get('users', session.user.id);
  if (!user) throw notFoundError('账号不存在');
  const name = String(patch?.name ?? '').trim();
  if (!name) throw validationError('显示名称不能为空');
  if (name.length > 32) throw validationError('显示名称最多 32 个字符');
  return publicUser(store.save('users', { ...user, name }));
}

/** 保存本人账号偏好（设置中心）：仅覆盖 shell / theme 两键，空值归一为 null（跟随项目）。 */
function setOwnPreferencesImpl(__ctx, session, patch = {}) {
  const { store, publicUser } = __ctx;
  const user = store.get('users', session.user.id);
  if (!user) throw notFoundError('账号不存在');
  const clean = {
    shell: typeof patch.shell === 'string' && patch.shell ? patch.shell : null,
    theme: typeof patch.theme === 'string' && patch.theme ? patch.theme : null,
  };
  return publicUser(store.save('users', { ...user, preferences: clean })).preferences;
}

function listRolesImpl(__ctx) {
  const { store, publicRole } = __ctx;

    return store.list('roles').map(publicRole);

}

function saveRoleImpl(__ctx, { id, name, description, permissions }) {
  const { store, publicRole } = __ctx;

    const rid = String(id ?? '').trim();
    if (!/^[a-z][a-z0-9_-]{1,24}$/.test(rid)) throw validationError('角色 ID 需为小写字母开头的 2-25 位字母/数字/下划线/连字符');
    const perms = String(permissions ?? '').split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
    for (const p of perms) {
      if (!/^(\*|[a-z][a-z0-9_-]*):(\*|[a-z][a-z0-9_-]*)$/.test(p)) throw validationError(`权限项格式应为 资源:动作（如 business:write 或 *:*）：${p}`);
    }
    return publicRole(store.save('roles', { id: rid, name: name || rid, description: description || '', permissions: perms, builtin: false }));

}

function deleteRoleImpl(__ctx, roleId) {
  const { store } = __ctx;

    const role = store.get('roles', roleId);
    if (!role) throw notFoundError('角色不存在');
    if (role.builtin) throw validationError('内置角色不可删除');
    if (store.list('users').some((u) => u.role === roleId)) throw validationError('仍有账号使用该角色，不能删除');
    store.remove('roles', roleId);
    return true;

}

function listAuditImpl(__ctx, limit = 200) {
  const { store, audit } = __ctx;

    return store.list('audit').slice(-limit).reverse();

}

/** 组装 createAuth 对外暴露的会话/账号 API（纯装配，行为与原内联返回一致）。 */
function createAuthApi(deps) {
  const {
    store, login, resolve, logout, can, audit, isLocked,
    listUsers, createUser, setUserRole, toggleUser, changeOwnPassword, resetOtherPassword, updateOwnProfile, setOwnPreferences,
    listRoles, saveRole, deleteRole, listAudit, publicRole, publicUser,
    firstRun, explicitInitial, bootstrapPassword,
  } = deps;
  return {
    store,
    login, resolve, logout, can, audit, isLocked,
    listUsers, createUser, setUserRole, toggleUser, changeOwnPassword, resetOtherPassword, updateOwnProfile, setOwnPreferences,
    listRoles, saveRole, deleteRole, listAudit,
    publicRole,
    getRole: (id) => { const r = store.get('roles', id); return r ? publicRole(r) : null; },
    findUserByUsername: (name) => { const u = store.list('users').find((x) => x.username === name); return u ? publicUser(u) : null; },
    /** 仅首次启动且未显式提供初始口令时存在；供启动器一次性输出，不落盘明文。 */
    initialAdminPassword: firstRun && !explicitInitial ? bootstrapPassword : null,
  };
}

export function createAuth({ dataDir, initialPassword, mustChangeOnInit, now } = {}) {
  const __ctx = {};
  Object.defineProperties(__ctx, { 'dataDir': { get: () => dataDir, enumerable: true }, 'initialPassword': { get: () => initialPassword, enumerable: true }, 'mustChangeOnInit': { get: () => mustChangeOnInit, enumerable: true }, 'now': { get: () => now, enumerable: true }, 'clock': { get: () => clock, enumerable: true }, 'firstRun': { get: () => firstRun, enumerable: true }, 'explicitInitial': { get: () => explicitInitial, enumerable: true }, 'bootstrapPassword': { get: () => bootstrapPassword, enumerable: true }, 'requireChangeOnInit': { get: () => requireChangeOnInit, enumerable: true }, 'store': { get: () => store, enumerable: true }, 'sessions': { get: () => sessions, enumerable: true }, 'loginFailures': { get: () => loginFailures, enumerable: true }, 'enforcer': { get: () => enforcer, set: (v) => { enforcer = v; }, enumerable: true }, 'enforcerStamp': { get: () => enforcerStamp, set: (v) => { enforcerStamp = v; }, enumerable: true }, 'failKey': { get: () => failKey, enumerable: true }, 'rebuildEnforcer': { get: () => rebuildEnforcer, enumerable: true }, 'audit': { get: () => audit, enumerable: true }, 'activeFailure': { get: () => activeFailure, enumerable: true }, 'isLocked': { get: () => isLocked, enumerable: true }, 'noteLoginFailure': { get: () => noteLoginFailure, enumerable: true }, 'login': { get: () => login, enumerable: true }, 'resolve': { get: () => resolve, enumerable: true }, 'logout': { get: () => logout, enumerable: true }, 'can': { get: () => can, enumerable: true }, 'publicUser': { get: () => publicUser, enumerable: true }, 'publicRole': { get: () => publicRole, enumerable: true }, 'listUsers': { get: () => listUsers, enumerable: true }, 'createUser': { get: () => createUser, enumerable: true }, 'setUserRole': { get: () => setUserRole, enumerable: true }, 'toggleUser': { get: () => toggleUser, enumerable: true }, 'changeOwnPassword': { get: () => changeOwnPassword, enumerable: true }, 'resetOtherPassword': { get: () => resetOtherPassword, enumerable: true }, 'updateOwnProfile': { get: () => updateOwnProfile, enumerable: true }, 'setOwnPreferences': { get: () => setOwnPreferences, enumerable: true }, 'listRoles': { get: () => listRoles, enumerable: true }, 'saveRole': { get: () => saveRole, enumerable: true }, 'deleteRole': { get: () => deleteRole, enumerable: true }, 'listAudit': { get: () => listAudit, enumerable: true } });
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

  function rebuildEnforcer(...args) { return rebuildEnforcerImpl(__ctx, ...args); }

  function audit(...args) { return auditImpl(__ctx, ...args); }

  const failKey = (username, ip) => `${String(username ?? '').trim().toLowerCase()}|${String(ip ?? '')}`;

  function activeFailure(...args) { return activeFailureImpl(__ctx, ...args); }

  /** 当前是否因连续失败被锁定（供宿主给出明确提示）。 */
  function isLocked(...args) { return isLockedImpl(__ctx, ...args); }

  function noteLoginFailure(...args) { return noteLoginFailureImpl(__ctx, ...args); }

  function login(...args) { return loginImpl(__ctx, ...args); }

  function resolve(...args) { return resolveImpl(__ctx, ...args); }

  function logout(...args) { return logoutImpl(__ctx, ...args); }

  function can(...args) { return canImpl(__ctx, ...args); }

  function publicUser(...args) { return publicUserImpl(__ctx, ...args); }
  function publicRole(...args) { return publicRoleImpl(__ctx, ...args); }

  function listUsers(...args) { return listUsersImpl(__ctx, ...args); }
  function createUser(...args) { return createUserImpl(__ctx, ...args); }
  function setUserRole(...args) { return setUserRoleImpl(__ctx, ...args); }
  function toggleUser(...args) { return toggleUserImpl(__ctx, ...args); }
  function changeOwnPassword(...args) { return changeOwnPasswordImpl(__ctx, ...args); }
  function resetOtherPassword(...args) { return resetOtherPasswordImpl(__ctx, ...args); }
  function updateOwnProfile(...args) { return updateOwnProfileImpl(__ctx, ...args); }
  function setOwnPreferences(...args) { return setOwnPreferencesImpl(__ctx, ...args); }

  function listRoles(...args) { return listRolesImpl(__ctx, ...args); }
  function saveRole(...args) { return saveRoleImpl(__ctx, ...args); }
  function deleteRole(...args) { return deleteRoleImpl(__ctx, ...args); }

  function listAudit(...args) { return listAuditImpl(__ctx, ...args); }

  return createAuthApi({
    store, login, resolve, logout, can, audit, isLocked,
    listUsers, createUser, setUserRole, toggleUser, changeOwnPassword, resetOtherPassword, updateOwnProfile, setOwnPreferences,
    listRoles, saveRole, deleteRole, listAudit, publicRole, publicUser,
    firstRun, explicitInitial, bootstrapPassword,
  });
}
