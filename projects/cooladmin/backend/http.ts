/** 后端 HTTP 入口：/api/health + cool-admin 原生 /admin-api/* 路由分发（零外部依赖）。 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomBytes } from 'node:crypto';
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import { USERS, permissionViewOf, snapshot } from './data.ts';
import { json, ok, fail, readBody, sessions, captchas } from './server-shared.ts';
import { dispatchSystemRoutes } from './routes-system.ts';
import { dispatchBusinessRoutes } from './routes-business.ts';
import type { AdminUser, RouteContext } from './types.d.ts';

function authUser(req: IncomingMessage): AdminUser | null {
  const h = req.headers.authorization ?? '';
  const token = h.startsWith('Bearer ') ? h.slice(7).trim() : null;
  if (!token) return null;
  const id = sessions.get(token);
  return id ? (USERS.find((u) => u.id === id) ?? null) : null;
}

export async function handleApi(req: IncomingMessage, res: ServerResponse, ctx: { serviceName: string; persist?: () => void }): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const p = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  if (p === CONSTANTS.HEALTH_PATH && (req.method ?? 'GET').toUpperCase() === 'GET') {
    ok(res, {
      status: 'ok', service: CONSTANTS.SERVICE_NAME,
      users: USERS.length, roles: snapshot().ROLES.length,
      sessions: sessions.size,
    });
    return true;
  }
  if (!p.startsWith(CONSTANTS.ADMIN_API_PREFIX)) return false;
  const method = (req.method ?? 'GET').toUpperCase();
  const q = Object.fromEntries(url.searchParams.entries());

  if (p === '/admin-api/base/open/captcha' && method === 'GET') {
    const id = randomBytes(8).toString('hex');
    const code = String(Math.floor(1000 + Math.random() * 9000));
    captchas.set(id, code);
    ok(res, { captchaId: id, code });
    return true;
  }
  if (p === '/admin-api/base/open/login' && method === 'POST') {
    const body = await readBody(req);
    const captchaId = String(body.captchaId ?? '');
    const expect = captchas.get(captchaId);
    if (!expect || String(body.verifyCode) !== expect) { fail(res, '验证码错误'); return true; }
    const user = USERS.find((u) => u.username === body.username && u.password === body.password);
    if (!user) { fail(res, '账号或密码错误'); return true; }
    const token = randomBytes(24).toString('hex');
    sessions.set(token, user.id);
    captchas.delete(captchaId);
    ok(res, { token, user: { id: user.id, username: user.username, nickName: user.nickName } });
    return true;
  }

  const user = authUser(req);
  if (!user) { json(res, 1001, '登录失效，请重新登录', null); return true; }
  const view = permissionViewOf(user);
  const can = (perm: string): boolean => view.isAdmin || view.perms.includes(perm);
  const guard = (perm: string): boolean => {
    if (!can(perm)) { fail(res, '无权限'); return false; }
    return true;
  };
  if (p === '/admin-api/base/open/logout' && method === 'POST') {
    const h = req.headers.authorization ?? '';
    sessions.delete(h.startsWith('Bearer ') ? h.slice(7).trim() : '');
    ok(res);
    return true;
  }
  if (p === '/admin-api/base/comm/permmenu' && method === 'GET') {
    ok(res, {
      menus: view.menuTree,
      perms: view.isAdmin ? ['*', ...view.perms] : view.perms,
      user: { id: user.id, username: user.username, name: user.name, nickName: user.nickName },
    });
    return true;
  }
  const routeCtx: RouteContext = { req, res, p, method, q, user, guard, persist: ctx.persist };
  if (await dispatchSystemRoutes(routeCtx)) return true;
  if (await dispatchBusinessRoutes(routeCtx)) return true;
  json(res, 404, 'not found', null);
  return true;
}
