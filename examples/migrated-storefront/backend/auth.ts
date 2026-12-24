/** 项目自带简单认证守卫：本地演示账号、内存会话与 CSRF 令牌，不依赖平台身份系统。 */
import { randomUUID } from 'node:crypto';
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import type { UserInfo, UserRole } from '../contracts/types.d.ts';
import { forbidden, unauthorized } from './errors.ts';
import type { AuthGuard } from './types.d.ts';

interface Session {
  user: UserInfo;
  csrf: string;
}

interface DemoUser {
  password: string;
  role: UserRole;
  name: string;
}

export function createAuth(): AuthGuard {
  const sessions = new Map<string, Session>();
  const users = CONSTANTS.DEMO_USERS as Record<string, DemoUser>;

  const lookup = (sid: string): Session | null => {
    if (!sid) return null;
    return sessions.get(sid) ?? null;
  };

  return {
    login(username: string, password: string) {
      const account = users[username];
      if (!account || account.password !== password) return null;
      const user: UserInfo = { username, name: account.name, role: account.role };
      const csrf = randomUUID();
      const sid = randomUUID();
      sessions.set(sid, { user, csrf });
      return { user, csrf, sid };
    },
    logout(sid: string): void {
      sessions.delete(sid);
    },
    resolve(sid: string): UserInfo | null {
      return lookup(sid)?.user ?? null;
    },
    csrfOf(sid: string): string | null {
      return lookup(sid)?.csrf ?? null;
    },
    requireView(sid: string): UserInfo {
      const session = lookup(sid);
      if (!session) throw unauthorized();
      return session.user;
    },
    requireWrite(sid: string, csrf: string | undefined): UserInfo {
      const session = lookup(sid);
      if (!session) throw unauthorized();
      if (session.user.role !== 'admin') throw forbidden();
      if (!csrf || csrf !== session.csrf) throw forbidden('CSRF 令牌无效');
      return session.user;
    },
  };
}
