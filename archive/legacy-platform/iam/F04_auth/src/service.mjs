/**
 * F04 认证 · AuthService 适配包装（核心窄接口，给业务/AI 令牌通道用）。
 * 接口面见 contracts/D08_port/contracts/auth.md：
 *   login({ email, password }): Promise<Session | null>
 *   resolveSession(token): Promise<{ userId } | null>
 *   logout(token): Promise<void>
 *   can(userId, permission): Promise<boolean>
 * 不抛错表达"登录失败/无会话"：一律 null。
 */
import { buildSessionCookie, extractSessionToken } from './policy.mjs';

/**
 * @param {any} adapter AuthFacade 适配器（需实现 login/resolveSession/logout/can）
 */
export function createAuthService(adapter) {
  return {
    async login(credentials) {
      const account = credentials && typeof credentials === 'object' ? credentials.email ?? credentials.account : undefined;
      const password = credentials && typeof credentials === 'object' ? credentials.password : undefined;
      if (typeof account !== 'string' || typeof password !== 'string') return null;
      try {
        const result = await adapter.login(account, password, { ip: credentials?.ip });
        if (!result || result.status !== 'ok' || !result.token) return null;
        const session = await adapter.resolveSession(buildSessionCookie(result.token));
        if (!session || !session.userId) return null;
        return { userId: session.userId, token: result.token, expiresAt: result.expiresAt };
      } catch {
        return null;
      }
    },

    async resolveSession(token) {
      if (typeof token !== 'string' || !token) return null;
      try {
        const cookie = token.includes('=') ? token : buildSessionCookie(token);
        const session = await adapter.resolveSession(cookie);
        return session ? { userId: session.userId } : null;
      } catch {
        return null;
      }
    },

    async logout(token) {
      if (typeof token !== 'string' || !token) return;
      const raw = extractSessionToken(token);
      if (!raw) return;
      try {
        await adapter.logout(raw);
      } catch {
        /* 登出失败不打断调用方 */
      }
    },

    async can(userId, permission) {
      try {
        if (typeof adapter.can !== 'function') return false;
        return (await adapter.can(userId, permission)) === true;
      } catch {
        return false;
      }
    },
  };
}
