// A06 单测：HttpDataSource 对 B07 remote-wire 的路由/错误/缓存策略（fetchImpl 注入替身，不碰真实网络）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpDataSource, createMemoryDataSource, createMockFetch, ConflictError, buildResourceUrl } from '../src/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const seed = () => [
  { id: 't1', title: '铜线', done: false, at: 1 },
  { id: 't2', title: '开关', done: true, at: 2 },
];

function spy(handler) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method ?? 'GET', headers: init.headers ?? {}, body: init.body });
    const body = handler(String(url), init);
    return new Response(JSON.stringify(body.body ?? body), { status: body.status ?? 200, headers: { 'content-type': 'application/json' } });
  };
  return { calls, fetchImpl };
}

test('URL 构造与路由：resource → /resource、/resource/:id、/resource/:endpoint', () => {
  assert.equal(buildResourceUrl('http://x/api/', 'todos'), 'http://x/api/todos');
  assert.equal(buildResourceUrl('http://x', 'todos', { id: 'a b' }), 'http://x/todos/a%20b');
  assert.equal(buildResourceUrl('http://x/', '/todos/', { endpoint: 'query' }), 'http://x/todos/query');
});

test('GET list：limit/offset/cursor/where/orderBy/direction 进查询串；cursor 原样传给服务端', async () => {
  const { calls, fetchImpl } = spy(() => ({ rows: [], nextCursor: undefined }));
  const ds = new HttpDataSource({ baseUrl: 'http://api', resource: 'todos', fetchImpl });
  await ds.list({ limit: 2, offset: 4, cursor: 'C1', where: { done: false }, orderBy: { field: 'at', direction: 'desc' } });
  const u = new URL(calls[0].url);
  assert.equal(u.pathname, '/todos');
  assert.equal(u.searchParams.get('limit'), '2');
  assert.equal(u.searchParams.get('offset'), '4');
  assert.equal(u.searchParams.get('cursor'), 'C1');
  assert.equal(u.searchParams.get('where'), '{"done":false}');
  assert.equal(u.searchParams.get('orderBy'), 'at');
  assert.equal(u.searchParams.get('direction'), 'desc');
});

test('get：200 返回实体；404 返回 null；其他非 2xx 用 { error } 文案原样抛', async () => {
  const ok = new HttpDataSource({ baseUrl: 'http://api', resource: 'todos', fetchImpl: spy(() => ({ id: 't1', title: '铜线' })).fetchImpl });
  assert.deepEqual(await ok.get('t1'), { id: 't1', title: '铜线' });
  const missing = new HttpDataSource({ baseUrl: 'http://api', resource: 'todos', fetchImpl: spy(() => ({ status: 404, body: { error: '记录不存在' } })).fetchImpl });
  assert.equal(await missing.get('x'), null);
  const bad = new HttpDataSource({ baseUrl: 'http://api', resource: 'todos', fetchImpl: spy(() => ({ status: 400, body: { error: '非法字段：foo' } })).fetchImpl });
  await assert.rejects(bad.get('x'), /非法字段：foo/);
});

test('查询端点：POST /query /grouped /keys /aggregate，JSON 体与响应透传', async () => {
  const { calls, fetchImpl } = spy((url) => {
    if (url.endsWith('/query')) return { rows: [], engine: 'memory' };
    if (url.endsWith('/grouped')) return { groups: [], engine: 'memory' };
    if (url.endsWith('/keys')) return { ids: [], engine: 'memory' };
    return [{ keys: {}, metrics: { count_all: 0 } }];
  });
  const ds = new HttpDataSource({ baseUrl: 'http://api', resource: 'todos', fetchImpl });
  await ds.select({ limit: 1 });
  await ds.selectGrouped({ groupBy: ['done'] });
  await ds.selectKeys({});
  await ds.aggregate({ metrics: [{ kind: 'count' }] });
  assert.deepEqual(calls.map((c) => `${c.method} ${new URL(c.url).pathname}`), [
    'POST /todos/query', 'POST /todos/grouped', 'POST /todos/keys', 'POST /todos/aggregate',
  ]);
  assert.equal(calls[0].headers['content-type'], 'application/json');
  assert.equal(calls[0].body, '{"limit":1}');
  const err = new HttpDataSource({ baseUrl: 'http://api', resource: 'todos', fetchImpl: spy(() => ({ status: 400, body: { error: '游标不合法' } })).fetchImpl });
  await assert.rejects(err.select({ cursor: 'bad' }), /游标不合法/);
});

test('save/remove：PUT /:id 与 DELETE /:id；带 expectVersion 走 If-Match；409 转 ConflictError', async () => {
  const { calls, fetchImpl } = spy(() => ({ ok: true }));
  const ds = new HttpDataSource({ baseUrl: 'http://api', resource: 'todos', fetchImpl });
  await ds.save({ id: 't1', title: '铜线' }, { expectVersion: 3 });
  assert.equal(calls[0].method, 'PUT');
  assert.equal(new URL(calls[0].url).pathname, '/todos/t1');
  assert.equal(calls[0].headers['if-match'], '"3"');
  assert.equal(calls[0].body, '{"id":"t1","title":"铜线"}');
  await ds.remove('t1');
  assert.equal(calls[1].method, 'DELETE');
  assert.equal(new URL(calls[1].url).pathname, '/todos/t1');

  const conflict = new HttpDataSource({ baseUrl: 'http://api', resource: 'todos', fetchImpl: spy(() => ({ status: 409, body: { error: '版本不匹配' } })).fetchImpl });
  await assert.rejects(conflict.save({ id: 't1' }, { expectVersion: 1 }), (e) => e instanceof ConflictError && e.status === 409 && /版本不匹配/.test(e.message));
  await assert.rejects(conflict.save({ title: '无 id' }), /字符串 id/);
});

test('RemoteCachePolicy：TTL 内直读缓存；过期后 stale 窗口返回旧值并后台刷新；写后按声明失效；bypass 不缓存', async () => {
  let t = 1000;
  let version = 1;
  let listFetchCount = 0;
  const fetchImpl = async (url, init = {}) => {
    const pathname = new URL(String(url)).pathname;
    if ((init.method ?? 'GET') === 'GET' && pathname === '/todos') {
      listFetchCount += 1;
      return new Response(JSON.stringify({ rows: [{ id: 't1', v: version }] }), { status: 200 });
    }
    if (init.method === 'PUT') return new Response('{"ok":true}', { status: 200 });
    if (pathname === '/todos/query') return new Response(JSON.stringify({ rows: [{ id: 'q', v: version }], engine: 'memory' }), { status: 200 });
    if (pathname === '/todos/bypass') return new Response('{}', { status: 200 });
    return new Response('{"rows":[]}', { status: 200 });
  };
  const policy = {
    reads: { list: { ttlMs: 100, staleMs: 500 }, get: { ttlMs: 100 }, select: { ttlMs: 100 } },
    writes: { save: ['todos'] },
    bypass: ['aggregate'],
  };
  const ds = new HttpDataSource({ baseUrl: 'http://api', resource: 'todos', fetchImpl, cachePolicy: policy, now: () => t });
  assert.deepEqual(await ds.list(), { rows: [{ id: 't1', v: 1 }] });
  assert.equal(listFetchCount, 1);
  t = 1050;
  assert.deepEqual(await ds.list(), { rows: [{ id: 't1', v: 1 }] }, 'TTL 内直读缓存');
  assert.equal(listFetchCount, 1);

  // 过期但在 stale 窗口内：立即返回旧值 + 后台刷新
  t = 1200; // 距上次写入 200ms > ttl 100，且 < 100+500
  version = 2;
  assert.deepEqual(await ds.list(), { rows: [{ id: 't1', v: 1 }] }, 'stale 兜底先返回旧数据');
  await ds.whenIdle();
  assert.equal(listFetchCount, 2, '后台刷新只发一次');
  t = 1210;
  assert.deepEqual(await ds.list(), { rows: [{ id: 't1', v: 2 }] }, '刷新后的新值已进缓存');
  assert.equal(listFetchCount, 2);

  // 写成功后失效读资源（writes.save = ['todos']）
  await ds.save({ id: 't1', v: 3 });
  const afterWrite = await ds.list();
  assert.equal(listFetchCount, 3);
  assert.deepEqual(afterWrite, { rows: [{ id: 't1', v: 2 }] }, '写后失效，重新从网络取');

  // 超过 ttl+stale：必须回源
  t = 1210 + 100 + 500 + 1;
  version = 4;
  assert.deepEqual(await ds.list(), { rows: [{ id: 't1', v: 4 }] });
  assert.equal(listFetchCount, 4);

  // 相同参数的 select 走缓存键；不同参数分开缓存
  await ds.select({ limit: 1 });
  await ds.select({ limit: 1 });
  await ds.select({ limit: 2 });
  assert.equal(listFetchCount, 4);
});

test('bypass 名单内方法永不缓存；writes 未声明的资源不失效', async () => {
  let t = 0;
  let aggCalls = 0;
  let listCalls = 0;
  const fetchImpl = async (url, init = {}) => {
    const p = new URL(String(url)).pathname;
    if (p.endsWith('/aggregate')) { aggCalls += 1; return new Response('[{"keys":{},"metrics":{}}]', { status: 200 }); }
    if ((init.method ?? 'GET') === 'GET') { listCalls += 1; return new Response('{"rows":[]}', { status: 200 }); }
    return new Response('{}', { status: 200 });
  };
  const ds = new HttpDataSource({
    baseUrl: 'http://api', resource: 'todos', fetchImpl, now: () => t,
    cachePolicy: { reads: { list: { ttlMs: 1000 }, aggregate: { ttlMs: 1000 } }, writes: { save: ['other'] }, bypass: ['aggregate'] },
  });
  await ds.aggregate({ metrics: [{ kind: 'count' }] });
  await ds.aggregate({ metrics: [{ kind: 'count' }] });
  assert.equal(aggCalls, 2, 'bypass 永不缓存');
  await ds.list();
  await ds.list();
  assert.equal(listCalls, 1);
  await ds.save({ id: 't1' });
  await ds.list();
  assert.equal(listCalls, 1, 'writes 只声明 other，todos 缓存不失效');
});

test('后台刷新失败保留旧值并回调 onBackgroundError', async () => {
  let t = 0;
  let fail = false;
  const errors = [];
  const fetchImpl = async () => {
    if (fail) return new Response('{"error":"服务暂时不可用"}', { status: 503 });
    return new Response('{"rows":[{"id":"a"}]}', { status: 200 });
  };
  const ds = new HttpDataSource({
    baseUrl: 'http://api', resource: 'todos', fetchImpl, now: () => t,
    cachePolicy: { reads: { list: { ttlMs: 10, staleMs: 100 } } },
    onBackgroundError: (e, method) => errors.push([method, e.message]),
  });
  await ds.list();
  t = 50;
  fail = true;
  assert.deepEqual(await ds.list(), { rows: [{ id: 'a' }] });
  await ds.whenIdle();
  assert.deepEqual(errors, [['list', '服务暂时不可用']]);
});

test('B07 wire mock：HttpDataSource 直接对 mock fetch 跑通完整读写查（端侧独立开发闭环）', async () => {
  const source = createMemoryDataSource({ rows: seed() });
  const ds = new HttpDataSource({ baseUrl: 'http://mock', resource: 'todos', fetchImpl: createMockFetch({ todos: source }) });
  assert.equal((await ds.list()).rows.length, 2);
  await ds.save({ id: 't3', title: '新条目', done: false, at: 3 });
  assert.equal((await ds.get('t3')).title, '新条目');
  const page = await ds.select({ filters: [{ field: 'done', op: 'eq', value: false }], sort: [{ field: 'at', direction: 'desc' }] });
  assert.deepEqual(page.rows.map((r) => r.id), ['t3', 't1']);
  assert.equal(page.engine, 'memory');
  await ds.remove('t3');
  assert.equal(await ds.get('t3'), null);
  const bad = await createMockFetch({ todos: source })('http://mock/todos/query', { method: 'POST', body: '{bad' });
  assert.equal(bad.status, 400);
  assert.match((await bad.json()).error, /JSON/);
});

test('鉴权与凭证：Bearer 头注入、credentials include 透传；异步 token 函数可取头', async () => {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify({ rows: [] }), { status: 200 });
  };
  const ds = new HttpDataSource({
    baseUrl: 'http://api', resource: 'todos', fetchImpl,
    auth: { mode: 'bearer', token: () => Promise.resolve('tok-123') },
    credentials: 'include',
    headers: { 'x-tenant': 't1' },
  });
  await ds.list();
  const req = calls[0].init;
  assert.equal(req.headers.Authorization, 'Bearer tok-123');
  assert.equal(req.headers['x-tenant'], 't1');
  assert.equal(req.credentials, 'include');

  const staticAuth = new HttpDataSource({
    baseUrl: 'http://api', resource: 'todos', fetchImpl,
    auth: { Authorization: 'Bearer static' },
  });
  await staticAuth.list();
  assert.equal(calls[1].init.headers.Authorization, 'Bearer static');
});

test('传输层失败（离线/CORS 拦截）归一为 TransportError，cause 保留原始错误', async () => {
  const cause = new TypeError('Failed to fetch');
  const fetchImpl = async () => { throw cause; };
  const ds = new HttpDataSource({ baseUrl: 'http://api', resource: 'todos', fetchImpl });
  await assert.rejects(ds.list(), (e) => {
    assert.equal(e.name, 'TransportError');
    assert.equal(e.code, 'TRANSPORT_ERROR');
    assert.equal(e.cause, cause);
    return true;
  });
});

test('鉴权/凭证配置校验：非法 credentials 抛 TypeError；非法 bearer token 抛错', () => {
  assert.throws(() => new HttpDataSource({
    baseUrl: 'http://api', resource: 'todos', fetchImpl: async () => new Response('{}'),
    credentials: 'bogus',
  }), TypeError);
  const ds = new HttpDataSource({
    baseUrl: 'http://api', resource: 'todos',
    fetchImpl: async () => new Response('{}'),
    auth: { mode: 'bearer', token: '' },
  });
  return assert.rejects(ds.list(), /bearer token/);
});

test('A06 零第三方依赖：源码只有本层相对导入', () => {
  const srcDir = path.resolve(here, '../src');
  for (const name of fs.readdirSync(srcDir)) {
    if (!name.endsWith('.mjs')) continue;
    const text = fs.readFileSync(path.join(srcDir, name), 'utf8');
    for (const m of text.matchAll(/(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g)) {
      assert.ok(m[1].startsWith('./'), `${name} 出现外部依赖：${m[1]}`);
    }
  }
});
