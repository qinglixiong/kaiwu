/**
 * F04 认证 · 全功能适配器（Better Auth 兼容：同契约、同口径、同 Cookie 名/表形状）。
 * 契约：contracts/D08_port/contracts/auth.md（核心门面 + selfService + accountControl 两组全给）。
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
} from '#f07';
import {
  AUTH_LIMITS, AUTH_COOKIE, assertPasswordPolicy, splitAccount, normalizeIdentifier,
  readCookie, extractSessionToken, createLoginLockout, createRolePolicy,
  toAccountView, toAuthSession, emitAudit,
} from './policy.mjs';
import { createAuthService } from './service.mjs';
import {
  buildBetterAuthSession, buildBetterAuthAdminUsers,
  buildBetterAuthSelfServiceAuth, buildBetterAuthSelfServiceSessions,
  buildBetterAuthAccountControl,
} from './betterauth-helpers.mjs';
import { buildMfaAuth } from './mfa.mjs';

/** 内存表存储（Better Auth 四表形状）；可注入同接口存储以接 libsql/Turso（后续依赖提案） */
export function createMemoryAuthStore() {
  const tables = {
    user: new Map(), account: new Map(), session: new Map(), verification: new Map(),
    mfa: new Map(), challenge: new Map(),
  };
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
function findAccountRowImpl(__ctx, userId) {
  const { store } = __ctx;

    return store.findOne('account', (a) => a.userId === userId && a.providerId === 'credential');

}

function verifyPasswordOfImpl(__ctx, user, password) {
  const { passwordHasher, findAccountRow } = __ctx;

    const acct = findAccountRow(user.id);
    if (!acct || typeof acct.password !== 'string') return false;
    try {
      return passwordHasher.verify(String(password ?? ''), JSON.parse(acct.password)) === true;
    } catch {
      return false;
    }

}

function writePasswordOfImpl(__ctx, userId, password) {
  const { idGen, passwordHasher, store, now, findAccountRow } = __ctx;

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

function findUserByIdentifierImpl(__ctx, identifier) {
  const { store } = __ctx;

    const ident = normalizeIdentifier(identifier);
    if (!ident) return null;
    return store.findOne('user', (u) => u.email === ident || u.username === ident);

}

function revokeSessionsOfImpl(__ctx, userId, exceptSessionId = null) {
  const { store } = __ctx;

    return store.removeWhere('session', (s) => s.userId === userId && s.id !== exceptSessionId);

}

function tokenFromImpl(__ctx, input) {

    const raw = extractSessionToken(input, AUTH_COOKIE);
    if (raw) return raw;
    return readCookie(input, AUTH_COOKIE);

}

async function currentSessionImpl(__ctx, cookie) {
  const { store, now, tokenFrom } = __ctx;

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

async function requireAdminImpl(__ctx, adminCookie) {
  const { currentSession } = __ctx;

    const cur = await currentSession(adminCookie);
    if (!cur) throw new Error('需要管理员会话');
    if (cur.user.role !== 'admin') throw new Error('需要管理员权限');
    return cur;

}

export function createBetterAuthFacade(options = {}) {
  const __ctx = {};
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

  const findAccountRow = (...args) => findAccountRowImpl(__ctx, ...args);

  const verifyPasswordOf = (...args) => verifyPasswordOfImpl(__ctx, ...args);

  const writePasswordOf = (...args) => writePasswordOfImpl(__ctx, ...args);

  const findUserByIdentifier = (...args) => findUserByIdentifierImpl(__ctx, ...args);

  const revokeSessionsOf = (...args) => revokeSessionsOfImpl(__ctx, ...args);

  const tokenFrom = (...args) => tokenFromImpl(__ctx, ...args);

  const currentSession = (...args) => currentSessionImpl(__ctx, ...args);

  const requireAdmin = (...args) => requireAdminImpl(__ctx, ...args);

  const issueSession = async (sessionUser, context = {}) => {
    const token = random.hex(24);
    const ts = now();
    store.insert('session', {
      id: idGen.newId(), expiresAt: ts + AUTH_LIMITS.SESSION_TTL_MS, token: sha256Hex(token),
      createdAt: ts, updatedAt: ts, ipAddress: context.ip || null, userAgent: context.userAgent || null,
      userId: sessionUser.id, impersonatedBy: null,
    });
    return { token, expiresAt: ts + AUTH_LIMITS.SESSION_TTL_MS };
  };

  const deps = {
    store, now, idGen, random, passwordHasher, rolePolicy, lockout, onAudit, onPasswordResetRequested,
    findAccountRow, verifyPasswordOf, writePasswordOf, findUserByIdentifier, revokeSessionsOf,
    tokenFrom, currentSession, requireAdmin, issueSession,
  };

  const adapter = {
    name: 'betterauth',
    store,
    ...buildBetterAuthSession(deps),
    ...buildBetterAuthAdminUsers(deps),
    selfService: {
      ...buildBetterAuthSelfServiceAuth(deps),
      ...buildBetterAuthSelfServiceSessions(deps),
    },
    accountControl: buildBetterAuthAccountControl(deps),
  };

  adapter.mfa = buildMfaAuth({
    store, now, idGen, random, verifyPasswordOf, currentSession,
    issueSession, revokeUserSessions: revokeSessionsOf,
  });

  adapter.service = createAuthService(adapter);
  Object.assign(__ctx, { options, clock, random, idGen, passwordHasher, rolePolicy, lockout, store, onAudit, onPasswordResetRequested, now, adapter, findAccountRow, verifyPasswordOf, writePasswordOf, findUserByIdentifier, revokeSessionsOf, tokenFrom, currentSession, requireAdmin });
  return adapter;
}

export { AUTH_COOKIE };
