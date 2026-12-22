/**
 * F04 认证 · 内存假面（测试/演示用，同契约同口径；不落任何持久层）。
 * 支持两档：capabilities='full'（核心门面 + selfService + accountControl）
 *           capabilities='core'（只给核心门面，模拟最小假面）。
 * 仍然：口令哈希不存明文、会话/重置 token 只存 SHA-256 摘要、限流/有效期/管理员守卫全部生效。
 */
import {
  SystemClock, FakeIdGenerator, SecureRandom, createPasswordHasher, DEFAULT_PBKDF2_ITERATIONS, sha256Hex,
} from '#f07';
import {
  AUTH_LIMITS, AUTH_COOKIE, assertPasswordPolicy, splitAccount, normalizeIdentifier,
  readCookie, extractSessionToken, createLoginLockout, createRolePolicy,
  toAccountView, toAuthSession, emitAudit,
} from './policy.mjs';
import { createAuthService } from './service.mjs';
import {
  buildMemoryAuthCore, buildMemoryAdminUsers,
  buildMemorySelfServiceAuth, buildMemorySelfServiceSessions,
  buildMemoryAccountControl,
} from './memory-helpers.mjs';

/**
 * @param {{
 *   clock?: {now: () => number}, id?: {newId: () => string}, random?: {hex: (n?: number) => string},
 *   passwordHasher?: any, passwordIterations?: number, rolePermissions?: Record<string, string[]>,
 *   onAudit?: (action: string, label: string) => void | Promise<void>,
 *   onPasswordResetRequested?: (event: {email: string, name?: string, token: string, origin?: string}) => void | Promise<void>,
 *   capabilities?: 'full' | 'core',
 * }} [options]
 */
function revokeSessionsOfImpl(__ctx, userId, exceptHash = null) {
  const { sessions } = __ctx;

    for (const [hash, s] of [...sessions.entries()]) {
      if (s.userId === userId && hash !== exceptHash) sessions.delete(hash);
    }

}

function revokeResetsOfImpl(__ctx, userId) {
  const { resets } = __ctx;

    for (const [hash, r] of [...resets.entries()]) if (r.userId === userId) resets.delete(hash);

}

function tokenFromImpl(__ctx, input) {

    return extractSessionToken(input, AUTH_COOKIE) || readCookie(input, AUTH_COOKIE);

}

async function currentSessionImpl(__ctx, cookie) {
  const { now, users, sessions, tokenFrom } = __ctx;

    const token = tokenFrom(cookie);
    if (!token) return null;
    const hash = sha256Hex(token);
    const session = sessions.get(hash);
    if (!session) return null;
    if (session.expiresAt <= now()) {
      sessions.delete(hash);
      return null;
    }
    const user = users.get(session.userId);
    if (!user || user.banned) return null;
    return { session, user };

}

async function requireAdminImpl(__ctx, adminCookie) {
  const { currentSession } = __ctx;

    const cur = await currentSession(adminCookie);
    if (!cur) throw new Error('需要管理员会话');
    if (cur.user.role !== 'admin') throw new Error('需要管理员权限');
    return cur;

}

export function createMemoryAuth(options = {}) {
  const __ctx = {};
  const clock = options.clock || new SystemClock();
  const random = options.random || new SecureRandom();
  const idGen = options.id || new FakeIdGenerator({ prefix: 'mem' });
  const passwordHasher = options.passwordHasher || createPasswordHasher({
    iterations: options.passwordIterations ?? DEFAULT_PBKDF2_ITERATIONS,
    clock,
    random,
  });
  const rolePolicy = createRolePolicy(options.rolePermissions);
  const lockout = createLoginLockout({ clock });
  const mode = options.capabilities === 'core' ? 'core' : 'full';
  const onAudit = options.onAudit;
  const onPasswordResetRequested = options.onPasswordResetRequested;
  const now = () => clock.now();

  /** @type {Map<string, any>} */
  const users = new Map();
  /** @type {Map<string, any>} 会话以 token 摘要为键 */
  const sessions = new Map();
  /** @type {Map<string, any>} 重置 token 以摘要为键 */
  const resets = new Map();

  const findUserByIdentifier = (identifier) => {
    const ident = normalizeIdentifier(identifier);
    if (!ident) return null;
    for (const u of users.values()) if (u.email === ident || u.username === ident) return u;
    return null;
  };

  const findUserById = (id) => (typeof id === 'string' ? users.get(id) || null : null);

  const revokeSessionsOf = (...args) => revokeSessionsOfImpl(__ctx, ...args);

  const revokeResetsOf = (...args) => revokeResetsOfImpl(__ctx, ...args);

  const tokenFrom = (...args) => tokenFromImpl(__ctx, ...args);

  const currentSession = (...args) => currentSessionImpl(__ctx, ...args);

  const requireAdmin = (...args) => requireAdminImpl(__ctx, ...args);

  const deps = {
    users, sessions, resets, now, idGen, random, passwordHasher, rolePolicy, lockout,
    onAudit, onPasswordResetRequested, findUserByIdentifier, findUserById,
    revokeSessionsOf, revokeResetsOf, tokenFrom, currentSession, requireAdmin,
  };

  const adapter = {
    name: 'memory',
    ...buildMemoryAuthCore(deps),
    ...buildMemoryAdminUsers(deps),
  };

  if (mode === 'full') {
    adapter.selfService = {
      ...buildMemorySelfServiceAuth(deps),
      ...buildMemorySelfServiceSessions(deps),
    };

    adapter.accountControl = buildMemoryAccountControl(deps);
  }

  adapter.service = createAuthService(adapter);
  Object.assign(__ctx, { options, clock, random, idGen, passwordHasher, rolePolicy, lockout, mode, onAudit, onPasswordResetRequested, now, users, sessions, resets, findUserByIdentifier, findUserById, adapter, revokeSessionsOf, revokeResetsOf, tokenFrom, currentSession, requireAdmin });
  return adapter;
}

export { AUTH_COOKIE };
