/** 后端 HTTP 路由：零外部依赖 node:http，提供会话、动作分发与健康检查。 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import ERROR_CODES from '../contracts/error-codes.json' with { type: 'json' };
import type { ApiErrorBody, ApiOk, ErrorCode, HealthData } from '../contracts/types.d.ts';

function sendJson(res: ServerResponse, status: number, body: ApiOk<unknown> | ApiErrorBody): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(`${JSON.stringify(body)}\n`);
}

function tokenOf(req: IncomingMessage): string {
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
    if (size > 1024 * 1024) throw new Error('请求体过大');
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('bad json');
    return parsed as Record<string, unknown>;
  } catch { throw new Error('请求体不是合法 JSON'); }
}

/** 动作抛出的错误统一带 status/code；其余异常按 400 + 默认校验错误码处理。 */
interface ActionErrorShape {
  status?: number | undefined;
  code?: string | undefined;
  message?: string | undefined;
}

function toErrorShape(error: unknown): ActionErrorShape {
  if (error instanceof Error) {
    const extra = error as Error & { status?: number; code?: string };
    return { status: extra.status, code: extra.code, message: extra.message };
  }
  return {};
}

export async function handleApi(req: IncomingMessage, res: ServerResponse, ctx: { service: import('./service.ts').CockpitService }): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  if (pathname !== CONSTANTS.API_PREFIX && !pathname.startsWith(`${CONSTANTS.API_PREFIX}/`)) return false;
  const method = (req.method ?? 'GET').toUpperCase();
  const route = pathname.slice(CONSTANTS.API_PREFIX.length);
  const service = ctx.service;
  try {
    if (route === '/health' && method === 'GET') {
      const data: HealthData = {
        status: 'ok', service: CONSTANTS.SERVICE_NAME,
        projects: service.db.projects.length,
        ledger: service.db.ledger.length,
        audit: service.db.audit.length,
      };
      sendJson(res, 200, { ok: true, data });
      return true;
    }
    if (route === '/login' && method === 'POST') {
      const body = await readJsonBody(req);
      const result = service.login(body.username, body.password);
      if (!result) {
        sendJson(res, 401, { ok: false, error: { code: ERROR_CODES.UNAUTHORIZED as ErrorCode, message: '用户名或口令错误' } });
        return true;
      }
      res.setHeader('set-cookie', `${CONSTANTS.COOKIE_NAME}=${encodeURIComponent(result.token)}; HttpOnly; SameSite=Lax; Path=/`);
      sendJson(res, 200, { ok: true, data: result });
      return true;
    }
    const token = tokenOf(req);
    const user = service.currentUser(token);
    if (!user) {
      sendJson(res, 401, { ok: false, error: { code: ERROR_CODES.UNAUTHORIZED as ErrorCode, message: '未登录或会话失效' } });
      return true;
    }
    if (route === '/session' && method === 'GET') {
      sendJson(res, 200, { ok: true, data: { user } });
      return true;
    }
    if (route === '/logout' && method === 'POST') {
      service.logout(token);
      res.setHeader('set-cookie', `${CONSTANTS.COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
      sendJson(res, 200, { ok: true, data: { message: '已退出登录' } });
      return true;
    }
    if (route === '/nav' && method === 'GET') {
      const perms = service.db.roles.find((r) => r.id === user.role)?.permissions ?? [];
      sendJson(res, 200, { ok: true, data: { user, perms } });
      return true;
    }
    const action = route.slice(1);
    const handler = service.actionOf(action);
    if (!handler) {
      sendJson(res, 404, { ok: false, error: { code: ERROR_CODES.NOT_FOUND as ErrorCode, message: `未知动作：${action}` } });
      return true;
    }
    if (method !== 'GET' && method !== 'POST') {
      sendJson(res, 405, { ok: false, error: { code: ERROR_CODES.METHOD_NOT_ALLOWED as ErrorCode, message: '仅支持 GET/POST' } });
      return true;
    }
    const body = method === 'POST' ? await readJsonBody(req) : Object.fromEntries(url.searchParams.entries());
    const result = handler(body, user);
    sendJson(res, 200, { ok: true, data: result });
    return true;
  } catch (error) {
    const shape = toErrorShape(error);
    const status = shape.status ?? 400;
    const code = (shape.code && shape.code in ERROR_CODES ? shape.code : ERROR_CODES.VALIDATION_FAILED) as ErrorCode;
    sendJson(res, status, { ok: false, error: { code, message: shape.message ?? '操作失败' } });
    return true;
  }
}
