/**
 * E03 缓存层测试（假时钟确定性）：
 *  - createMemoryCache：TTL 过期、exact/glob 失效、清空、统计、maxEntries、值克隆隔离
 *  - withCacheAside：读穿回填、stale-while-revalidate（同键合并/失败保留旧值）、写后失效（先库后失效、禁 dual-write）、
 *    事务提交后整域失效、能力如实透出、命名空间隔离、不缓存 null
 * 运行：node --test E_data/E03_cache/tests/cache.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryCache, withCacheAside } from '../src/index.mjs';
import {
  createMemoryDataSource,
  createSqlDataSource,
  createSqliteStore,
} from '../../E04_persistence/src/index.mjs';
import {
  contractTable,
  createContractTable,
  seedNotes,
} from '../../E04_persistence/tests/contract-suite.mjs';
import { createRepository } from '../../E01_repository/src/index.mjs';

function spySource(base) {
  const calls = { get: 0, list: 0, save: 0, remove: 0, transaction: 0 };
  const source = {
    ...(base.fields ? { fields: base.fields } : {}),
    async get(id) { calls.get += 1; return base.get(id); },
    async list(query) { calls.list += 1; return base.list(query); },
    async save(entity, options) { calls.save += 1; return base.save(entity, options); },
    async remove(id) { calls.remove += 1; return base.remove(id); },
  };
  for (const m of ['select', 'selectGrouped', 'selectKeys', 'aggregate']) {
    if (typeof base[m] === 'function') source[m] = (spec) => base[m](spec);
  }
  if (typeof base.transaction === 'function') {
    source.transaction = (work) => { calls.transaction += 1; return base.transaction(work); };
  }
  return { source, calls };
}

test('memory cache：TTL 过期、exact/glob 失效、清空、统计、maxEntries、克隆隔离', async () => {
  let t = 0;
  const cache = createMemoryCache({ now: () => t, maxEntries: 2 });
  const payload = { id: 'n1', tags: ['a'] };
  await cache.set('notes:item:n1', payload, 100);
  payload.tags.push('外部改动');
  const hit = await cache.get('notes:item:n1');
  assert.deepEqual(hit, { id: 'n1', tags: ['a'] }, '写入/读出都克隆');
  hit.tags.push('读出改动');
  assert.deepEqual(await cache.get('notes:item:n1'), { id: 'n1', tags: ['a'] }, '改返回值不污染缓存');
  t = 99;
  assert.equal((await cache.get('notes:item:n1')).id, 'n1');
  t = 100;
  assert.equal(await cache.get('notes:item:n1'), undefined, '到期即未命中');
  assert.equal(cache.stats().expired, 1);

  await cache.set('a:1', 1, 1000);
  await cache.set('a:2', 2, 1000);
  await cache.set('b:1', 3, 1000);
  assert.equal(cache.size(), 2, 'maxEntries 淘汰最旧');
  assert.equal(cache.stats().evictions, 1);
  assert.equal(await cache.get('a:1'), undefined);
  assert.equal(await cache.get('a:2'), 2);

  assert.equal(await cache.invalidate('a:2'), 1);
  assert.equal(await cache.get('a:2'), undefined);
  await cache.set('a:3', 4, 1000);
  assert.equal(await cache.invalidate('a:*'), 1);
  assert.equal(await cache.get('b:1'), 3, 'glob 失效只删匹配前缀，不误伤他域');
  assert.equal(await cache.invalidate(), 1);
  assert.equal(cache.size(), 0);
  await assert.rejects(() => cache.set('k', 1, 0), /ttlMs/);
  await assert.rejects(() => cache.set('', 1, 10), /cache key/);
});

test('cache-aside：miss 回源回填、命中直返、stale 窗口旧值兜底＋后台刷新（同键合并）', async () => {
  let t = 0;
  const base = createMemoryDataSource({ table: contractTable });
  await base.save(structuredClone(seedNotes[0]));
  const { source, calls } = spySource(base);
  const cache = createMemoryCache({ now: () => t });
  const cached = withCacheAside(source, { cache, namespace: 'notes', ttlMs: 1000, staleMs: 500, now: () => t });

  assert.equal((await cached.get('n1')).title, '报价单 1');
  assert.equal(calls.get, 1);
  assert.equal((await cached.get('n1')).title, '报价单 1');
  assert.equal(calls.get, 1, '命中不再回源');

  await base.save({ id: 'n1', projectId: 'p1', category: 'a', title: '后台新值', at: 100, pinned: true, score: 5 });
  // 新鲜窗口内仍返回旧缓存（缓存一致性预期：写后失效之前的读由缓存承担）
  assert.equal((await cached.get('n1')).title, '报价单 1');

  t = 1000; // 进入 stale 窗口 [1000, 1500)
  const stale = await cached.get('n1');
  assert.equal(stale.title, '报价单 1', 'stale 窗口立即返回旧值兜底');
  assert.equal(calls.get, 2, '后台触发一次刷新');
  await cached.flush();
  const after = await cached.get('n1');
  assert.equal(after.title, '后台新值');
  assert.equal(calls.get, 2, '刷新后命中新值不再回源');

  // 同键并发 stale 刷新合并
  t = 2000;
  await base.save({ id: 'n1', projectId: 'p1', category: 'a', title: '再新值', at: 100, pinned: true, score: 5 });
  const [r1, r2] = await Promise.all([cached.get('n1'), cached.get('n1')]);
  assert.equal(r1.title, '后台新值');
  assert.equal(r2.title, '后台新值');
  await cached.flush();
  assert.equal(calls.get, 3, '两次并发读只触发一次回源');

  // 超过 staleUntil（600→3000 填充，staleUntil=3500）→ 过期未命中，同步回源
  t = 3600;
  const fresh = await cached.get('n1');
  assert.equal(fresh.title, '再新值');
  assert.equal(calls.get, 4);
  const counters = await cached.flush();
  assert.equal(counters.staleHits, 3, '并发两次 stale 读各计一次兜底返回');
  assert.equal(counters.refreshes, 2, '并发同键只合并刷新一次');
});

test('cache-aside：后台刷新失败保留旧值并计数，不抛未处理错误', async () => {
  let t = 0;
  let failNext = false;
  let sourceGets = 0;
  const base = createMemoryDataSource({ table: contractTable });
  await base.save(structuredClone(seedNotes[0]));
  const flaky = {
    get: async (id) => {
      sourceGets += 1;
      if (failNext) throw new Error('临时抖动');
      return base.get(id);
    },
    list: (q) => base.list(q),
    save: (e, o) => base.save(e, o),
    remove: (id) => base.remove(id),
  };
  const cache = createMemoryCache({ now: () => t });
  const cached = withCacheAside(flaky, { cache, namespace: 'notes', ttlMs: 100, staleMs: 100, now: () => t });
  await cached.get('n1');
  failNext = true;
  t = 150;
  assert.equal((await cached.get('n1')).id, 'n1', '刷新失败期间仍可读旧值');
  const counters = await cached.flush();
  assert.equal(counters.refreshFailures, 1);
  assert.equal(sourceGets, 2);
  failNext = false;
  t = 180;
  assert.equal((await cached.get('n1')).id, 'n1');
  await cached.flush();
  assert.equal((await cached.flush()).refreshFailures, 1);
  t = 400; // 超出 staleUntil（180 填充 → staleUntil=380），旧值不再返回，重新回源
  assert.equal((await cached.get('n1')).id, 'n1');
  assert.equal(sourceGets, 4);
});

test('cache-aside：写先落库再失效（item＋list），禁 dual-write；库写失败不失效', async () => {
  let t = 0;
  const base = createMemoryDataSource({ table: contractTable });
  await base.save(structuredClone(seedNotes[0]));
  const { source, calls } = spySource(base);
  const rawCache = createMemoryCache({ now: () => t });
  let cacheSets = 0;
  let cacheInvalidates = 0;
  const cache = {
    get: (key) => rawCache.get(key),
    set: async (key, value, ttlMs) => { cacheSets += 1; return rawCache.set(key, value, ttlMs); },
    invalidate: async (pattern) => { cacheInvalidates += 1; return rawCache.invalidate(pattern); },
  };
  const cached = withCacheAside(source, { cache, namespace: 'notes', ttlMs: 1000, staleMs: 0, now: () => t });

  const order = [];
  const originalSave = source.save;
  source.save = async (...args) => { order.push('db-write'); return originalSave(...args); };
  const originalInvalidate = cache.invalidate;
  cache.invalidate = async (pattern) => { order.push('cache-invalidate'); return originalInvalidate(pattern); };
  // 先把 get 与 list 都填进缓存
  await cached.get('n1');
  await cached.list({ where: { projectId: 'p1' } });
  assert.equal(calls.get, 1);
  assert.equal(calls.list, 1);

  const setsBeforeSave = cacheSets;
  const n2 = structuredClone(seedNotes[1]);
  await cached.save(n2);
  assert.equal(cacheSets, setsBeforeSave, 'save 期间不得写缓存（禁 dual-write）');
  assert.deepEqual(order, ['db-write', 'cache-invalidate', 'cache-invalidate'], '先写库成功再失效（item＋list 模式）');
  assert.equal(cacheInvalidates >= 2, true);

  assert.equal((await cached.get('n2')).id, 'n2', '写后缓存未命中 → 回源拿到新行');
  const list = await cached.list({ where: { projectId: 'p1' } });
  assert.deepEqual(list.rows.map((r) => r.id), ['n1', 'n2'], 'list 缓存已被失效并回源');
  assert.equal(calls.list, 2);

  await cached.remove('n2');
  assert.equal(await cached.get('n2'), null);

  // 库写失败：缓存完全不失效，仍直接命中旧值
  const failing = {
    ...source,
    save: async () => { throw new Error('库写失败'); },
  };
  const cachedFailing = withCacheAside(failing, { cache: rawCache, namespace: 'notes', ttlMs: 1000, now: () => t });
  const getsBefore = calls.get;
  await assert.rejects(() => cachedFailing.save(structuredClone(seedNotes[2])), /库写失败/);
  assert.equal((await cachedFailing.get('n1')).id, 'n1');
  assert.equal(calls.get, getsBefore, '库写失败不动缓存，仍命中旧值');
});

test('cache-aside：list 查询按条件缓存、null 不缓存；事务提交后整域失效、回滚不失效', async () => {
  let t = 0;
  const base = createMemoryDataSource({ table: contractTable });
  await base.save(structuredClone(seedNotes[0]));
  const { source, calls } = spySource(base);
  const cache = createMemoryCache({ now: () => t });
  const cached = withCacheAside(source, { cache, namespace: 'notes', ttlMs: 1000, staleMs: 0, now: () => t });

  assert.deepEqual((await cached.list({ where: { projectId: 'p1' } })).rows.map((r) => r.id), ['n1']);
  assert.deepEqual((await cached.list({ where: { projectId: 'p2' } })).rows, []);
  assert.deepEqual((await cached.list({ where: { projectId: 'p1' } })).rows.map((r) => r.id), ['n1']);
  assert.equal(calls.list, 2, '不同查询条件各自建键；同条件命中');

  assert.equal(await cached.get('missing'), null);
  assert.equal(await cached.get('missing'), null);
  assert.equal(calls.get, 2, 'null 不缓存，避免把缺失当命中');

  // 事务提交后：namespace:* 全部失效
  await cached.list({ where: { projectId: 'p1' } });
  assert.equal(calls.list, 2);
  await cached.transaction(async (tx) => {
    await tx.save(structuredClone(seedNotes[1]));
  });
  assert.deepEqual((await cached.list({ where: { projectId: 'p1' } })).rows.map((r) => r.id), ['n1', 'n2']);
  assert.equal(calls.list, 3, '事务提交后 list 缓存被失效');

  // 事务回滚：不失效，缓存仍命中
  const listBefore = calls.list;
  await assert.rejects(() => cached.transaction(async (tx) => {
    await tx.save(structuredClone(seedNotes[2]));
    throw new Error('回滚');
  }), /回滚/);
  assert.deepEqual((await cached.list({ where: { projectId: 'p1' } })).rows.map((r) => r.id), ['n1', 'n2']);
  assert.equal(calls.list, listBefore, '回滚后缓存未被失效，仍命中');
  assert.equal(await base.get('n3'), null, '回滚后库里无 n3');
});

test('能力如实透出＋命名空间隔离＋与 E01 仓储组合', async () => {
  let t = 0;
  const cache = createMemoryCache({ now: () => t, maxEntries: 100 });

  // memory 源：无 select 能力 → 装饰器也不挂；有 transaction → 透出
  const mem = createMemoryDataSource({ table: contractTable });
  await mem.save(structuredClone(seedNotes[0]));
  const wrappedMem = withCacheAside(mem, { cache, namespace: 'notes', ttlMs: 100, now: () => t });
  assert.equal(wrappedMem.select, undefined);
  assert.equal(typeof wrappedMem.transaction, 'function');
  assert.equal(typeof wrappedMem.flush, 'function');

  // sqlite 源：有 select 能力 → 透出且直接走底层（不缓存、不伪称命中）
  const sql = createSqliteStore();
  try {
    await createContractTable(sql);
    const sqlSource = createSqlDataSource({ sql, table: contractTable });
    await sqlSource.save(structuredClone(seedNotes[0]));
    let bypass = 0;
    const wrappedSql = withCacheAside({
      ...sqlSource,
      select: (spec) => { bypass += 1; return sqlSource.select(spec); },
    }, { cache, namespace: 'sqlnotes', ttlMs: 100, now: () => t });
    const page = await wrappedSql.select({ limit: 10 });
    assert.equal(page.engine, 'sql');
    assert.equal(bypass, 1);
    assert.equal((await wrappedSql.flush()).bypasses, 1);
  } finally {
    sql.close();
  }

  // 命名空间隔离：A 的写失效不影响 B
  const baseA = createMemoryDataSource({ table: contractTable });
  await baseA.save(structuredClone(seedNotes[0]));
  const { source: spyA, calls } = spySource(baseA);
  const a = withCacheAside(spyA, { cache, namespace: 'a', ttlMs: 1000, now: () => t });
  const b = withCacheAside(spyA, { cache, namespace: 'b', ttlMs: 1000, now: () => t });
  await a.get('n1');
  await b.get('n1');
  assert.equal(calls.get, 2);
  await a.save({ ...structuredClone(seedNotes[0]), title: 'A 更新' });
  assert.equal((await b.get('n1')).title, '报价单 1', 'A 的写失效不影响 B 的缓存');
  assert.equal(calls.get, 2);
  assert.equal((await a.get('n1')).title, 'A 更新', 'A 自己的缓存已失效并回源');
  assert.equal(calls.get, 3);

  // 与 E01 仓储组合：仓储包在缓存装饰器外，能力与聚合名照常
  const repo = createRepository({ aggregate: 'notes', source: withCacheAside(mem, { cache, namespace: 'repo', ttlMs: 1000, now: () => t }) });
  assert.equal(repo.aggregateName, 'notes');
  assert.equal((await repo.get('n1')).id, 'n1');
  await repo.save(structuredClone(seedNotes[3]));
  assert.deepEqual((await repo.list()).rows.map((r) => r.id), ['n1', 'n4']);
});

test('参数校验：坏 source / 坏 cache / 坏 ttlMs / 坏 namespace 直接报错', () => {
  const cache = createMemoryCache();
  const mem = createMemoryDataSource();
  assert.throws(() => withCacheAside({ get() {} }, { cache, ttlMs: 10 }), /DataSource 形状/);
  assert.throws(() => withCacheAside(mem, { ttlMs: 10 }), /Cache 端口/);
  assert.throws(() => withCacheAside(mem, { cache, ttlMs: 0 }), /ttlMs/);
  assert.throws(() => withCacheAside(mem, { cache, ttlMs: 10, staleMs: -1 }), /staleMs/);
  assert.throws(() => withCacheAside(mem, { cache, ttlMs: 10, namespace: ' ' }), /namespace/);
  assert.throws(() => withCacheAside(mem, { cache, ttlMs: 10, now: 123 }), /now/);
});