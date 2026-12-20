/**
 * F04 认证 · 全功能适配器（Better Auth 兼容：同契约、同口径、同 Cookie 名/表形状）。
 * 契约：D_domain/D08_port/contracts/auth.md（核心门面 + selfService + accountControl 两组全给）。
 *
 * 关于依赖：本仓库零依赖、CI 不执行 npm install；官方 better-auth + drizzle/libsql 接线需治理在
 * package.json（共享源）放行依赖后替换本适配器（换适配器不改端口/业务）。本实现保持：
 *   - 表形状：user / session / account / verification（字段名对齐 Better Auth）
 *   - Cookie 名：better-auth.session_token
 *   - 口令只存哈希记录（PBKDF2-HMAC-SHA256），会话/重置 token 只存 SHA-256 摘要
 *   - 会话 7 天 / 重置 token 一次性 30 分钟 / 限流同账号+IP 15 分钟 5 次锁 15 分钟 / 密码 ≥6
 */
import {
  SystemClock, UuidGenerator, SecureRandom, createPasswordHasher, DEFAULT_PBKDF2_ITERATIONS, sha256Hex,
} from '../../F07_kernel_capability/src/index.mjs';
import {
  AUTH_LIMITS, AUTH_COOKIE, assertPasswordPolicy, splitAccount, normalizeIdentifier,
  readCookie, extractSessionToken, createLoginLockout, createRolePolicy,
  toAccountView, toAuthSession, emitAudit,
} from './policy.mjs';
import { createAuthService } from './service.mjs';

/** 内存表存储（Better Auth 四表形状）；可注入同接口存储以接 libsql/Turso（后续依赖提案） */
export function createMemoryAuthStore() {
  const tables = { user: new Map(), account: new Map(), session: new Map(), verification: new Map() };
  const store = {
    insert(table, row) {
      if (!tables[table]) throw new Error(`未知表：${table}`);
      if (tables[table].has(row.id)) throw new Error(`主键冲突：${table}.${row.id}`);
      tables[table].set(row.id, { ...row });
      return { ...row };
    },
    get(table, id) {
      const row = tables[table]?.get(id);
      return row ? { ...row } : null;
    },
    update(table, id, patch) {
      const cur = tables[table]?.get(id);
      if (!cur) return null;
      const next = { ...cur, ...patch };
      tables[table].set(id, next);
      return { ...next };
    },
    remove(table, id) {
      return Boolean(tables[table]?.delete(id));
    },
    all(table) {
      return [...(tables[table]?.values() || [])].map((r) => ({ ...r }));
    },
    find(table, predicate) {
      return store.all(table).filter(predicate);
    },
    findOne(table, predicate) {
      return store.all(table).find(predicate) || null;
    },
    removeWhere(table, predicate) {
      let removed = 0;
      for (const row of store.all(table)) {
        if (predicate(row)) {
          tables[table].delete(row.id);
          removed++;
        }
      }
      return removed;
    },
    snapshot() {
      return { user: store.all('user'), account: store.all('account'), session: store.all('session'), verification: store.all('verification') };
    },
    clear() {
      for (const t of Object.values(tables)) t.clear();
    },
  };
  return store;
}

/**
 * @param {{
 *   clock?: {now: () => number}, id?: {newId: () => string}, random?: {hex: (n?: number) => string},
 *   passwordHasher?: any, passwordIterations?: number, rolePermissions?: Record<string, string[]>,
 *   onAudit?: (action: string, label: string) => void | Promise<void>,
 *   onPasswordResetRequested?: (event: {email: string, name?: string, token: string, origin?: string}) => void | Promise<void>,
 *   store?: ReturnType<typeof createMemoryAuthStore>,
 * }} [options]
 */
export function createBetterAuthFacade(options = {}) {
  const clock = options.clock || new SystemClock();
  const random = options.random || new SecureRandom();
  const idGen = options.id || new UuidGenerator();
  const passwordHasher = options.passwordHasher || createPasswordHasher({
    iterations: options.passwordIterations ?? DEFAULT_PBKDF2_ITERATIONS,
    clock,
    random,
  });
  const rolePolicy = createRolePolicy(options.rolePermissions);
  const lockout = createLoginLockout({ clock });
  const store = options.store || createMemoryAuthStore();
  const onAudit = options.onAudit;
  const onPasswordResetRequested = options.onPasswordResetRequested;
  const now = () => clock.now();

  function findAccountRow(userId) {
    return store.findOne('account', (a) => a.userId === userId && a.providerId === 'credential');
  }

  function verifyPasswordOf(user, password) {
    const acct = findAccountRow(user.id);
    if (!acct || typeof acct.password !== 'string') return false;
    try {
      return passwordHasher.verify(String(password ?? ''), JSON.parse(acct.password)) === true;
    } catch {
      return false;
    }
  }

  function writePasswordOf(userId, password) {
    const acct = findAccountRow(userId);
    const record = JSON.stringify(passwordHasher.hash(password));
    if (acct) {
      store.update('account', acct.id, { password: record, updatedAt: now() });
    } else {
      store.insert('account', {
        id: idGen.newId(), accountId: userId, providerId: 'credential', userId,
        password: record, createdAt: now(), updatedAt: now(),
      });
    }
  }

  function findUserByIdentifier(identifier) {
    const ident = normalizeIdentifier(identifier);
    if (!ident) return null;
    return store.findOne('user', (u) => u.email === ident || u.username === ident);
  }

  function revokeSessionsOf(userId, exceptSessionId = null) {
    return store.removeWhere('session', (s) => s.userId === userId && s.id !== exceptSessionId);
  }

  function tokenFrom(input) {
    const raw = extractSessionToken(input, AUTH_COOKIE);
    if (raw) return raw;
    return readCookie(input, AUTH_COOKIE);
  }

  async function currentSession(cookie) {
    const token = tokenFrom(cookie);
    if (!token) return null;
    const hash = sha256Hex(token);
    const row = store.findOne('session', (s) => s.token === hash);
    if (!row) return null;
    if (row.expiresAt <= now()) {
      store.remove('session', row.id);
      return null;
    }
    const user = store.get('user', row.userId);
    if (!user || user.banned === 1) return null;
    return { row, user };
  }

  async function requireAdmin(adminCookie) {
    const cur = await currentSession(adminCookie);
    if (!cur) throw new Error('需要管理员会话');
    if (cur.user.role !== 'admin') throw new Error('需要管理员权限');
    return cur;
  }

  const adapter = {
    name: 'betterauth',
    store,

    async hasUsers() {
      return store.all('user').length > 0;
    },

    async initAdmin(account, password, boundEmail) {
      if (store.all('user').length > 0) throw new Error('已存在账户，禁止重复初始化');
      assertPasswordPolicy(password);
      const ident = splitAccount(account);
      const email = boundEmail ? String(boundEmail).trim().toLowerCase() : ident.email;
      if (store.findOne('user', (u) => u.email === email || u.username === ident.username)) throw new Error('账号已存在');
      const ts = now();
      const userId = idGen.newId();
      store.insert('user', {
        id: userId, name: ident.username, email, emailVerified: '0', image: null,
        account: ident.account, username: ident.username, displayUsername: ident.username,
        role: 'admin', banned: 0, banReason: null, banExpires: null, mustChangePassword: 0,
        createdAt: ts, updatedAt: ts,
      });
      writePasswordOf(userId, password);
      await emitAudit(onAudit, 'user.init_admin', ident.username);
    },

    async login(account, password, context = {}) {
      const user = findUserByIdentifier(account);
      // 限流按账号规范 ID 归并：同一账号用用户名或邮箱尝试共享同一个失败计数
      const key = lockout.lockKey(user ? `id:${user.id}` : account, context.ip);
      if (lockout.lockedFor(key) > 0) throw new Error('登录失败次数过多，请 15 分钟后再试');
      const ok = user ? verifyPasswordOf(user, password) : false;
      if (!user || !ok) {
        lockout.recordFailure(key);
        await emitAudit(onAudit, 'login.failed', normalizeIdentifier(account).slice(0, 64));
        throw new Error('账号或密码不正确');
      }
      if (user.banned === 1) {
        throw new Error(user.banReason === 'pending' ? '账户待审批，请联系管理员' : '账户已停用');
      }
      lockout.reset(key);
      const token = random.hex(24);
      const ts = now();
      const expiresAt = ts + AUTH_LIMITS.SESSION_TTL_MS;
      store.insert('session', {
        id: idGen.newId(), expiresAt, token: sha256Hex(token), createdAt: ts, updatedAt: ts,
        ipAddress: context.ip || null, userAgent: context.userAgent || null,
        userId: user.id, impersonatedBy: null,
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
      const hash = sha256Hex(raw);
      store.removeWhere('session', (s) => s.token === hash);
    },

    async can(userId, permission) {
      if (typeof userId !== 'string' || !userId) return false;
      const user = store.get('user', userId);
      if (!user || user.banned === 1) return false;
      return rolePolicy.can(user.role, permission);
    },

    async listUsers(adminCookie) {
      await requireAdmin(adminCookie);
      return store.all('user')
        .sort((a, b) => (b.createdAt - a.createdAt) || String(a.id).localeCompare(String(b.id)))
        .map(toAccountView);
    },

    async createUser(adminCookie, input) {
      await requireAdmin(adminCookie);
      if (!input || typeof input !== 'object') throw new Error('创建账户参数非法');
      assertPasswordPolicy(input.password);
      const ident = splitAccount(input.account);
      if (store.findOne('user', (u) => u.email === ident.email || u.username === ident.username)) throw new Error('账号已存在');
      const ts = now();
      const userId = idGen.newId();
      store.insert('user', {
        id: userId, name: String(input.name || ident.username), email: ident.email, emailVerified: '0', image: null,
        account: ident.account, username: ident.username, displayUsername: ident.username,
        role: 'user', banned: 0, banReason: null, banExpires: null, mustChangePassword: 0,
        createdAt: ts, updatedAt: ts,
      });
      writePasswordOf(userId, input.password);
      await emitAudit(onAudit, 'user.created', ident.username);
    },

    async setUserPassword(adminCookie, userId, password) {
      await requireAdmin(adminCookie);
      assertPasswordPolicy(password);
      const user = store.get('user', userId);
      if (!user) throw new Error('账户不存在');
      writePasswordOf(userId, password);
      // 管理员发放一次性初始口令：首次登录须改密，旧会话全部失效
      store.update('user', userId, { mustChangePassword: 1, updatedAt: now() });
      revokeSessionsOf(userId);
      await emitAudit(onAudit, 'password.set', user.username || user.email);
    },

    async setBanned(adminCookie, userId, banned) {
      await requireAdmin(adminCookie);
      const user = store.get('user', userId);
      if (!user) throw new Error('账户不存在');
      if (banned) {
        store.update('user', userId, { banned: 1, banReason: user.banReason || 'banned', updatedAt: now() });
        revokeSessionsOf(userId);
        await emitAudit(onAudit, 'user.banned', user.username || user.email);
      } else {
        store.update('user', userId, { banned: 0, banReason: null, updatedAt: now() });
        await emitAudit(onAudit, 'user.unbanned', user.username || user.email);
      }
    },

    selfService: {
      async requestPasswordReset(email, origin) {
        const ident = normalizeIdentifier(email);
        const user = store.findOne('user', (u) => u.email === ident || u.username === ident);
        if (!user) return; // 不暴露账号是否存在
        if (typeof onPasswordResetRequested !== 'function') throw new Error('未配置密码重置事件处理器');
        const token = random.hex(32);
        const ts = now();
        // 先作废该账号旧的未使用重置 token，再签发新的（一次性）
        store.removeWhere('verification', (v) => v.identifier === `password-reset:${user.id}`);
        store.insert('verification', {
          id: idGen.newId(), identifier: `password-reset:${user.id}`, value: sha256Hex(token),
          expiresAt: ts + AUTH_LIMITS.RESET_TOKEN_TTL_MS, createdAt: ts, updatedAt: ts,
        });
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
        const row = store.findOne('verification', (v) => v.value === hash && v.identifier.startsWith('password-reset:'));
        if (!row || row.expiresAt <= now()) {
          if (row) store.remove('verification', row.id);
          throw new Error('重置链接无效或已过期');
        }
        const userId = row.identifier.slice('password-reset:'.length);
        const user = store.get('user', userId);
        if (!user) throw new Error('重置链接无效或已过期');
        writePasswordOf(userId, newPassword);
        store.update('user', userId, { mustChangePassword: 0, updatedAt: now() });
        store.removeWhere('verification', (v) => v.identifier === `password-reset:${userId}`);
        revokeSessionsOf(userId);
        await emitAudit(onAudit, 'password.reset.completed', user.email);
      },

      async changePassword(cookie, oldPassword, newPassword) {
        const cur = await currentSession(cookie);
        if (!cur) throw new Error('未登录或会话已过期');
        assertPasswordPolicy(newPassword);
        if (!verifyPasswordOf(cur.user, oldPassword)) throw new Error('原密码不正确');
        writePasswordOf(cur.user.id, newPassword);
        store.update('user', cur.user.id, { mustChangePassword: 0, updatedAt: now() });
        revokeSessionsOf(cur.user.id);
        await emitAudit(onAudit, 'password.changed', cur.user.username || cur.user.email);
      },

      async listMySessions(cookie) {
        const cur = await currentSession(cookie);
        if (!cur) throw new Error('未登录或会话已过期');
        return store.find('session', (s) => s.userId === cur.user.id && s.expiresAt > now())
          .sort((a, b) => b.createdAt - a.createdAt)
          .map((s) => ({
            id: s.id,
            createdAt: new Date(s.createdAt).toISOString(),
            expiresAt: new Date(s.expiresAt).toISOString(),
            ...(s.ipAddress ? { ipAddress: s.ipAddress } : {}),
            ...(s.userAgent ? { userAgent: s.userAgent } : {}),
            current: s.id === cur.row.id,
          }));
      },

      async revokeOtherSessions(cookie) {
        const cur = await currentSession(cookie);
        if (!cur) throw new Error('未登录或会话已过期');
        revokeSessionsOf(cur.user.id, cur.row.id);
      },
    },

    accountControl: {
      async setUserRole(adminCookie, userId, role) {
        await requireAdmin(adminCookie);
        const nextRole = String(role ?? '').trim();
        if (!nextRole || nextRole.length > 32) throw new Error('角色非法');
        const user = store.get('user', userId);
        if (!user) throw new Error('账户不存在');
        store.update('user', userId, { role: nextRole, updatedAt: now() });
        await emitAudit(onAudit, 'user.role.changed', `${user.username || user.email}->${nextRole}`);
      },

      async setPending(userId, pending) {
        const user = store.get('user', userId);
        if (!user) throw new Error('账户不存在');
        if (pending) {
          store.update('user', userId, { banned: 1, banReason: 'pending', updatedAt: now() });
          revokeSessionsOf(userId);
        } else {
          store.update('user', userId, { banned: 0, banReason: null, updatedAt: now() });
        }
        await emitAudit(onAudit, pending ? 'user.pending' : 'user.approved', user.username || user.email);
      },

      async revokeUserSessions(userId) {
        const user = store.get('user', userId);
        if (!user) throw new Error('账户不存在');
        revokeSessionsOf(userId);
        await emitAudit(onAudit, 'user.sessions.revoked', user.username || user.email);
      },
    },
  };

  adapter.service = createAuthService(adapter);
  return adapter;
}

export { AUTH_COOKIE };