// C05 应用宿主 · 认证后端选择（按 shell.config.mjs 的 backends.auth 装配）
// 与 server-project-store.mjs 对称：只做选择与端口适配，不写业务规则。
// local  → 复用 C05 现有 createAuth（文件账号库，同步契约）。
// memory → 复用 F04 的口径件（AUTH_LIMITS / createLoginLockout / createRolePolicy）与 C05 的口令原语，
//          装配成同形状的内存假面；F04 门面本身是异步 API，无法直接落入 C05 同步宿主调用点。
// kv     → 同 memory 装配面，账号/角色/审计写-through 到注入 KV db；会话仍只在内存。
import { randomBytes } from 'node:crypto';
import { AUTH_LIMITS, createLoginLockout, createRolePolicy, createMapKvDb } from '#f04';
import { createAuth, hashPassword, verifyPassword, generateInitialPassword } from './auth.mjs';
import { validationError, notFoundError, forbiddenError } from './action-errors.mjs';

export const AUTH_BACKENDS = Object.freeze({ LOCAL: 'local', MEMORY: 'memory', KV: 'kv' });

// 角色表是装配数据（与 local 后端同一份），不是第二套权限引擎；权限判定仍走 F04 角色策略。
const DEFAULT_ROLES = [
  { id: 'admin', name: '管理员', description: '全部项目的全部权限', permissions: ['*:*'], builtin: true },
  { id: 'editor', name: '编辑', description: '可读写业务分区、只读查看管理分区', permissions: ['business:view', 'business:write', 'manage:view'], builtin: true },
  { id: 'viewer', name: '访客', description: '全部项目只读', permissions: ['business:view', 'manage:view', 'catalog:view', 'orders:view'], builtin: true },
];

const publicUser = (u) => ({
  id: u.id, username: u.username, name: u.name ?? u.username, role: u.role,
  active: u.active !== false, mustChangePassword: Boolean(u.mustChangePassword),
  preferences: u.preferences && typeof u.preferences === 'object' ? { ...u.preferences } : {},
});
const publicRole = (r) => ({
  id: r.id, name: r.name ?? r.id, description: r.description ?? '',
  permissions: [...(r.permissions ?? [])], builtin: Boolean(r.builtin),
});
// C05 角色表用 '*:*' 表示通配；F04 角色策略的通配记号是 '*'，装配时做一次口径翻译。
const rolePermissions = (roles) => Object.fromEntries([...roles.values()].map((r) => [r.id, r.permissions.map((p) => (p === '*:*' ? '*' : p))]));

function createState({ initialPassword, mustChangeOnInit, now, db } = {}) {
  const clock = typeof now === 'function' ? now : () => Date.now();
  const lockout = createLoginLockout({ clock: { now: clock } });
  const users = new Map();
  const roles = new Map(DEFAULT_ROLES.map((r) => [r.id, { ...r, permissions: [...r.permissions] }]));
  const sessions = new Map();
  const logs = [];
  const state = { clock, lockout, users, roles, sessions, logs, policy: null, db: db ?? null };
  state.policy = createRolePolicy(rolePermissions(roles));

  const explicitInitial = typeof initialPassword === 'string' && initialPassword.length >= AUTH_LIMITS.MIN_PASSWORD_LENGTH;
  const bootstrapPassword = explicitInitial ? initialPassword : generateInitialPassword();
  const requireChange = !explicitInitial ? true : Boolean(mustChangeOnInit);

  const seedAdmin = () => {
    users.set('u-admin', {
      id: 'u-admin', username: 'admin', name: '管理员', role: 'admin', active: true,
      passwordHash: hashPassword(bootstrapPassword), mustChangePassword: requireChange,
    });
  };

  // KV 写-through：账号/角色/审计落 KV；会话只在内存（与 local 后端一致）。
  const persist = () => {
    if (!state.db) return;
    state.db.set('auth:users', JSON.stringify([...users.values()]));
    state.db.set('auth:roles', JSON.stringify([...roles.values()]));
    state.db.set('auth:logs', JSON.stringify(logs));
  };
  state.persist = persist;

  state.ready = (async () => {
    if (!state.db) return;
    const [savedUsers, savedRoles, savedLogs] = await Promise.all([
      state.db.get('auth:users'), state.db.get('auth:roles'), state.db.get('auth:logs'),
    ]);
    if (savedUsers) for (const x of JSON.parse(savedUsers)) users.set(x.id, x);
    if (savedRoles) for (const x of JSON.parse(savedRoles)) roles.set(x.id, x);
    if (savedLogs) logs.splice(0, logs.length, ...JSON.parse(savedLogs));
    refreshMemoryPolicy(state);
    if (users.size === 0) seedAdmin();
    persist();
  })();

  seedAdmin();
  return { ...state, explicitInitial, bootstrapPassword };
}

function refreshMemoryPolicy(s) {
  s.policy = createRolePolicy(rolePermissions(s.roles));
}

function writeMemoryAudit(s, entry) {
  try {
    s.logs.push({
      id: `a-${s.logs.length + 1}`, at: new Date(s.clock()).toISOString(),
      actor: entry.actor ?? 'system', role: entry.role ?? '', project: entry.project ?? '',
      action: entry.action ?? 'unknown', detail: String(entry.detail ?? ''),
      result: entry.result ?? 'ok', code: entry.code ?? '', target: entry.target ?? '',
      ip: entry.ip ?? '', requestId: entry.requestId ?? '',
    });
    s.persist?.();
  } catch { /* 审计失败不打断业务 */ }
}

function memoryLogin(s, username, password, ip = '', meta = {}) {
  const uname = String(username ?? '').trim();
  const key = s.lockout.lockKey(uname, ip);
  const requestId = meta.requestId ?? '';
  if (s.lockout.lockedFor(key) > 0) {
    writeMemoryAudit(s, { actor: uname, action: 'auth.login.locked', detail: `账号已锁定，拒绝登录：${uname}`, ip, requestId, result: 'denied', code: 'UNAUTHORIZED' });
    return null;
  }
  const user = [...s.users.values()].find((u) => u.username === uname);
  if (!user || user.active === false || !verifyPassword(password, user.passwordHash)) {
    s.lockout.recordFailure(key);
    writeMemoryAudit(s, { actor: uname, action: 'auth.login.failed', detail: `登录失败：${uname}`, ip, requestId, result: 'fail', code: 'UNAUTHORIZED' });
    return null;
  }
  s.lockout.reset(key);
  const token = randomBytes(24).toString('hex');
  const createdAt = s.clock();
  const session = { token, userId: user.id, csrf: randomBytes(16).toString('hex'), createdAt, expiresAt: createdAt + AUTH_LIMITS.SESSION_TTL_MS };
  s.sessions.set(token, session);
  writeMemoryAudit(s, { actor: user.username, role: user.role, action: 'auth.login', detail: user.mustChangePassword ? '登录成功（须先修改初始密码）' : '登录成功', ip, requestId, result: 'ok' });
  return session;
}

function memoryResolve(s, token) {
  if (!token) return null;
  const session = s.sessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= s.clock()) { s.sessions.delete(token); return null; }
  const user = s.users.get(session.userId);
  if (!user || user.active === false) return null;
  const role = s.roles.get(user.role) ?? { id: user.role, name: user.role, permissions: [], builtin: false };
  return { token, csrf: session.csrf, userId: user.id, user: publicUser(user), role: publicRole(role) };
}

function memoryLogout(s, token, actor = '', meta = {}) {
  if (!token) return;
  s.sessions.delete(token);
  if (actor) writeMemoryAudit(s, { actor, role: meta.role ?? '', action: 'auth.logout', detail: '退出登录', ip: meta.ip ?? '', requestId: meta.requestId ?? '' });
}

function memoryCan(s, session, section, act) {
  if (!session) return false;
  const user = s.users.get(session.userId ?? session.user?.id);
  return Boolean(user && user.active !== false && s.policy.can(user.role, `${section}:${act}`));
}

function memoryChangeOwnPassword(s, session, current, next) {
  const user = s.users.get(session.userId ?? session.user?.id);
  if (!user) throw notFoundError('账号不存在');
  if (!verifyPassword(current, user.passwordHash)) throw validationError('当前密码不正确');
  if (String(next ?? '').length < AUTH_LIMITS.MIN_PASSWORD_LENGTH) throw validationError('新密码至少 6 位');
  if (String(next) === String(current)) throw validationError('新密码不能与当前密码相同');
  s.users.set(user.id, { ...user, passwordHash: hashPassword(next), mustChangePassword: false });
  s.persist?.();
  return true;
}

function memoryResetOtherPassword(s, session, userId, next) {
  if (!memoryCan(s, session, 'manage', 'write')) throw forbiddenError('无权操作');
  const user = s.users.get(userId);
  if (!user) throw notFoundError('账号不存在');
  if (user.username === 'admin' && session.user?.username !== 'admin') throw validationError('内置 admin 密码只能本人修改');
  if (String(next ?? '').length < AUTH_LIMITS.MIN_PASSWORD_LENGTH) throw validationError('新密码至少 6 位');
  s.users.set(user.id, { ...user, passwordHash: hashPassword(next), mustChangePassword: true });
  s.persist?.();
  return true;
}

function memoryUpdateOwnProfile(s, session, patch = {}) {
  const user = s.users.get(session.user?.id);
  if (!user) throw notFoundError('账号不存在');
  const name = String(patch?.name ?? '').trim();
  if (!name) throw validationError('显示名称不能为空');
  if (name.length > 32) throw validationError('显示名称最多 32 个字符');
  s.users.set(user.id, { ...user, name });
  s.persist?.();
  return publicUser(s.users.get(user.id));
}

function memorySetOwnPreferences(s, session, patch = {}) {
  const user = s.users.get(session.user?.id);
  if (!user) throw notFoundError('账号不存在');
  const clean = {
    shell: typeof patch.shell === 'string' && patch.shell ? patch.shell : null,
    theme: typeof patch.theme === 'string' && patch.theme ? patch.theme : null,
  };
  s.users.set(user.id, { ...user, preferences: clean });
  s.persist?.();
  return clean;
}

function memoryCreateUser(s, { username, name, role, password, mustChangePassword = false }) {
  const uname = String(username ?? '').trim();
  if (!/^[a-zA-Z0-9_.-]{2,32}$/.test(uname)) throw validationError('用户名需为 2-32 位字母/数字/下划线/点/连字符');
  if ([...s.users.values()].some((u) => u.username === uname)) throw validationError(`用户名已存在：${uname}`);
  if (String(password ?? '').length < AUTH_LIMITS.MIN_PASSWORD_LENGTH) throw validationError('密码至少 6 位');
  if (!s.roles.has(role)) throw validationError(`角色不存在：${role}`);
  const user = { id: `u-${randomBytes(6).toString('hex')}`, username: uname, name: name || uname, role, active: true, passwordHash: hashPassword(password), mustChangePassword: Boolean(mustChangePassword) };
  s.users.set(user.id, user);
  s.persist?.();
  return publicUser(user);
}

function memorySetUserRole(s, userId, role) {
  const user = s.users.get(userId);
  if (!user) throw notFoundError('账号不存在');
  if (!s.roles.has(role)) throw notFoundError('角色不存在');
  if (user.username === 'admin') throw validationError('内置 admin 账号角色不可更改');
  s.users.set(userId, { ...user, role });
  s.persist?.();
  return publicUser(s.users.get(userId));
}

function memoryToggleUser(s, userId) {
  const user = s.users.get(userId);
  if (!user) throw notFoundError('账号不存在');
  if (user.username === 'admin') throw validationError('内置 admin 账号不可停用');
  s.users.set(userId, { ...user, active: user.active === false });
  s.persist?.();
  return publicUser(s.users.get(userId));
}

function memorySaveRole(s, { id, name, description, permissions }) {
  const rid = String(id ?? '').trim();
  if (!/^[a-z][a-z0-9_-]{1,24}$/.test(rid)) throw validationError('角色 ID 需为小写字母开头的 2-25 位字母/数字/下划线/连字符');
  const perms = String(permissions ?? '').split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
  for (const p of perms) {
    if (!/^(\*|[a-z][a-z0-9_-]*):(\*|[a-z][a-z0-9_-]*)$/.test(p)) throw validationError(`权限项格式应为 资源:动作：${p}`);
  }
  const role = { id: rid, name: name || rid, description: description || '', permissions: perms, builtin: false };
  s.roles.set(rid, role);
  refreshMemoryPolicy(s);
  s.persist?.();
  return publicRole(role);
}

function memoryDeleteRole(s, roleId) {
  const role = s.roles.get(roleId);
  if (!role) throw notFoundError('角色不存在');
  if (role.builtin) throw validationError('内置角色不可删除');
  if ([...s.users.values()].some((u) => u.role === roleId)) throw validationError('仍有账号使用该角色，不能删除');
  s.roles.delete(roleId);
  refreshMemoryPolicy(s);
  s.persist?.();
  return true;
}

/** 装配 C05 同步契约后端：状态来自 createState；memory 无 db，kv 写-through 到 KV。 */
function createBackend(s) {
  const audit = (entry) => writeMemoryAudit(s, entry);
  return {
    name: s.db ? 'kv' : 'memory',
    ready: s.ready,
    login: (username, password, ip, meta) => memoryLogin(s, username, password, ip, meta),
    resolve: (token) => memoryResolve(s, token),
    logout: (token, actor, meta) => memoryLogout(s, token, actor, meta),
    can: (session, section, act) => memoryCan(s, session, section, act),
    audit,
    isLocked: (username, ip = '') => s.lockout.lockedFor(s.lockout.lockKey(username, ip)) > 0,
    changeOwnPassword: (session, current, next) => memoryChangeOwnPassword(s, session, current, next),
    resetOtherPassword: (session, userId, next) => memoryResetOtherPassword(s, session, userId, next),
    updateOwnProfile: (session, patch) => memoryUpdateOwnProfile(s, session, patch),
    setOwnPreferences: (session, patch) => memorySetOwnPreferences(s, session, patch),
    listUsers: () => [...s.users.values()].map(publicUser),
    createUser: (input) => memoryCreateUser(s, input),
    setUserRole: (userId, role) => memorySetUserRole(s, userId, role),
    toggleUser: (userId) => memoryToggleUser(s, userId),
    listRoles: () => [...s.roles.values()].map(publicRole),
    saveRole: (input) => memorySaveRole(s, input),
    deleteRole: (roleId) => memoryDeleteRole(s, roleId),
    listAudit: (limit = 200) => s.logs.slice(-limit).reverse(),
    getRole: (id) => { const r = s.roles.get(id); return r ? publicRole(r) : null; },
    findUserByUsername: (name) => {
      const u = [...s.users.values()].find((x) => x.username === name);
      return u ? publicUser(u) : null;
    },
    publicRole, publicUser,
    initialAdminPassword: s.explicitInitial ? null : s.bootstrapPassword,
  };
}

/** F04 口径 · C05 同步契约的内存认证后端（账号/会话/审计只在进程内）。 */
function createMemoryAuthBackend(options = {}) {
  return createBackend(createState({ ...options, db: null }));
}

/** F04 口径 · C05 同步契约的 KV 认证后端（账号/角色/审计写-through 到 KV，会话仍在内存）。 */
function createKvAuthBackend(options = {}) {
  const db = options.db || createMapKvDb();
  return createBackend(createState({ ...options, db }));
}

/** 按 config.backends.auth 选择认证实现；同形状同步接口，宿主与业务代码零改动。 */
export function createAuthSelector(backend, options) {
  const kind = backend ?? AUTH_BACKENDS.LOCAL;
  if (kind === AUTH_BACKENDS.LOCAL) return createAuth(options);
  if (kind === AUTH_BACKENDS.MEMORY) return createMemoryAuthBackend(options);
  if (kind === AUTH_BACKENDS.KV) return createKvAuthBackend(options);
  throw new Error(`不支持的认证后端：${String(kind)}（可选 local / memory / kv）`);
}
