/** 后端 HTTP 路由：零外部依赖 node:http，契约驱动资源与业务动作分发。 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import ERROR_CODES from '../contracts/error-codes.json' with { type: 'json' };
import type { ApiErrorBody, ApiOk, ErrorCode, HealthData } from '../contracts/types.d.ts';
import { AppError, badJson, notFound, unauthorized, validationFailed } from './errors.ts';
import type { CrudService } from './service.ts';

function sendJson(res: ServerResponse, status: number, body: ApiOk<unknown> | ApiErrorBody): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(`${JSON.stringify(body)}\n`);
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > 1024 * 1024) throw validationFailed('请求体过大');
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw badJson();
    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw badJson();
  }
}

export async function handleApi(req: IncomingMessage, res: ServerResponse, ctx: { service: CrudService }): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const pathname = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname;
  if (pathname !== CONSTANTS.API_PREFIX && !pathname.startsWith(`${CONSTANTS.API_PREFIX}/`)) return false;
  const method = (req.method ?? 'GET').toUpperCase();
  const route = pathname.slice(CONSTANTS.API_PREFIX.length);
  const service = ctx.service;
  const tenant = String(req.headers['x-tenant'] ?? CONSTANTS.DEFAULT_TENANT);
  const idempotencyKey = req.headers['x-idempotency-key'] as string | undefined;

  try {
    if (route === '/health' && method === 'GET') {
      const data: HealthData = {
        status: 'ok', service: CONSTANTS.SERVICE_NAME,
        contracts: service.RESOURCES.length,
        tenants: ['t1', 't2'],
        events: service.state.outbox.length,
      };
      sendJson(res, 200, { ok: true, data });
      return true;
    }
    if (route === '/login' && method === 'POST') {
      const body = await readJsonBody(req);
      const result = service.login(body.username, body.password, tenant);
      if (!result) throw unauthorized('用户名或口令错误');
      res.setHeader('set-cookie', `${CONSTANTS.COOKIE_NAME}=${encodeURIComponent(result.token)}; HttpOnly; SameSite=Lax; Path=/`);
      sendJson(res, 200, { ok: true, data: result });
      return true;
    }
    const actor = service.actorOf(req);
    if (route === '/session' && method === 'GET') {
      sendJson(res, 200, { ok: true, data: { user: actor, tenant } });
      return true;
    }
    if (route === '/logout' && method === 'POST') {
      const token = (req.headers.authorization ?? '').startsWith('Bearer ') ? String(req.headers.authorization).slice(7).trim() : '';
      service.logout(token);
      sendJson(res, 200, { ok: true, data: { message: '已退出登录' } });
      return true;
    }
    if (route === '/contracts' && method === 'GET') {
      sendJson(res, 200, { ok: true, data: { contracts: service.RESOURCES } });
      return true;
    }
    if (route === '/modules' && method === 'GET') {
      sendJson(res, 200, { ok: true, data: service.modulesDigest() });
      return true;
    }
    if (route === '/i18n' && method === 'GET') {
      sendJson(res, 200, { ok: true, data: { locale: 'zh-CN', 'field.orders.remark': '备注', 'field.customers.name': '客户名' } });
      return true;
    }
    if (route === '/reports/orderByStatus' && method === 'GET') {
      sendJson(res, 200, { ok: true, data: service.report(actor, tenant, 'orderByStatus') });
      return true;
    }
    if (route === '/approvals' && method === 'POST') {
      const body = await readJsonBody(req);
      sendJson(res, 200, { ok: true, data: service.approvals(actor, tenant, body) });
      return true;
    }
    if (route === '/use-cases/createOrderWithItems' && method === 'POST') {
      const body = await readJsonBody(req);
      sendJson(res, 200, { ok: true, data: service.createOrderWithItems(actor, tenant, body, idempotencyKey) });
      return true;
    }
    if (route === '/use-cases/cancelOrderWithStock' && method === 'POST') {
      const body = await readJsonBody(req);
      sendJson(res, 200, { ok: true, data: service.cancelOrderWithStock(actor, tenant, String(body.id ?? '')) });
      return true;
    }
    if (route === '/outbox' && method === 'GET') {
      sendJson(res, 200, { ok: true, data: { rows: service.state.outbox, automation: { notifications: service.state.notifications, inbox: service.state.inbox, webhooks: service.state.webhooks } } });
      return true;
    }

    const seg = route.split('/').filter(Boolean);
    const resource = seg[0] ?? '';
    if (!service.CONTRACT_BY_NAME[resource]) throw notFound(`未知接口：${pathname}`);
    const body = method === 'POST' || method === 'PUT' ? await readJsonBody(req) : {};
    const query = Object.fromEntries(url.searchParams.entries());
    const verb = seg[1] ?? (method === 'GET' ? 'list' : 'add');
    let data: unknown;
    if (verb === 'list' && method === 'GET') data = service.list(resource, actor, tenant, { ...query, ...body });
    else if (verb === 'info' && method === 'GET') data = service.info(resource, actor, tenant, String(query.id ?? body.id ?? ''));
    else if (verb === 'add' && method === 'POST') data = service.add(resource, actor, tenant, body);
    else if (verb === 'update' && (method === 'POST' || method === 'PUT')) data = service.update(resource, actor, tenant, String(body.id ?? ''), body);
    else if (verb === 'remove' && (method === 'POST' || method === 'DELETE')) data = service.remove(resource, actor, tenant, String(body.id ?? query.id ?? ''));
    else if (verb === 'restore' && method === 'POST') data = service.restore(resource, actor, tenant, String(body.id ?? ''));
    else if (['submit', 'pay', 'cancel'].includes(verb) && method === 'POST') data = service.workflow(verb, actor, tenant, body);
    else throw notFound(`未知资源动作：${resource}/${verb}`);
    sendJson(res, 200, { ok: true, data });
    return true;
  } catch (error) {
    if (error instanceof AppError) {
      sendJson(res, error.status, { ok: false, error: { code: error.code, message: error.message, ...(error.fields ? { fields: error.fields } : {}) } });
    } else {
      sendJson(res, 500, { ok: false, error: { code: ERROR_CODES.INTERNAL_ERROR as ErrorCode, message: '服务内部错误' } });
    }
    return true;
  }
}
