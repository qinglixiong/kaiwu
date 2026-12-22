// A06 端侧数据访问层 · B07 wire 的内存 mock 服务端（"先 mock 后接 remote"）
// 严格按 B07 remote-wire 冻结契约实现路由与错误形状 { error }：
//   GET/PUT/DELETE /:resource[/:id]
//   POST /:resource/query | /grouped | /keys | /aggregate
// 底层源能下推（select*）就下推；否则服务端用内存等价求值（engine='memory'）。
import { ConflictError, QueryError } from './errors.mjs';
import {
  runAggregateInMemory,
  runGroupedQueryInMemory,
  runKeyQueryInMemory,
  runQueryInMemory,
} from './query_memory.mjs';

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function statusOf(error) {
  if (error instanceof ConflictError || error?.status === 409) return 409;
  if (error instanceof QueryError || error?.status === 400) return 400;
  return 500;
}

/**
 * 构造 B07 wire mock：把 HTTP 形状映射到注入的 DataSource 集合。
 * @param {Record<string, object>} sources 资源名 → DataSource
 * @returns {{ handle: (url: string, init?: {method?: string, headers?: Record<string,string>, body?: string}) => Promise<Response> }}
 */
export function createB07MockServer(sources) {
  async function handle(url, init = {}) {
    const method = String(init.method ?? 'GET').toUpperCase();
    let parsed;
    try {
      parsed = new URL(url, 'http://b07.mock');
    } catch {
      return jsonResponse(400, { error: '请求地址不合法' });
    }
    const parts = parsed.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    const [resource, tail] = parts;
    const source = sources?.[resource];
    if (!source) return jsonResponse(404, { error: `未知资源：${resource ?? ''}` });

    try {
      // ---- 查询端点（POST /:resource/query|grouped|keys|aggregate）----
      if (method === 'POST') {
        let spec = {};
        if (init.body) {
          try { spec = JSON.parse(init.body); } catch { return jsonResponse(400, { error: '请求体不是合法 JSON' }); }
        }
        if (spec == null || typeof spec !== 'object' || Array.isArray(spec)) return jsonResponse(400, { error: '查询参数必须是对象' });
        if (tail === 'query') {
          if (typeof source.select === 'function') return jsonResponse(200, await source.select(spec));
          const all = await source.list();
          return jsonResponse(200, runQueryInMemory(all.rows, spec, { fields: source.fields }));
        }
        if (tail === 'grouped') {
          if (typeof source.selectGrouped === 'function') return jsonResponse(200, await source.selectGrouped(spec));
          const all = await source.list();
          return jsonResponse(200, runGroupedQueryInMemory(all.rows, spec, { fields: source.fields }));
        }
        if (tail === 'keys') {
          if (typeof source.selectKeys === 'function') return jsonResponse(200, await source.selectKeys(spec));
          const all = await source.list();
          return jsonResponse(200, runKeyQueryInMemory(all.rows, spec, { fields: source.fields }));
        }
        if (tail === 'aggregate') {
          if (typeof source.aggregate === 'function') return jsonResponse(200, await source.aggregate(spec));
          const all = await source.list();
          return jsonResponse(200, runAggregateInMemory(all.rows, spec, { fields: source.fields }));
        }
        return jsonResponse(404, { error: `未知查询端点：${tail ?? ''}` });
      }

      // ---- 单实体：GET/PUT/DELETE /:resource/:id ----
      if (tail) {
        if (method === 'GET') {
          const found = await source.get(tail);
          if (found == null) return jsonResponse(404, { error: '记录不存在' });
          return jsonResponse(200, found);
        }
        if (method === 'PUT') {
          let entity;
          try { entity = init.body ? JSON.parse(init.body) : null; } catch { return jsonResponse(400, { error: '请求体不是合法 JSON' }); }
          if (!entity || typeof entity !== 'object') return jsonResponse(400, { error: '请求体必须是实体对象' });
          if (entity.id != null && String(entity.id) !== tail) return jsonResponse(400, { error: '路径 id 与实体 id 不一致' });
          const headers = Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
          const saveOptions = {};
          if (headers['if-match'] != null) {
            const raw = String(headers['if-match']).replace(/^"|"$/g, '');
            const version = Number(raw);
            if (!Number.isFinite(version)) return jsonResponse(400, { error: 'If-Match 版本号不合法' });
            saveOptions.expectVersion = version;
          }
          await source.save({ ...entity, id: tail }, saveOptions);
          return jsonResponse(200, { ok: true });
        }
        if (method === 'DELETE') {
          await source.remove(tail);
          return jsonResponse(200, { ok: true });
        }
        return jsonResponse(405, { error: `不支持的方法：${method}` });
      }

      // ---- 集合：GET /:resource?... ----
      if (method === 'GET') {
        const p = parsed.searchParams;
        const query = {};
        for (const [name, raw] of [['limit', p.get('limit')], ['offset', p.get('offset')]]) {
          if (raw == null) continue;
          const n = Number(raw);
          if (!Number.isFinite(n)) return jsonResponse(400, { error: `${name} 必须是数字` });
          query[name] = Math.trunc(n);
        }
        const cursor = p.get('cursor');
        if (cursor) query.cursor = cursor;
        const where = p.get('where');
        if (where != null) {
          try {
            const parsedWhere = JSON.parse(where);
            if (parsedWhere == null || typeof parsedWhere !== 'object' || Array.isArray(parsedWhere)) throw new Error('not object');
            query.where = parsedWhere;
          } catch { return jsonResponse(400, { error: 'where 必须是 JSON 对象' }); }
        }
        const orderBy = p.get('orderBy');
        if (orderBy) {
          const direction = p.get('direction') ?? 'asc';
          if (direction !== 'asc' && direction !== 'desc') return jsonResponse(400, { error: 'direction 只能是 asc 或 desc' });
          query.orderBy = { field: orderBy, direction };
        }
        return jsonResponse(200, await source.list(query));
      }

      return jsonResponse(405, { error: `不支持的方法：${method}` });
    } catch (error) {
      return jsonResponse(statusOf(error), { error: error?.message ?? '服务端错误' });
    }
  }

  return { handle };
}

/** 把 mock 服务端包装成 fetch 兼容函数，可直接注入 HttpDataSource({ fetchImpl }) */
export function createMockFetch(sources) {
  const server = createB07MockServer(sources);
  return async function mockFetch(url, init) {
    return server.handle(String(url), init ?? {});
  };
}
