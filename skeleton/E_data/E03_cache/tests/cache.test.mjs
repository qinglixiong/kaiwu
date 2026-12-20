/** E03 缓存最小版：Cache 端口(TTL/pattern 失效/LRU) + cache-aside（一致读/写后失效/禁 dual-write/SWR/击穿合并/事务提交后失效）。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCacheAsideSource, createMemoryCache, stableKey } from '../src/index.mjs';
import { MemoryDataSource } from '../../E04_persistence/src/memory.mjs';
import { querySource } from '../../E02_orm/src/query-model.mjs';
import { createStoreRegistry, createRouteTable, createSourceResolver } from '../../E01_repository/src/index.mjs';

const FIELDS = ['id', 'title', 'score'];

function makeClock(start = 0) {
  let t = start;
  return { now: () => t, advance: (ms) => { t += ms; } };
}

test('MemoryCache：get/set/ttl/invalidate(key|pattern|*)/peek stale/LRU 上限', () => {
  const clock = makeClock(1000);
  const cache = createMemoryCache({ now: clock.now, maxEntries: 10 });
  cache.set('a', { v: 1 }, 100);
  cache.set('b', { v: 2 }, 100);
  assert.deepEqual(cache.get('a'), { v: 1 });
  // 值隔离：外部修改不影响缓存
  const got = cache.get('a');
  got.v = 99;
  assert.deepEqual(cache.get('a'), { v: 1 });

  clock.advance(100);
  assert.equal(cache.get('a'), undefined, 'TTL 到期后 get 返回 undefined');
  assert.equal(cache.get('missing'), undefined);
  cache.set('a', 1, 0);
  assert.equal(cache.get('a'), undefined, 'ttl<=0 不缓存');

  // stale 窗口（SWR 用）：fresh 期内 peek=fresh；过期但未过 stale=fresh? 应为 stale；再过期 miss
  cache.set('s', 'old', 50, { staleMs: 200 });
  assert.equal(cache.peek('s').state, 'fresh');
  clock.advance(60);
  assert.equal(cache.get('s'), undefined, 'stale 期 get 不返回（只给 cache-aside peek 用）');
  assert.deepEqual(cache.peek('s'), { state: 'stale', value: 'old' });
  clock.advance(200);
  assert.equal(cache.peek('s').state, 'miss');

  // pattern 失效
  cache.set('notes:item:1', 'x', 1000);
  cache.set('notes:item:2', 'y', 1000);
  cache.set('notes:list:{}', 'z', 1000);
  cache.set('users:item:1', 'u', 1000);
  assert.equal(cache.invalidate('notes:item:*'), 2);
  assert.equal(cache.get('notes:item:1'), undefined);
  assert.equal(cache.get('notes:list:{}'), 'z');
  assert.equal(cache.get('users:item:1'), 'u');
  cache.set('k?x', 1, 1000);
  cache.set('kax', 2, 1000);
  assert.equal(cache.invalidate('k?x'), 2, '? 也是通配符');

  // LRU 上限：连续塞 4 个，只留最近 3 个
  const lru = createMemoryCache({ now: clock.now, maxEntries: 2 });
  lru.set('1', 1, 1000);
  lru.set('2', 2, 1000);
  lru.set('3', 3, 1000);
  assert.equal(lru.size, 2);
  assert.equal(lru.get('1'), undefined);
  assert.equal(lru.get('3'), 3);
  assert.equal(lru.stats.evictions, 1);

  // invalidate('*') 清空
  assert.equal(lru.invalidate('*'), 2);
  assert.equal(lru.size, 0);
  assert.throws(() => cache.set('', 1, 100), /非空字符串/);
});

test('stableKey：键顺序无关、undefined 归一 null', () => {
  assert.equal(stableKey({ b: 1, a: 2 }), stableKey({ a: 2, b: 1 }));
  assert.equal(stableKey({ a: undefined }), stableKey({ a: null }));
  assert.notEqual(stableKey([1, 2]), stableKey([2, 1]));
});

test('cache-aside 读：命中直返 / miss 回源回填 / TTL 过期刷新 / 并发合并防击穿', async () => {
  const clock = makeClock();
  const cache = createMemoryCache({ now: clock.now });
  const base = new MemoryDataSource({ fields: FIELDS });
  let getCalls = 0;
  const counting = Object.create(base);
  counting.get = async (id) => { getCalls += 1; return base.get(id); };
  const ds = createCacheAsideSource(counting, { cache, namespace: 'notes', ttlMs: 100 });

  await base.save({ id: 'n1', title: '原始', score: 1 });
  assert.equal((await ds.get('n1')).title, '原始');
  assert.equal(getCalls, 1);
  assert.equal((await ds.get('n1')).title, '原始');
  assert.equal(getCalls, 1, '第二次读命中缓存不回源');
  assert.equal(ds.stats.hits, 1);
  assert.equal(ds.stats.misses, 1);

  // TTL 过后重新回源
  clock.advance(101);
  await base.save({ id: 'n1', title: '库内新值', score: 2 });
  assert.equal((await ds.get('n1')).title, '库内新值');
  assert.equal(getCalls, 2);
  assert.equal(ds.stats.misses, 2);

  // 不缓存 null
  assert.equal(await ds.get('missing'), null);
  assert.equal(await ds.get('missing'), null);
  assert.equal(getCalls, 4, 'null 不缓存，每次回源');

  // 并发 miss 合并：只回源一次
  const slowBase = {
    fields: FIELDS,
    async get(id) {
      getCalls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return { id, title: '来自库', score: 1 };
    },
  };
  const before = getCalls;
  const ds2 = createCacheAsideSource(slowBase, { cache: createMemoryCache({ now: clock.now }), namespace: 'slow', ttlMs: 1000 });
  const [a, b, c] = await Promise.all([ds2.get('x1'), ds2.get('x1'), ds2.get('x1')]);
  assert.equal(getCalls - before, 1, '同键并发 miss 只打一次源');
  assert.deepEqual(a, b);
  assert.deepEqual(b, c);
  assert.equal(ds2.stats.inFlightJoins, 2);
});

test('cache-aside 写：先写库成功再失效；写失败不动缓存（禁 dual-write）', async () => {
  const cache = createMemoryCache();
  const base = new MemoryDataSource({ fields: FIELDS });
  const ds = createCacheAsideSource(base, { cache, namespace: 'notes', ttlMs: 60000 });
  await base.save({ id: 'n1', title: '旧值', score: 1 });
  assert.equal((await ds.get('n1')).title, '旧值', '先暖缓存');

  await ds.save({ id: 'n1', title: '新值', score: 2 });
  assert.equal(cache.get('notes:item:n1'), undefined, '写成功后命名空间缓存已失效');
  assert.equal((await ds.get('n1')).title, '新值');
  assert.ok(ds.stats.invalidations >= 1);

  // 写失败：不得失效缓存（库内还是旧值，缓存旧值仍正确）
  const failing = {
    fields: FIELDS,
    async save() { throw new Error('db down'); },
    async get(id) { return base.get(id); },
  };
  const dsFail = createCacheAsideSource(failing, { cache, namespace: 'notes', ttlMs: 60000 });
  await dsFail.get('n1'); // 暖缓存 = 新值（底库也是新值）
  const invalidationsBefore = dsFail.stats.invalidations;
  await assert.rejects(() => dsFail.save({ id: 'n1', title: '不会成功', score: 3 }), /db down/);
  assert.equal(dsFail.stats.invalidations, invalidationsBefore, '写失败不得失效缓存');
  assert.equal(cache.get('notes:item:n1').title, '新值');
  assert.equal((await dsFail.get('n1')).title, '新值');

  // remove 也走写后失效
  await ds.remove('n1');
  assert.equal(cache.get('notes:item:n1'), undefined);
  assert.equal(await ds.get('n1'), null);
});

test('cache-aside stale-while-revalidate：stale 期返旧值 + 后台刷新 + 刷新失败保留旧值', async () => {
  const clock = makeClock(0);
  const cache = createMemoryCache({ now: clock.now });
  let version = 1;
  let calls = 0;
  let failNext = false;
  const source = {
    fields: FIELDS,
    async get(id) {
      calls += 1;
      if (failNext) throw new Error('refresh failed');
      return { id, title: `v${version}`, score: version };
    },
  };
  const ds = createCacheAsideSource(source, { cache, namespace: 'notes', ttlMs: 100, staleMs: 500 });
  assert.equal((await ds.get('n1')).title, 'v1');
  assert.equal(calls, 1);

  // fresh 过期，仍在 stale 窗口：立即返旧值，后台刷新
  clock.advance(150);
  version = 2;
  const staleValue = await ds.get('n1');
  assert.equal(staleValue.title, 'v1', 'stale 期直接返回旧值不等回源');
  assert.equal(ds.stats.staleHits, 1);
  await ds.flush();
  assert.equal(ds.stats.refreshes, 1);
  assert.equal((await ds.get('n1')).title, 'v2', '后台刷新后 fresh 返回新值');
  assert.equal(calls, 2);

  // 后台刷新失败：读方仍拿旧值，错误不抛出，旧值保留到 stale 结束
  clock.advance(150);
  failNext = true;
  assert.equal((await ds.get('n1')).title, 'v2');
  await ds.flush();
  assert.equal(ds.stats.refreshErrors, 1);
  assert.equal(cache.peek('notes:item:n1').state, 'stale', '刷新失败后旧值仍在 stale 窗口');

  // 恢复后下一次 stale 触发刷新成功
  failNext = false;
  version = 3;
  assert.equal((await ds.get('n1')).title, 'v2', '恢复后首次 stale 仍先返旧值');
  await ds.flush();
  assert.equal((await ds.get('n1')).title, 'v3');
});

test('cache-aside 查询缓存：querySource/aggregate 走缓存，写后整命名空间失效；与 E01 多源装配衔接', async () => {
  const cache = createMemoryCache();
  const base = new MemoryDataSource({ fields: FIELDS });
  await base.save({ id: 'a', title: 'A', score: 1 });
  await base.save({ id: 'b', title: 'B', score: 5 });
  let selectCalls = 0;
  const counting = Object.create(base);
  counting.select = async (spec) => { selectCalls += 1; return base.select(spec); };
  const ds = createCacheAsideSource(counting, { cache, namespace: 'notes', ttlMs: 60000 });

  const spec = { filters: [{ field: 'score', op: 'gte', value: 1 }] };
  const r1 = await querySource(ds, spec);
  const r2 = await querySource(ds, spec);
  assert.equal(r1.engine, 'memory');
  assert.equal(selectCalls, 1, '相同查询第二次命中缓存');
  assert.deepEqual(r1.rows, r2.rows);

  await ds.save({ id: 'c', title: 'C', score: 9 });
  const r3 = await querySource(ds, spec);
  assert.equal(selectCalls, 2, '写后缓存失效，重新查询');
  assert.deepEqual(r3.rows.map((r) => r.id), ['a', 'b', 'c']);
  const agg1 = await ds.aggregate({ metrics: [{ kind: 'sum', field: 'score' }] });
  const agg2 = await ds.aggregate({ metrics: [{ kind: 'sum', field: 'score' }] });
  assert.deepEqual(agg1, agg2);
  assert.equal(agg1[0].metrics.sum_score, 15);

  // 与 E01 注册表/路由表衔接：primary + cache 并存，cache-aside 包在仓储源外层
  const registry = createStoreRegistry();
  registry.registerDataStore({ name: 'primary', kind: 'primary', engine: 'memory' }, { notes: base });
  registry.registerPort({ name: 'cache', kind: 'cache', engine: 'memory' }, cache);
  const routes = createRouteTable([{ collection: 'notes', storeName: 'primary' }], { registry });
  const resolver = createSourceResolver({ registry, routes });
  const cachedSource = createCacheAsideSource(resolver.source('notes'), {
    cache: resolver.port('cache', 'notes'),
    namespace: 'app-notes',
    ttlMs: 60000,
  });
  assert.equal((await cachedSource.get('b')).title, 'B');
  await cachedSource.save({ id: 'b', title: 'B2', score: 6 });
  assert.equal((await cachedSource.get('b')).title, 'B2');
  assert.equal((await base.get('b')).title, 'B2');
});

test('cache-aside 事务：事务内读写直通底层、读自己未提交写；回滚不失效、提交后失效', async () => {
  const cache = createMemoryCache();
  const base = new MemoryDataSource({ fields: FIELDS });
  await base.save({ id: 't1', title: '提交前', score: 1 });
  const ds = createCacheAsideSource(base, { cache, namespace: 'notes', ttlMs: 60000 });
  assert.equal(ds.stats !== undefined, true);
  assert.equal(typeof ds.transaction, 'function');
  assert.equal((await ds.get('t1')).title, '提交前'); // 暖缓存

  // 回滚：缓存保持"提交前"且库内未变
  await assert.rejects(() => ds.transaction(async (tx) => {
    await tx.save({ id: 't1', title: '回滚的值', score: 2 });
    assert.equal((await tx.get('t1')).title, '回滚的值', '事务内读到自己未提交写（直通底层，不走缓存）');
    throw new Error('rollback');
  }), /rollback/);
  assert.equal(cache.get('notes:item:t1').title, '提交前', '回滚不得失效缓存');
  assert.equal((await ds.get('t1')).title, '提交前');

  // 提交：事务内写后读直通，提交成功后统一失效
  await ds.transaction(async (tx) => {
    await tx.save({ id: 't1', title: '提交后的值', score: 3 });
    await tx.save({ id: 't2', title: '新行', score: 4 });
    assert.equal((await tx.get('t2')).title, '新行');
  });
  assert.equal(cache.get('notes:item:t1'), undefined, '提交后命名空间失效');
  assert.equal((await ds.get('t1')).title, '提交后的值');
  assert.equal((await ds.get('t2')).title, '新行');
});

test('cache-aside 参数守卫：缺 cache/namespace 立即报错', () => {
  assert.throws(() => createCacheAsideSource({}, {}), /Cache 端口/);
  assert.throws(() => createCacheAsideSource({}, { cache: createMemoryCache() }), /namespace/);
});