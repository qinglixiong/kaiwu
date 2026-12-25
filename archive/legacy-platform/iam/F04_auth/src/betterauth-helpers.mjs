/**
 * F04 认证 · Better Auth 适配器方法组（由 betterauth.mjs 工厂装配）。
 * 每个 builder 接收工厂闭包依赖 deps，返回一组适配器方法；
 * 方法体与原内联实现逐行一致，仅把闭包自由变量改为 deps 解构，行为不变。
 */
import { sha256Hex } from '#f07';
import {
  AUTH_LIMITS, assertPasswordPolicy, splitAccount, normalizeIdentifier,
  toAccountView, toAuthSession, emitAudit,
} from './policy.mjs';
import { TWO_FACTOR_COOKIE, CHALLENGE_TTL_MS } from './mfa.mjs';

const DEP_KEYS = [
  'store', 'now', 'idGen', 'random', 'passwordHasher', 'rolePolicy', 'lockout',
  'onAudit', 'onPasswordResetRequested', 'findAccountRow', 'verifyPasswordOf',
  'writePasswordOf', 'findUserByIdentifier', 'revokeSessionsOf', 'tokenFrom',
  'currentSession', 'requireAdmin', 'issueSession',
];

function pickDeps(deps) {
  const out = {};
  for (const key of DEP_KEYS) out[key] = deps[key];
  return out;
}

/** 核心门面：初始化管理员、登录、会话解析、登出、权限判定。 */
export function buildBetterAuthSession(deps) {
  const {
    store, now, idGen, random, lockout, onAudit,
    findUserByIdentifier, verifyPasswordOf, tokenFrom, currentSession, writePasswordOf,
    issueSession,
  } = pickDeps(deps);

  return {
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
      const mfa = store.findOne('mfa', (m) => m.id === user.id && m.enabled === 1);
      if (mfa) {
        const challenge = random.hex(32);
        store.insert('challenge', {
          id: sha256Hex(challenge), userId: user.id,
          expiresAt: now() + CHALLENGE_TTL_MS, consumed: 0, createdAt: now(),
        });
        await emitAudit(onAudit, 'login.mfa_required', user.username || user.email);
        return {
          status: 'twoFactorRequired',
          challengeCookies: [{ name: TWO_FACTOR_COOKIE, value: challenge, options: { httpOnly: true } }],
        };
      }
      const issued = await issueSession(user, context);
      await emitAudit(onAudit, 'login.ok', user.username || user.email);
      return { status: 'ok', token: issued.token, expiresAt: issued.expiresAt };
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
  };
}

/** 管理员用户管理：权限判定、用户列表、建号、改密、封禁。 */
export function buildBetterAuthAdminUsers(deps) {
  const {
    store, now, idGen, rolePolicy, onAudit,
    writePasswordOf, revokeSessionsOf, requireAdmin,
  } = pickDeps(deps);

  return {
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
  };
}

/** 自助服务·凭据：重置密码申请/完成、登录后改密。 */
export function buildBetterAuthSelfServiceAuth(deps) {
  const {
    store, now, idGen, random, onAudit, onPasswordResetRequested,
    writePasswordOf, revokeSessionsOf, currentSession, verifyPasswordOf,
  } = pickDeps(deps);

  return {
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
  };
}

/** 自助服务·会话：列出我的会话、撤销其他会话。 */
export function buildBetterAuthSelfServiceSessions(deps) {
  const { store, now, currentSession, revokeSessionsOf } = pickDeps(deps);

  return {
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
  };
}

/** 账户管控：改角色、审批/停用、撤销指定用户会话。 */
export function buildBetterAuthAccountControl(deps) {
  const { store, now, onAudit, revokeSessionsOf, requireAdmin } = pickDeps(deps);

  return {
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
  };
}
