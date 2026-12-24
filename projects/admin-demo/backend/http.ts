/** 后端 HTTP 路由：零外部依赖 node:http，保留 single/split 入口形态与 RBAC 后端强制校验。 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import ERROR_CODES from '../contracts/error-codes.json' with { type: 'json' };
import type { ApiErrorBody, ApiOk, ErrorCode, HealthData, LoginData, NavData, RolesData, UsersData } from '../contracts/types.d.ts';
import { AppError, badJson, forbidden, methodNotAllowed, notFound, unauthorized } from './errors.ts';
import { validateSchema } from './validation.ts';
import type { ApiContext } from './types.d.ts';

function sendJson(res: ServerResponse, status: number, body: ApiOk<unknown> | ApiErrorBody): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(`${JSON.stringify(body)}\n`);
}

function sendError(res: ServerResponse, status: number, code: ErrorCode, message: string): void {
  sendJson(res, status, { ok: false, error: { code, message } });
}

export function tokenOf(req: IncomingMessage): string {
  const auth = req.headers.authorization ?? '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0 && part.slice(0, idx).trim() === CONSTANTS.COOKIE_NAME) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return '';
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > 1024 * 1024) throw new AppError(413, ERROR_CODES.VALIDATION_FAILED as ErrorCode, '请求体过大');
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw badJson();
    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw badJson();
  }
}

const loginSchema = { required: ['username', 'password'], properties: { username: { type: 'string', minLength: 1 }, password: { type: 'string', minLength: 1 } } };

export async function handleApi(req: IncomingMessage, res: ServerResponse, ctx: ApiContext): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  const adminPrefix = ctx.entryMode === 'split' ? CONSTANTS.ADMIN_API_PREFIX : CONSTANTS.API_PREFIX;
  if (pathname !== adminPrefix && !pathname.startsWith(`${adminPrefix}/`) && !pathname.startsWith(`${CONSTANTS.APP_API_PREFIX}/`)) return false;
  const method = (req.method ?? 'GET').toUpperCase();

  try {
    if (pathname.startsWith(`${CONSTANTS.APP_API_PREFIX}/`)) {
      const token = tokenOf(req);
      const user = ctx.state.currentUser(token);
      if (!user) throw unauthorized();
      sendJson(res, 200, { ok: true, data: { message: '前台接口（演示）', user: user.username } });
      return true;
    }

    const route = pathname.slice(adminPrefix.length);
    if (route === '/health' && method === 'GET') {
      const data: HealthData = {
        status: 'ok',
        service: ctx.serviceName,
        entryMode: ctx.entryMode,
        users: ctx.state.listUsers().length,
        sessions: ctx.state.sessions.size,
      };
      sendJson(res, 200, { ok: true, data });
      return true;
    }
    if (route === '/auth/login' && method === 'POST') {
      const body = await readJsonBody(req);
      const problem = validateSchema(loginSchema, body);
      if (problem.message) throw new AppError(422, ERROR_CODES.VALIDATION_FAILED as ErrorCode, problem.message);
      const result = ctx.state.login(body.username, body.password);
      if (!result) throw unauthorized('用户名或口令错误');
      res.setHeader('set-cookie', `${CONSTANTS.COOKIE_NAME}=${encodeURIComponent(result.token)}; HttpOnly; SameSite=Lax; Path=/`);
      sendJson(res, 200, { ok: true, data: result as LoginData });
      return true;
    }

    const token = tokenOf(req);
    const user = ctx.state.currentUser(token);
    if (!user) throw unauthorized();

    if (route === '/auth/me' && method === 'GET') {
      sendJson(res, 200, { ok: true, data: { user } });
      return true;
    }
    if (route === '/auth/logout' && method === 'POST') {
      ctx.state.logout(token);
      res.setHeader('set-cookie', `${CONSTANTS.COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
      sendJson(res, 200, { ok: true, data: { message: '已退出登录' } });
      return true;
    }
    if (route === '/nav' && method === 'GET') {
      const data: NavData = { nav: ctx.state.visibleNav(user), perms: ctx.state.permissionsOf(user) };
      sendJson(res, 200, { ok: true, data });
      return true;
    }
    if (route === '/users' && method === 'GET') {
      if (!ctx.state.can(user, 'user:read')) throw forbidden('无权查看用户');
      sendJson(res, 200, { ok: true, data: { users: ctx.state.listUsers() } as UsersData });
      return true;
    }
    if (route === '/users' && method === 'POST') {
      if (!ctx.state.can(user, 'user:write')) throw forbidden('无权新建用户');
      const body = await readJsonBody(req);
      const created = await ctx.state.addUser(body);
      sendJson(res, 201, { ok: true, data: { user: created } });
      return true;
    }
    if (route === '/users/role' && method === 'POST') {
      if (!ctx.state.can(user, 'user:write')) throw forbidden('无权改角色');
      const body = await readJsonBody(req);
      const updated = await ctx.state.setUserRole(body.username, body.role);
      sendJson(res, 200, { ok: true, data: { user: updated } });
      return true;
    }
    if (route === '/roles' && method === 'GET') {
      sendJson(res, 200, { ok: true, data: { roles: ctx.state.roles() } as RolesData });
      return true;
    }
    if (route.startsWith('/users/') && method === 'DELETE') {
      if (!ctx.state.can(user, 'user:write')) throw forbidden('无权删除用户');
      const ok = await ctx.state.removeUser(decodeURIComponent(route.slice('/users/'.length)));
      if (!ok) throw notFound('用户不存在');
      sendJson(res, 200, { ok: true, data: { message: '用户已删除' } });
      return true;
    }
    if (method !== 'GET' && method !== 'POST' && method !== 'DELETE') throw methodNotAllowed();
    throw notFound(`未知接口：${pathname}`);
  } catch (error) {
    if (error instanceof AppError) sendError(res, error.status, error.code, error.message);
    else sendError(res, 500, ERROR_CODES.INTERNAL_ERROR as ErrorCode, '服务内部错误');
    return true;
  }
}
