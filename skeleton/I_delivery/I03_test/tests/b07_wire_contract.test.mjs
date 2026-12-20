// I03 跨层契约测试 · 端侧（A06 HttpDataSource）对 B07 remote-wire 冻结契约守缝
// 契约唯一源：B_edge/B07_contract/contracts/remote-wire.md（只读）
// 测试自带"严格 B07 服务端替身"：只接受契约列出的路由，逐项核对方法/路径/查询串/JSON 体/错误形状/缓存条款。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpDataSource, ConflictError } from '../../../A_client/A06_data_access/src/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const wireContractPath = path.resolve(here, '../../../B_edge/B07_contract/contracts/remote-wire.md');

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/** 严格 B07 服务端替身：记录每次请求，未在契约内的路由直接 404 并计入 unknown */
function createStrictServer({ handler }) {
  const requests = [];
  const unknown = [];
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(String(url));
    const method = (init.method ?? 'GET').toUpperCase();
    const req = {
      method,
      path: u.pathname,
      query: Object.fromEntries(u.searchParams.entries()),
      headers: Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])),
      body: init.body,
    };
    requests.push(req);
    const known =
      (method === 'GET' && u.pathname === '/todos') ||
      (['GET', 'PUT', 'DELETE'].includes(method) && /^\/todos\/[^/]+$/.test(u.pathname)) ||
      (method === 'POST' && ['/todos/query', '/todos/grouped', '/todos/keys', '/todos/aggregate'].includes(u.pathname));
    if (!known) {
      unknown.push(req);
      return json(404, { error: `未在 B07 remote-wire 契约内的路由：${method} ${u.pathname}` });
    }
    return handler(req);
  };
  return { fetchImpl, requests, unknown };
}

test('契约源在位：B07 remote-wire.md 仍声明本测试守护的接口面（只读对缝）', () => {
  const text = fs.readFileSync(wireContractPath, 'utf8');
  for (const token of ['HttpDataSourceOptions', 'fetchImpl', '/todos/:id', 'POST /todos/query', '/grouped', '/keys', '/aggregate', '{ error }', 'RemoteCachePolicy', 'bypass']) {
    assert.ok(text.includes(token), `B07 remote-wire 契约缺少约定条款：${token}（若契约变更需同步 I03 并走提案）`);
  }
});

test('wire 契约 · GET /:resource 与 /:resource/:id：参数映射、404→null、{error} 文案原样抛出', async () => {
  const { fetchImpl, requests, unknown } = createStrictServer({
    handler: (req) => {
      if (req.method === 'GET' && req.path === '/todos') {
        return json(200, { rows: [{ id: 't1', title: '铜线' }], nextCursor: 'NEXT1' });
      }
      if (req.method === 'GET' && req.path === '/todos/t1') return json(200, { id: 't1', title: '铜线' });
      if (req.method === 'GET' && req.path === '/todos/missing') return json(404, { error: '记录不存在' });
      if (req.method === 'GET' && req.path === '/todos/bad') return json(400, { error: '非法字段：foo' });
      return json(500, { error: '未预期' });
    },
  });
  const ds = new HttpDataSource({ baseUrl: 'http://b07.test', resource: 'todos', fetchImpl });

  const page = await ds.list({ where: { done: false, title: '铜线 2.5' }, orderBy: { field: 'at', direction: 'desc' }, limit: 10, offset: 5, cursor: 'CUR1' });
  assert.deepEqual(page, { rows: [{ id: 't1', title: '铜线' }], nextCursor: 'NEXT1' });
  assert.deepEqual(requests[0].query, {
    limit: '10', offset: '5', cursor: 'CUR1',
    where: '{"done":false,"title":"铜线 2.5"}', orderBy: 'at', direction: 'desc',
  });

  assert.deepEqual(await ds.get('t1'), { id: 't1', title: '铜线' });
  assert.equal(await ds.get('missing'), null, 'get 404 → null（契约）');
  await assert.rejects(ds.get('bad'), (e) => e.message === '非法字段：foo' && e.status === 400, '错误响应 { error } 文案原样抛出');
  assert.equal(unknown.length, 0, '客户端不得调用契约外路由');
});

test('wire 契约 · 查询端点：select/selectGrouped/selectKeys/aggregate → POST query/grouped/keys/aggregate', async () => {
  const { fetchImpl, requests, unknown } = createStrictServer({
    handler: (req) => {
      if (req.method !== 'POST') return json(405, { error: 'method' });
      if (req.headers['content-type'] !== 'application/json') return json(400, { error: '缺少 application/json' });
      const body = JSON.parse(req.body);
      if (req.path === '/todos/query') return json(200, { rows: [{ id: 'q1', spec: body }], engine: 'sql' });
      if (req.path === '/todos/grouped') return json(200, { groups: [{ keys: { done: false }, count: 1, metrics: {}, rows: [] }], engine: 'memory' });
      if (req.path === '/todos/keys') return json(200, { ids: ['q1'], engine: 'sql' });
      if (req.path === '/todos/aggregate') return json(200, [{ keys: {}, metrics: { count_all: 1 } }]);
      return json(404, { error: '未知端点' });
    },
  });
  const ds = new HttpDataSource({ baseUrl: 'http://b07.test', resource: 'todos', fetchImpl });

  const querySpec = { filters: [{ field: 'done', op: 'eq', value: false }], sort: [{ field: 'at', direction: 'desc' }], limit: 20 };
  const q = await ds.select(querySpec);
  assert.equal(q.engine, 'sql');
  assert.deepEqual(q.rows[0].spec, querySpec);
  const g = await ds.selectGrouped({ groupBy: ['done'], limit: 5 });
  assert.equal(g.engine, 'memory', '服务端等价求值 engine 透传');
  const k = await ds.selectKeys({ filters: [], limit: 10 });
  assert.deepEqual(k.ids, ['q1']);
  const a = await ds.aggregate({ metrics: [{ kind: 'count' }] });
  assert.equal(a[0].metrics.count_all, 1);

  assert.deepEqual(requests.map((r) => `${r.method} ${r.path}`), [
    'POST /todos/query', 'POST /todos/grouped', 'POST /todos/keys', 'POST /todos/aggregate',
  ]);
  for (const r of requests) JSON.parse(r.body);
  assert.equal(unknown.length, 0);

  // 400 错误（非法游标/分组）文案原样抛出
  const badDs = new HttpDataSource({
    baseUrl: 'http://b07.test', resource: 'todos',
    fetchImpl: createStrictServer({ handler: () => json(400, { error: '分组查询至少需要一个分组字段' }) }).fetchImpl,
  });
  await assert.rejects(badDs.selectGrouped({ groupBy: [] }), (e) => e.message === '分组查询至少需要一个分组字段' && e.status === 400);
});

test('wire 契约 · 写路由：PUT/DELETE /:resource/:id、版本头、409→ConflictError、写后失效', async () => {
  let getCount = 0;
  const { fetchImpl, requests, unknown } = createStrictServer({
    handler: (req) => {
      if (req.method === 'PUT' && req.path === '/todos/t1') {
        const entity = JSON.parse(req.body);
        if (entity.title === '冲突') return json(409, { error: '版本不匹配（409）' });
        return json(200, { ok: true });
      }
      if (req.method === 'DELETE' && req.path === '/todos/t1') return json(200, { ok: true });
      if (req.method === 'GET' && req.path === '/todos') { getCount += 1; return json(200, { rows: [] }); }
      return json(404, { error: '记录不存在' });
    },
  });
  const ds = new HttpDataSource({
    baseUrl: 'http://b07.test', resource: 'todos', fetchImpl,
    cachePolicy: { reads: { list: { ttlMs: 60_000 } }, writes: { save: ['todos'], remove: ['todos'] } },
  });
  await ds.list();
  await ds.list();
  assert.equal(getCount, 1, 'TTL 内命中缓存');
  await ds.save({ id: 't1', title: '铜线' }, { expectVersion: 7 });
  const put = requests.find((r) => r.method === 'PUT');
  assert.equal(put.path, '/todos/t1');
  assert.equal(put.headers['if-match'], '"7"');
  assert.deepEqual(JSON.parse(put.body), { id: 't1', title: '铜线' });
  await ds.list();
  assert.equal(getCount, 2, '写成功后按 writes 声明失效读资源');
  await assert.rejects(ds.save({ id: 't1', title: '冲突' }), (e) => e instanceof ConflictError && e.status === 409 && /409/.test(e.message));
  await ds.remove('t1');
  const del = requests.find((r) => r.method === 'DELETE');
  assert.equal(del.path, '/todos/t1');
  await ds.list();
  assert.equal(getCount, 3, '删除成功后同样失效');
  assert.equal(unknown.length, 0);
});

test('wire 契约 · 服务端替身严格性自检：契约外路由必须被识别（负向自检）', async () => {
  const { fetchImpl, unknown } = createStrictServer({ handler: () => json(200, {}) });
  const res = await fetchImpl('http://b07.test/todos/stream', { method: 'POST', body: '{}' });
  assert.equal(res.status, 404);
  assert.equal(unknown.length, 1, '契约外路由计入 unknown');
});