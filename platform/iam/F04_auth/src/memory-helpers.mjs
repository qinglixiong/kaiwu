/**
 * F04 认证 · 内存假面适配器方法组（由 memory.mjs 工厂装配）。
 * 每个 builder 接收工厂闭包依赖 deps，返回一组适配器方法；
 * 方法体与原内联实现逐行一致，仅把闭包自由变量改为 deps 解构，行为不变。
 */
import { sha256Hex } from '#f07';
import {
  AUTH_LIMITS, assertPasswordPolicy, splitAccount, normalizeIdentifier,
  toAccountView, toAuthSession, emitAudit,
} from './policy.mjs';

const DEP_KEYS = [
  'users', 'sessions', 'resets', 'now', 'idGen', 'random', 'passwordHasher',
  'rolePolicy', 'lockout', 'onAudit', 'onPasswordResetRequested',
  'findUserByIdentifier', 'findUserById', 'revokeSessionsOf', 'revokeResetsOf',
  'tokenFrom', 'currentSession', 'requireAdmin',
];

function pickDeps(deps) {
  const out = {};
  for (const key of DEP_KEYS) out[key] = deps[key];
  return out;
}

/** 核心门面：初始化管理员、登录、会话解析、登出。 */
export function buildMemoryAuthCore(deps) {
  const {
    users, sessions, now, idGen, random, passwordHasher, lockout, onAudit,
    findUserByIdentifier, tokenFrom, currentSession,
  } = pickDeps(deps);

  return {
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
  };
}

/** 管理员用户管理：权限判定、用户列表、建号、改密、封禁。 */
export function buildMemoryAdminUsers(deps) {
  const {
    users, now, idGen, passwordHasher, rolePolicy, onAudit,
    findUserByIdentifier, findUserById, revokeSessionsOf, requireAdmin,
  } = pickDeps(deps);

  return {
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
}

/** 自助服务·凭据：重置密码申请/完成、登录后改密。 */
export function buildMemorySelfServiceAuth(deps) {
  const {
    users, resets, now, random, passwordHasher, onAudit, onPasswordResetRequested,
    findUserByIdentifier, revokeResetsOf, revokeSessionsOf, currentSession,
  } = pickDeps(deps);

  return {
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
  };
}

/** 自助服务·会话：列出我的会话、撤销其他会话。 */
export function buildMemorySelfServiceSessions(deps) {
  const { sessions, now, currentSession, tokenFrom, revokeSessionsOf } = pickDeps(deps);

  return {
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
}

/** 账户管控：改角色、审批/停用、撤销指定用户会话。 */
export function buildMemoryAccountControl(deps) {
  const { users, onAudit, findUserById, revokeSessionsOf, requireAdmin } = pickDeps(deps);

  return {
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
