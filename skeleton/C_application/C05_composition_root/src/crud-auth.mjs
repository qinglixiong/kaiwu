/**
 * C05 装配根 · 会话身份桥（S27）：F04 AuthService ↔ C05 resolveActor / policy。
 * 支持 Authorization: Bearer <token> 与 Cookie（better-auth.session_token）两种携带方式；
 * 不在本文件存密码、不绕过 F04 会话校验；用户扩展信息（部门/数据范围/权限）由 userLoader 注入。
 */
import { AUTH_COOKIE, readCookie, extractSessionToken } from '#f04';

function unwrapAuth(authService) {
  const svc = authService?.service ?? authService;
  if (!svc || typeof svc.resolveSession !== 'function') throw new TypeError('需要 F04 AuthService（resolveSession）');
  return svc;
}

/** 从请求头提取会话凭据（Bearer 优先，其次 Cookie）。 */
export function sessionTokenFromRequest(req) {
  const headers = req?.headers ?? {};
  const auth = headers.authorization ?? headers.Authorization;
  if (typeof auth === 'string') {
    const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
    if (m && m[1].trim()) return m[1].trim();
  }
  const cookie = headers.cookie ?? headers.Cookie;
  if (typeof cookie === 'string' && cookie) {
    const token = readCookie(cookie, AUTH_COOKIE) ?? extractSessionToken(cookie);
    if (token) return token;
  }
  return null;
}

/**
 * 由 F04 会话解析 CrudApplication 的 resolveActor。
 * @param {{authService: object, userLoader?: (userId: string, req: object) => object|string|null|Promise<object|string|null>}} options
 */
export function createSessionActorResolver({ authService, userLoader } = {}) {
  const svc = unwrapAuth(authService);
  if (typeof userLoader !== 'function') throw new TypeError('createSessionActorResolver 需要 userLoader(userId, req)');
  return async function resolveActor(req) {
    const token = sessionTokenFromRequest(req);
    if (!token) return null;
    let session;
    try { session = await svc.resolveSession(token); } catch { return null; }
    if (!session || !session.userId) return null;
    const loaded = await userLoader(session.userId, req);
    if (loaded === null || loaded === undefined) return null;
    if (typeof loaded === 'string') return { id: loaded };
    if (typeof loaded !== 'object') return null;
    return { ...loaded, id: loaded.id ?? session.userId };
  };
}

/**
 * 让 C01 policy.can 复用 F04 账户角色权限（若 actor 自带 perms 则先按 perms 判定；否则问 authService.can）。
 * policy.scope 默认：actor.allScope===true → 全量；否则本人 + actor.deptIds（缺省空）——安全失败关闭。
 */
export function createAuthPolicy({ authService, scope, userLoader } = {}) {
  const svc = unwrapAuth(authService);
  if (scope !== undefined && typeof scope !== 'function') throw new TypeError('scope 必须是函数');
  return Object.freeze({
    async can(user, permission) {
      if (!user || !user.id) return false;
      if (Array.isArray(user.perms) && (user.perms.includes('*') || user.perms.includes(permission))) return true;
      if (typeof user.perms === 'object' && user.perms !== null && typeof user.perms.has === 'function' && user.perms.has(permission)) return true;
      if (typeof user.perms === 'string') {
        const list = user.perms.split(',').map((s) => s.trim()).filter(Boolean);
        if (list.includes('*') || list.includes(permission)) return true;
      }
      try { return (await svc.can(user.id, permission)) === true; } catch { return false; }
    },
    async scope(user) {
      if (scope) return scope(user);
      return {
        allScope: user?.allScope === true,
        userId: user?.id ?? null,
        deptIds: Array.isArray(user?.deptIds) ? user.deptIds : [],
      };
    },
  });
}
