/** 后端 HTTP 路由：零外部依赖 node:http，统一契约错误码与认证守卫。 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import ERROR_CODES from '../contracts/error-codes.json' with { type: 'json' };
import loginSchema from '../contracts/login.schema.json' with { type: 'json' };
import type { ApiErrorBody, ApiOk, ErrorCode, HealthData, LoginData, SessionData } from '../contracts/types.d.ts';
import { AppError, badJson, methodNotAllowed, notFound, unauthorized, validationFailed } from './errors.ts';
import * as service from './service.ts';
import type { ApiContext } from './types.d.ts';
import { validateBody } from './validation.ts';

function sendJson(res: ServerResponse, status: number, body: ApiOk<unknown> | ApiErrorBody): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(`${JSON.stringify(body)}\n`);
}

function sendError(res: ServerResponse, status: number, code: ErrorCode, message: string): void {
  sendJson(res, status, { ok: false, error: { code, message } });
}

function readCookie(req: IncomingMessage, name: string): string {
  const raw = req.headers.cookie ?? '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    if (part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return '';
}

async function readJsonBody(req: IncomingMessage, required = true): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > 1024 * 1024) throw validationFailed('请求体过大');
    chunks.push(buf);
  }
  if (chunks.length === 0) {
    if (required) throw badJson();
    return {};
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw badJson();
  }
}

interface Route {
  method: 'GET' | 'POST';
  access: 'public' | 'view' | 'write';
  run(ctx: ApiContext, req: IncomingMessage, res: ServerResponse, sid: string, query: URLSearchParams, body: unknown): Promise<void>;
}

const routes: Record<string, Route> = {
  [CONSTANTS.HEALTH_PATH]: {
    method: 'GET',
    access: 'public',
    async run(ctx, _req, res) {
      const data: HealthData = {
        status: 'ok',
        service: ctx.serviceName,
        backend: ctx.backend,
        products: (await ctx.store.listProducts()).length,
        orders: (await ctx.store.listOrders()).length,
      };
      sendJson(res, 200, { ok: true, data });
    },
  },
  [CONSTANTS.LOGIN_PATH]: {
    method: 'POST',
    access: 'public',
    async run(ctx, _req, res, _sid, _query, body) {
      const problem = validateBody(loginSchema, body);
      if (problem) throw validationFailed(problem);
      const { username, password } = body as { username: string; password: string };
      const session = ctx.auth.login(username.trim(), password);
      if (!session) throw unauthorized('用户名或密码错误');
      res.setHeader('set-cookie', `${CONSTANTS.COOKIE_NAME}=${encodeURIComponent(session.sid)}; HttpOnly; SameSite=Lax; Path=/`);
      const data: LoginData = { user: session.user, csrf: session.csrf };
      sendJson(res, 200, { ok: true, data });
    },
  },
  [CONSTANTS.LOGOUT_PATH]: {
    method: 'POST',
    access: 'view',
    async run(ctx, _req, res, sid) {
      ctx.auth.logout(sid);
      res.setHeader('set-cookie', `${CONSTANTS.COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
      sendJson(res, 200, { ok: true, data: { message: '已退出登录' } });
    },
  },
  [CONSTANTS.SESSION_PATH]: {
    method: 'GET',
    access: 'view',
    async run(ctx, _req, res, sid) {
      const data: SessionData = { user: ctx.auth.resolve(sid), csrf: ctx.auth.csrfOf(sid) };
      sendJson(res, 200, { ok: true, data });
    },
  },
  [CONSTANTS.PRODUCTS_LIST_PATH]: {
    method: 'GET',
    access: 'view',
    async run(ctx, _req, res, _sid, query) {
      sendJson(res, 200, { ok: true, data: { rows: await service.listProducts(ctx.store, query) } });
    },
  },
  [CONSTANTS.PRODUCTS_SAVE_PATH]: {
    method: 'POST',
    access: 'write',
    async run(ctx, _req, res, _sid, _query, body) {
      sendJson(res, 200, { ok: true, data: await service.saveProduct(ctx.store, body) });
    },
  },
  [CONSTANTS.PRODUCTS_REMOVE_PATH]: {
    method: 'POST',
    access: 'write',
    async run(ctx, _req, res, _sid, _query, body) {
      sendJson(res, 200, { ok: true, data: await service.removeProduct(ctx.store, body) });
    },
  },
  [CONSTANTS.ORDERS_LIST_PATH]: {
    method: 'GET',
    access: 'view',
    async run(ctx, _req, res, _sid, query) {
      sendJson(res, 200, { ok: true, data: { rows: await service.listOrders(ctx.store, query) } });
    },
  },
  [CONSTANTS.ORDERS_SAVE_PATH]: {
    method: 'POST',
    access: 'write',
    async run(ctx, _req, res, _sid, _query, body) {
      sendJson(res, 200, { ok: true, data: await service.saveOrder(ctx.store, body) });
    },
  },
  [CONSTANTS.ORDERS_STATUS_PATH]: {
    method: 'POST',
    access: 'write',
    async run(ctx, _req, res, _sid, _query, body) {
      sendJson(res, 200, { ok: true, data: await service.updateOrderStatus(ctx.store, body) });
    },
  },
  [CONSTANTS.ORDERS_REMOVE_PATH]: {
    method: 'POST',
    access: 'write',
    async run(ctx, _req, res, _sid, _query, body) {
      sendJson(res, 200, { ok: true, data: await service.removeOrder(ctx.store, body) });
    },
  },
};

export async function handleApi(req: IncomingMessage, res: ServerResponse, ctx: ApiContext): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  if (pathname !== CONSTANTS.API_PREFIX && !pathname.startsWith(`${CONSTANTS.API_PREFIX}/`)) return false;

  try {
    const route = routes[pathname];
    if (!route) throw notFound(`未知接口：${pathname}`);
    const method = (req.method ?? 'GET').toUpperCase();
    if (method !== route.method) throw methodNotAllowed();
    const sid = readCookie(req, CONSTANTS.COOKIE_NAME);
    if (route.access === 'write') ctx.auth.requireWrite(sid, req.headers['x-csrf-token'] as string | undefined);
    else if (route.access === 'view') ctx.auth.requireView(sid);
    const body = route.method === 'POST' ? await readJsonBody(req, pathname !== CONSTANTS.LOGOUT_PATH) : undefined;
    await route.run(ctx, req, res, sid, url.searchParams, body);
    return true;
  } catch (error) {
    if (error instanceof AppError) sendError(res, error.status, error.code, error.message);
    else sendError(res, 500, ERROR_CODES.INTERNAL_ERROR as ErrorCode, '服务内部错误');
    return true;
  }
}
