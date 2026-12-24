/** 后端 HTTP 路由：零外部依赖 node:http，保留旧 server.mjs 的全部分发与权限守卫行为。 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import ERROR_CODES from '../contracts/error-codes.json' with { type: 'json' };
import type { ApiErrorBody, ApiOk, ErrorCode, HealthData } from '../contracts/types.d.ts';
import { dispatchApiRoute } from './routes.ts';
import type { ApiContext } from './types.d.ts';

const COOKIE = CONSTANTS.COOKIE_NAME;

function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(`${JSON.stringify(body)}\n`);
}

function sendError(res, status, code, message) {
  sendJson(res, status, { ok: false, error: { code, message } });
}

function tokenOf(req) {
  const auth = req.headers.authorization ?? '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0 && part.slice(0, idx).trim() === COOKIE) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return '';
}

async function readBody(req) {
  const chunks = [];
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
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch { return null; }
}

export async function handleApi(req, res, ctx) {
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
      const result = state.login(body.username, body.password);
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
    const json = (_res, code, body) => {
      if (body && body.ok === false) sendError(res, code === 403 ? 403 : 400, ERROR_CODES.FORBIDDEN as ErrorCode, body.error ?? '操作失败');
      else sendJson(res, 200, { ok: true, data: body });
    };
    const need = (perm) => {
      if (!state.can(user, perm)) {
        sendError(res, 403, ERROR_CODES.FORBIDDEN as ErrorCode, `无权访问（缺 ${perm}）`);
        return false;
      }
      return true;
    };
    const write = (fn) => {
      try { sendJson(res, 200, { ok: true, data: fn() }); }
      catch (e) { sendError(res, 400, ERROR_CODES.VALIDATION_FAILED as ErrorCode, e.message); }
    };

    const seg = route.split('/').filter(Boolean);
    let body = {};
    if (method === 'POST' || method === 'PUT' || method === 'DELETE') {
      body = await readBody(req);
      if (body === null) {
        sendError(res, 400, ERROR_CODES.BAD_JSON as ErrorCode, '请求体不是合法 JSON');
        return true;
      }
    }
    const q = Object.fromEntries(url.searchParams.entries());
    const routeCtx = { res, state, user, body, q, query: url.searchParams, method, seg, json, need, write, methodNotAllowed };
    if (dispatchApiRoute(routeCtx)) return true;
    sendError(res, 404, ERROR_CODES.NOT_FOUND as ErrorCode, '未知接口');
    return true;
  } catch (error) {
    sendError(res, 400, ERROR_CODES.VALIDATION_FAILED as ErrorCode, error?.message ?? '操作失败');
    return true;
  }
}
