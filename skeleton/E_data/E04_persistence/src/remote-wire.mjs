/**
 * B07 remote-wire 的服务端轻量实现（E04 · 测试/样板用）：把若干资源的 DataSource 挂成 REST 处理器。
 * 返回函数形状与 fetch(url, init) 兼容，可直接注入 HttpDataSource.fetchImpl 做端到端测试。
 * 路由：GET /r · GET /r/:id · PUT /r/:id · DELETE /r/:id · POST /r/{query,grouped,keys,aggregate}。
 */
import {
  aggregateSource,
  groupedQuerySource,
  queryKeysSource,
  querySource,
} from '../../E02_orm/src/query-model.mjs';

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function errorStatus(error, fallback = 400) {
  return Number.isInteger(error?.status) ? error.status : fallback;
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

/**
 * @param {Record<string, object> | ((resource: string) => object | undefined)} resources
 */
export function createResourceWireHandler(resources) {
  const lookup = typeof resources === 'function' ? resources : (name) => resources[name];

  return async function handle(input, init = {}) {
    let url;
    let method;
    let bodyText;
    if (typeof input === 'string' || input instanceof URL) {
      url = new URL(String(input));
      method = String(init.method ?? 'GET').toUpperCase();
      bodyText = init.body;
    } else {
      url = new URL(input.url);
      method = String(init.method ?? input.method ?? 'GET').toUpperCase();
      bodyText = init.body ?? (typeof input.text === 'function' ? await input.text() : undefined);
    }

    const segments = url.pathname.split('/').filter(Boolean).map((s) => decodeURIComponent(s));
    if (!segments.length) return json({ error: 'not_found' }, 404);
    const [resource, ...rest] = segments;
    const source = lookup(resource);
    if (!source) return json({ error: 'not_found' }, 404);
    const parseBody = () => {
      if (bodyText == null || bodyText === '') return {};
      return typeof bodyText === 'string' ? JSON.parse(bodyText) : bodyText;
    };

    try {
      if (rest.length === 0 && method === 'GET') {
        const query = {};
        const limit = url.searchParams.get('limit');
        const offset = url.searchParams.get('offset');
        const cursor = url.searchParams.get('cursor');
        const orderBy = url.searchParams.get('orderBy');
        const direction = url.searchParams.get('direction');
        const where = url.searchParams.get('where');
        if (limit !== null) query.limit = Number(limit);
        if (offset !== null) query.offset = Number(offset);
        if (cursor) query.cursor = cursor;
        if (orderBy) query.orderBy = { field: orderBy, direction: direction === 'desc' ? 'desc' : 'asc' };
        if (where) query.where = JSON.parse(where);
        if ((query.limit !== undefined && (!Number.isFinite(query.limit) || query.limit < 0))
          || (query.offset !== undefined && (!Number.isFinite(query.offset) || query.offset < 0))) {
          return json({ error: 'limit/offset 必须是非负数字' }, 400);
        }
        return json(await source.list(query));
      }

      if (rest.length === 1 && method === 'GET') {
        const row = await source.get(rest[0]);
        if (!row) return json({ error: 'not_found' }, 404);
        return json(row);
      }

      if (rest.length === 1 && method === 'PUT') {
        const body = parseBody();
        await source.save({ ...body, id: rest[0] });
        return json({ ok: true });
      }

      if (rest.length === 1 && method === 'DELETE') {
        await source.remove(rest[0]);
        return json({ ok: true });
      }

      if (rest.length === 1 && method === 'POST') {
        const action = rest[0];
        const body = parseBody();
        let result;
        switch (action) {
          case 'query': result = await querySource(source, body); break;
          case 'grouped': result = await groupedQuerySource(source, body); break;
          case 'keys': result = await queryKeysSource(source, body); break;
          case 'aggregate': result = await aggregateSource(source, body); break;
          default: return json({ error: 'not_found' }, 404);
        }
        return json(result);
      }

      return json({ error: 'not_found' }, 404);
    } catch (error) {
      return json({ error: errorMessage(error) }, errorStatus(error));
    }
  };
}