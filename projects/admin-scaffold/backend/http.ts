/** 后端 HTTP 路由：零外部依赖 node:http，保留旧 server.ts 的全部分发与权限守卫行为。 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import ERROR_CODES from '../contracts/error-codes.json' with { type: 'json' };
import type { ApiErrorBody, ApiOk, ErrorCode, HealthData } from '../contracts/types.d.ts';
import { dispatchApiRoute } from './routes.ts';
import type { ApiContext, JsonObject, RouteContext } from './types.d.ts';

const COOKIE = CONSTANTS.COOKIE_NAME;

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(`${JSON.stringify(body)}\n`);
}

function sendError(res: ServerResponse, status: number, code: ErrorCode, message: string): void {
  sendJson(res, status, { ok: false, error: { code, message } });
}

function tokenOf(req: IncomingMessage): string {
  const auth = req.headers.authorization ?? '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0 && part.slice(0, idx).trim() === COOKIE) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return '';
}

async function readBody(req: IncomingMessage): Promise<JsonObject | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > 1024 * 1024) return null;
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as JsonObject) : null;
  } catch { return null; }
}

export async function handleApi(req: IncomingMessage, res: ServerResponse, ctx: ApiContext): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  if (pathname !== CONSTANTS.API_PREFIX && !pathname.startsWith(`${CONSTANTS.API_PREFIX}/`)) return false;
  const method = (req.method ?? 'GET').toUpperCase();
  const route = pathname.slice(CONSTANTS.API_PREFIX.length);
  const state = ctx.state;
  try {
    if (route === '/health' && method === 'GET') {
      const data = {
        status: 'ok', service: CONSTANTS.SERVICE_NAME,
        users: state.listUsers({ id: 1 }, {}).length,
        roles: state.roles().length, depts: state.depts().length,
      };
      sendJson(res, 200, { ok: true, data });
      return true;
    }
    if (route === '/auth/login' && method === 'POST') {
      const body = await readBody(req);
      if (body === null) throw new Error('请求体不是合法 JSON');
      const result = state.login(body.username as string, body.password as string);
      if (!result) {
        sendJson(res, 401, { ok: false, error: { code: ERROR_CODES.UNAUTHORIZED, message: '用户名或口令错误' } });
        return true;
      }
      res.setHeader('set-cookie', `${COOKIE}=${encodeURIComponent(result.token)}; HttpOnly; SameSite=Lax; Path=/`);
      sendJson(res, 200, { ok: true, data: result });
      return true;
    }
    const token = tokenOf(req);
    const user = state.currentUser(token);
    if (!user) {
      sendError(res, 401, ERROR_CODES.UNAUTHORIZED as ErrorCode, '未登录或会话失效');
      return true;
    }
    if (route === '/auth/me' && method === 'GET') {
      sendJson(res, 200, { ok: true, data: { user } });
      return true;
    }
    if (route === '/auth/logout' && method === 'POST') {
      state.logout(token);
      res.setHeader('set-cookie', `${COOKIE}=; Path=/; Max-Age=0`);
      sendJson(res, 200, { ok: true, data: { ok: true } });
      return true;
    }
    if (route === '/nav' && method === 'GET') {
      sendJson(res, 200, { ok: true, data: { nav: state.visibleNav(user), perms: state.permissionsOf(user) } });
      return true;
    }
    if (route === '/dashboard' && method === 'GET') {
      sendJson(res, 200, { ok: true, data: state.dashboard(user) });
      return true;
    }

    const methodNotAllowed = () => sendError(res, 405, ERROR_CODES.METHOD_NOT_ALLOWED as ErrorCode, '请求方法不被允许');
    const json = (_res: ServerResponse, code: number, body: unknown): void => {
      const payload = body as { ok?: unknown; error?: string } | null | undefined;
      if (payload && payload.ok === false) sendError(res, code === 403 ? 403 : 400, ERROR_CODES.FORBIDDEN as ErrorCode, payload.error ?? '操作失败');
      else sendJson(res, 200, { ok: true, data: body });
    };
    const need = (perm: string): boolean => {
      if (!state.can(user, perm)) {
        sendError(res, 403, ERROR_CODES.FORBIDDEN as ErrorCode, `无权访问（缺 ${perm}）`);
        return false;
      }
      return true;
    };
    const write = (fn: () => unknown): void => {
      try { sendJson(res, 200, { ok: true, data: fn() }); }
      catch (e) { sendError(res, 400, ERROR_CODES.VALIDATION_FAILED as ErrorCode, e instanceof Error ? e.message : String(e)); }
    };

    const seg = route.split('/').filter(Boolean);
    let body: JsonObject = {};
    if (method === 'POST' || method === 'PUT' || method === 'DELETE') {
      const parsedBody = await readBody(req);
      if (parsedBody === null) {
        sendError(res, 400, ERROR_CODES.BAD_JSON as ErrorCode, '请求体不是合法 JSON');
        return true;
      }
      body = parsedBody;
    }
    const q: Record<string, string> = Object.fromEntries(url.searchParams.entries());
    const routeCtx: RouteContext = { res, state, user, body, q, query: url.searchParams, method, seg, json, need, write, methodNotAllowed };
    if (dispatchApiRoute(routeCtx)) return true;
    sendError(res, 404, ERROR_CODES.NOT_FOUND as ErrorCode, '未知接口');
    return true;
  } catch (error) {
    sendError(res, 400, ERROR_CODES.VALIDATION_FAILED as ErrorCode, error instanceof Error ? error.message : '操作失败');
    return true;
  }
}
