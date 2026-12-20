/**
 * F04 认证 · 内存假面（测试/演示用，同契约同口径；不落任何持久层）。
 * 支持两档：capabilities='full'（核心门面 + selfService + accountControl）
 *           capabilities='core'（只给核心门面，模拟最小假面）。
 * 仍然：口令哈希不存明文、会话/重置 token 只存 SHA-256 摘要、限流/有效期/管理员守卫全部生效。
 */
import {
  SystemClock, FakeIdGenerator, SecureRandom, createPasswordHasher, DEFAULT_PBKDF2_ITERATIONS, sha256Hex,
} from '../../F07_kernel_capability/src/index.mjs';
import {
  AUTH_LIMITS, AUTH_COOKIE, assertPasswordPolicy, splitAccount, normalizeIdentifier,
  readCookie, extractSessionToken, createLoginLockout, createRolePolicy,
  toAccountView, toAuthSession, emitAudit,
} from './policy.mjs';
import { createAuthService } from './service.mjs';

/**
 * @param {{
 *   clock?: {now: () => number}, id?: {newId: () => string}, random?: {hex: (n?: number) => string},
 *   passwordHasher?: any, passwordIterations?: number, rolePermissions?: Record<string, string[]>,
 *   onAudit?: (action: string, label: string) => void | Promise<void>,
 *   onPasswordResetRequested?: (event: {email: string, name?: string, token: string, origin?: string}) => void | Promise<void>,
 *   capabilities?: 'full' | 'core',
 * }} [options]
 */
export function createMemoryAuth(options = {}) {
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

  function revokeSessionsOf(userId, exceptHash = null) {
    for (const [hash, s] of [...sessions.entries()]) {
      if (s.userId === userId && hash !== exceptHash) sessions.delete(hash);
    }
  }

  function revokeResetsOf(userId) {
    for (const [hash, r] of [...resets.entries()]) if (r.userId === userId) resets.delete(hash);
  }

  function tokenFrom(input) {
    return extractSessionToken(input, AUTH_COOKIE) || readCookie(input, AUTH_COOKIE);
  }

  async function currentSession(cookie) {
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

  async function requireAdmin(adminCookie) {
    const cur = await currentSession(adminCookie);
    if (!cur) throw new Error('需要管理员会话');
    if (cur.user.role !== 'admin') throw new Error('需要管理员权限');
    return cur;
  }

  const adapter = {
    name: 'memory',

    async hasUsers() {
      return users.size > 0;
    },

    async initAdmin(account, password, boundEmail) {
      if (users.size > 0) throw new Error('已存在账户，禁止重复初始化');
      assertPasswordPolicy(password);
      const ident = splitAccount(account);
      const email = boundEmail ? String(boundEmail).trim().toLowerCase() : ident.email;
      if (findUserByIdentifier(ident.username) || findUserByIdentifier(email)) throw new Error('账号已存在');
      const id = idGen.newId();
      users.set(id, {
        id, username: ident.username, account: ident.account, email,
        name: ident.username, role: 'admin', banned: false, banReason: null, mustChangePassword: false,
        passwordRecord: passwordHasher.hash(password), createdAt: now(),
      });
      await emitAudit(onAudit, 'user.init_admin', ident.username);
    },

    async login(account, password, context = {}) {
      const user = findUserByIdentifier(account);
      // 限流按账号规范 ID 归并：同一账号用用户名或邮箱尝试共享同一个失败计数
      const key = lockout.lockKey(user ? `id:${user.id}` : account, context.ip);
      if (lockout.lockedFor(key) > 0) throw new Error('登录失败次数过多，请 15 分钟后再试');
      const ok = user ? passwordHasher.verify(String(password ?? ''), user.passwordRecord) : false;
      if (!user || !ok) {
        lockout.recordFailure(key);
        await emitAudit(onAudit, 'login.failed', normalizeIdentifier(account).slice(0, 64));
        throw new Error('账号或密码不正确');
      }
      if (user.banned) throw new Error(user.banReason === 'pending' ? '账户待审批，请联系管理员' : '账户已停用');
      lockout.reset(key);
      const token = random.hex(24);
      const ts = now();
      const expiresAt = ts + AUTH_LIMITS.SESSION_TTL_MS;
      sessions.set(sha256Hex(token), {
        id: idGen.newId(), userId: user.id, expiresAt, createdAt: ts,
        ipAddress: context.ip || null, userAgent: context.userAgent || null,
      });
      await emitAudit(onAudit, 'login.ok', user.username || user.email);
      return { status: 'ok', token, expiresAt };
    },

    async resolveSession(cookie) {
      try {
        const cur = await currentSession(cookie);
        return cur ? toAuthSession(cur.user) : null;
      } catch {
        return null;
      }
    },

    async logout(token) {
      const raw = tokenFrom(token);
      if (!raw) return;
      sessions.delete(sha256Hex(raw));
    },

    async can(userId, permission) {
      const user = findUserById(userId);
      if (!user || user.banned) return false;
      return rolePolicy.can(user.role, permission);
    },

    async listUsers(adminCookie) {
      await requireAdmin(adminCookie);
      return [...users.values()]
        .sort((a, b) => (b.createdAt - a.createdAt) || String(a.id).localeCompare(String(b.id)))
        .map(toAccountView);
    },

    async createUser(adminCookie, input) {
      await requireAdmin(adminCookie);
      if (!input || typeof input !== 'object') throw new Error('创建账户参数非法');
      assertPasswordPolicy(input.password);
      const ident = splitAccount(input.account);
      if (findUserByIdentifier(ident.username) || findUserByIdentifier(ident.email)) throw new Error('账号已存在');
      const id = idGen.newId();
      users.set(id, {
        id, username: ident.username, account: ident.account, email: ident.email,
        name: String(input.name || ident.username), role: 'user', banned: false, banReason: null,
        mustChangePassword: false, passwordRecord: passwordHasher.hash(input.password), createdAt: now(),
      });
      await emitAudit(onAudit, 'user.created', ident.username);
    },

    async setUserPassword(adminCookie, userId, password) {
      await requireAdmin(adminCookie);
      assertPasswordPolicy(password);
      const user = findUserById(userId);
      if (!user) throw new Error('账户不存在');
      user.passwordRecord = passwordHasher.hash(password);
      user.mustChangePassword = true; // 管理员发放一次性初始口令：首次登录须改密
      revokeSessionsOf(userId);
      await emitAudit(onAudit, 'password.set', user.username || user.email);
    },

    async setBanned(adminCookie, userId, banned) {
      await requireAdmin(adminCookie);
      const user = findUserById(userId);
      if (!user) throw new Error('账户不存在');
      if (banned) {
        user.banned = true;
        user.banReason = user.banReason || 'banned';
        revokeSessionsOf(userId);
        await emitAudit(onAudit, 'user.banned', user.username || user.email);
      } else {
        user.banned = false;
        user.banReason = null;
        await emitAudit(onAudit, 'user.unbanned', user.username || user.email);
      }
    },
  };

  if (mode === 'full') {
    adapter.selfService = {
      async requestPasswordReset(email, origin) {
        const ident = normalizeIdentifier(email);
        const user = findUserByIdentifier(ident);
        if (!user) return;
        if (typeof onPasswordResetRequested !== 'function') throw new Error('未配置密码重置事件处理器');
        const token = random.hex(32);
        revokeResetsOf(user.id);
        resets.set(sha256Hex(token), { userId: user.id, expiresAt: now() + AUTH_LIMITS.RESET_TOKEN_TTL_MS });
        await emitAudit(onAudit, 'password.reset.requested', user.email);
        await onPasswordResetRequested({
          email: user.email,
          ...(user.name ? { name: user.name } : {}),
          token,
          ...(origin !== undefined ? { origin } : {}),
        });
      },

      async resetPassword(token, newPassword) {
        assertPasswordPolicy(newPassword);
        if (typeof token !== 'string' || !token) throw new Error('重置链接无效或已过期');
        const hash = sha256Hex(token);
        const rec = resets.get(hash);
        if (!rec || rec.expiresAt <= now()) {
          if (rec) resets.delete(hash);
          throw new Error('重置链接无效或已过期');
        }
        const user = users.get(rec.userId);
        if (!user) throw new Error('重置链接无效或已过期');
        user.passwordRecord = passwordHasher.hash(newPassword);
        user.mustChangePassword = false;
        revokeResetsOf(user.id);
        revokeSessionsOf(user.id);
        await emitAudit(onAudit, 'password.reset.completed', user.email);
      },

      async changePassword(cookie, oldPassword, newPassword) {
        const cur = await currentSession(cookie);
        if (!cur) throw new Error('未登录或会话已过期');
        assertPasswordPolicy(newPassword);
        if (!passwordHasher.verify(String(oldPassword ?? ''), cur.user.passwordRecord)) throw new Error('原密码不正确');
        cur.user.passwordRecord = passwordHasher.hash(newPassword);
        cur.user.mustChangePassword = false;
        revokeSessionsOf(cur.user.id);
        await emitAudit(onAudit, 'password.changed', cur.user.username || cur.user.email);
      },

      async listMySessions(cookie) {
        const cur = await currentSession(cookie);
        if (!cur) throw new Error('未登录或会话已过期');
        const out = [];
        for (const [hash, s] of sessions.entries()) {
          if (s.userId !== cur.user.id || s.expiresAt <= now()) continue;
          out.push({
            id: s.id,
            createdAt: new Date(s.createdAt).toISOString(),
            expiresAt: new Date(s.expiresAt).toISOString(),
            ...(s.ipAddress ? { ipAddress: s.ipAddress } : {}),
            ...(s.userAgent ? { userAgent: s.userAgent } : {}),
            current: hash === sha256Hex(tokenFrom(cookie)),
          });
        }
        return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      },

      async revokeOtherSessions(cookie) {
        const cur = await currentSession(cookie);
        if (!cur) throw new Error('未登录或会话已过期');
        revokeSessionsOf(cur.user.id, sha256Hex(tokenFrom(cookie)));
      },
    };

    adapter.accountControl = {
      async setUserRole(adminCookie, userId, role) {
        await requireAdmin(adminCookie);
        const nextRole = String(role ?? '').trim();
        if (!nextRole || nextRole.length > 32) throw new Error('角色非法');
        const user = findUserById(userId);
        if (!user) throw new Error('账户不存在');
        user.role = nextRole;
        await emitAudit(onAudit, 'user.role.changed', `${user.username || user.email}->${nextRole}`);
      },

      async setPending(userId, pending) {
        const user = findUserById(userId);
        if (!user) throw new Error('账户不存在');
        if (pending) {
          user.banned = true;
          user.banReason = 'pending';
          revokeSessionsOf(userId);
        } else {
          user.banned = false;
          user.banReason = null;
        }
        await emitAudit(onAudit, pending ? 'user.pending' : 'user.approved', user.username || user.email);
      },

      async revokeUserSessions(userId) {
        const user = findUserById(userId);
        if (!user) throw new Error('账户不存在');
        revokeSessionsOf(userId);
        await emitAudit(onAudit, 'user.sessions.revoked', user.username || user.email);
      },
    };
  }

  adapter.service = createAuthService(adapter);
  return adapter;
}

export { AUTH_COOKIE };