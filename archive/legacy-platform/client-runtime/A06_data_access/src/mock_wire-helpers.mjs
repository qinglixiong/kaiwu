// A06 端侧数据访问层 · mock_wire 拆分出的路由处理辅助函数。
// 仅被 mock_wire.mjs 使用；严格保持 B07 remote-wire 冻结契约的响应形状与错误语义。
import {
  runAggregateInMemory,
  runGroupedQueryInMemory,
  runKeyQueryInMemory,
  runQueryInMemory,
} from './query_memory.mjs';

export function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/** POST /:resource/query|grouped|keys|aggregate：优先源下推，否则服务端内存等价求值。 */
export async function handlePostQueryEndpoint({ source, tail, init }) {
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

/** GET/PUT/DELETE /:resource/:id；PUT 解析 If-Match 乐观版本号。 */
export async function handleEntityMethod({ source, tail, method, init }) {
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

/** GET /:resource?...：解析 limit/offset/cursor/where/orderBy 并调用 source.list。 */
export async function handleCollectionGet({ source, parsed }) {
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
