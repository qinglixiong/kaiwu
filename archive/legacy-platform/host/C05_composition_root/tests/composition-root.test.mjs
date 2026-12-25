/**
 * C05 装配根单测：按部署形态装配、多源并存、生命周期、换引擎/换形态业务 0 改动。
 * 全部用假适配器（内存 store/假时钟/顺序 ID），不启数据库。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { composeApplication } from '../src/composition-root.mjs';
import { isCompositionError } from '../src/errors.mjs';
import { AggregateRoot } from '#d02';
import { InvariantViolation, invariant } from '#d06';
import { ConflictError } from '#d06';
import { AggregateUseCase } from '#c01';

// 测试用假适配器目录：每个 store 适配器返回 DataSource + 生命周期钩子，全部调用记入 log
function createCatalog(log = [], instances = {}) {
  let seq = 0;
  const makeSource = (label) => {
    const records = new Map(); // id -> { entity, version }
    const calls = [];
    const source = {
      fields: ['id', 'title'],
      calls,
      records,
      async get(id) { calls.push(['get', id]); const r = records.get(id); return r ? r.entity : null; },
      async list() { calls.push(['list']); return { rows: [...records.values()].map((r) => r.entity) }; },
      async save(entity, options) {
        calls.push(['save', entity.id, options?.expectVersion]);
        const existing = records.get(entity.id);
        if (!existing) { records.set(entity.id, { entity, version: 1 }); return; }
        if (options?.expectVersion !== undefined && existing.version !== options.expectVersion) {
          throw new ConflictError(`${entity.id} 已被其他写入更新`, options.expectVersion, existing.version);
        }
        existing.entity = entity;
        existing.version += 1;
      },
      async remove(id) { calls.push(['remove', id]); records.delete(id); },
    };
    instances[label] = source;
    return source;
  };
  const hooks = (name) => ({
    init() { log.push(`${name}:init`); },
    start() { log.push(`${name}:start`); },
    stop() { log.push(`${name}:stop`); },
    dispose() { log.push(`${name}:dispose`); },
  });
  return {
    instances,
    adapters: {
      clock: { system: () => ({ now: () => 1700000000000 }) },
      ids: { uuid: () => ({ newId: () => `id-${++seq}` }) },
      logger: { json: () => ({ info() {}, warn() {}, error() {} }) },
      stores: {
        sql: { factory: (ctx) => ({ source: makeSource(`${ctx.name}:sql`), ...hooks(`store:${ctx.name}`) }), requires: ['sqlite'], requiresCaps: {}, tags: ['writable', 'transaction', 'versionedWrites'], default: true },
        remote: { factory: (ctx) => ({ source: makeSource(`${ctx.name}:remote`), ...hooks(`store:${ctx.name}`) }), requires: ['network'], requiresCaps: {}, tags: ['writable'] },
        cache: { factory: () => ({ ports: { cache: { get: () => null, set() {}, invalidate() {} } }, init() { log.push('cache:init'); } }), tags: ['cache'] },
        object: { factory: () => ({ ports: { objectStorage: { put() {}, get() {}, signedUrl: () => 'u', remove() {} } } }), tags: ['object'] },
        failingStart: {
          factory: (ctx) => ({
            source: makeSource(`${ctx.name}:bad`),
            init() { log.push('bad:init'); },
            start() { log.push('bad:start'); throw new Error('启动失败：连接不上'); },
            stop() { log.push('bad:stop'); },
            dispose() { log.push('bad:dispose'); },
          }),
          tags: ['writable', 'transaction', 'versionedWrites'],
        },
      },
      auth: {
        local: { factory: () => ({ service: { kind: 'local', login: () => true }, ...hooks('auth') }), requires: ['local-fs'], requiresCaps: {}, tags: ['local-password', 'session'], default: true },
        remote: { factory: () => ({ service: { kind: 'remote', login: () => true } }), requires: ['network'], requiresCaps: {}, tags: ['session'] },
      },
      mail: {
        smtp: { factory: () => ({ kind: 'smtp', send: () => true }), requires: ['network'], requiresCaps: {}, tags: ['outbound-tcp'], default: true },
        http: { factory: () => ({ kind: 'http', send: () => true }), requires: ['network'], requiresCaps: {}, tags: ['outbound-http'] },
      },
    },
  };
}

test('未知/不可运行部署形态直接拒绝（static 无服务端进程，不硬装配）', async () => {
  const { adapters } = createCatalog();
  await assert.rejects(() => composeApplication({ deployment: 'mars', adapters }), (e) => isCompositionError(e) && e.code === 'DEPLOYMENT_UNKNOWN');
  await assert.rejects(() => composeApplication({ deployment: 'static', adapters }), (e) => isCompositionError(e) && e.code === 'DEPLOYMENT_NOT_RUNNABLE');
});

test('按部署形态经兼容性检查选适配器：常驻形态可选本地 SQL/本地认证；无状态形态本地件不兼容；config 改一处换引擎', async () => {
  const config = { routes: { notes: 'primary' } };
  for (const kind of ['paas', 'vm', 'container']) {
    const { adapters } = createCatalog();
    const app = await composeApplication({ deployment: kind, adapters, config });
    assert.equal(app.deployment, kind);
    assert.deepEqual(app.wiring.stores.map((s) => s.adapter), ['sql'], `${kind} 兼容件选中本地 SQL store`);
    assert.deepEqual(app.wiring.services, { auth: 'local', mail: 'smtp' }, `${kind} 兼容件选中本地认证/默认邮件`);
    assert.equal(app.services.auth.kind, 'local');
    assert.equal(typeof app.services.auth.login, 'function');
    assert.equal(app.services.mail.kind, 'smtp');
  }
  for (const kind of ['edge', 'serverless']) {
    const { adapters } = createCatalog();
    const app = await composeApplication({ deployment: kind, adapters, config });
    assert.deepEqual(app.wiring.stores.map((s) => s.adapter), ['remote'], `${kind} 本地 SQL 件不兼容，选远程数据源`);
    assert.equal(app.wiring.services.auth, 'remote', `${kind} 本地认证件不兼容，选远程认证`);
    assert.ok(['smtp', 'http'].includes(app.wiring.services.mail), `${kind} 邮件通道取兼容的网络件`);
    assert.equal(app.services.auth.kind, 'remote');
  }

  // 换数据库引擎：只改 config.adapters.store 一处，其它装配与业务调用面不变
  const { adapters } = createCatalog();
  const swapped = await composeApplication({ deployment: 'vm', adapters, config: { ...config, adapters: { store: 'remote' } } });
  assert.deepEqual(swapped.wiring.stores.map((s) => s.adapter), ['remote']);
  assert.equal(swapped.registry.engineOf('primary'), 'remote');
  assert.equal(typeof swapped.context.source, 'function');

  // 可选适配器缺席即跳过（调用方判空）；显式点名却缺实现则红灯
  const kernelOnly = createCatalog();
  delete kernelOnly.adapters.auth;
  delete kernelOnly.adapters.mail;
  const lean = await composeApplication({ deployment: 'vm', adapters: kernelOnly.adapters, config });
  assert.deepEqual(lean.services, {}, '未提供的可选服务不强制装配');
  await assert.rejects(
    () => composeApplication({ deployment: 'vm', adapters: kernelOnly.adapters, config: { ...config, adapters: { auth: 'local' } } }),
    (e) => e.code === 'ADAPTER_MISSING',
  );
  // 显式点名不兼容的本地件：边缘运行时装不上本地 SQL 引擎
  const edgeOnly = createCatalog();
  await assert.rejects(
    () => composeApplication({ deployment: 'edge', adapters: edgeOnly.adapters, config: { ...config, stores: [{ name: 'primary', kind: 'primary', adapter: 'sql', engine: 'sqlite' }] } }),
    (e) => e.code === 'ADAPTER_INCOMPATIBLE',
  );
  // 缺省且无任何兼容 store 件 → 红灯
  const noStore = createCatalog();
  delete noStore.adapters.stores;
  await assert.rejects(() => composeApplication({ deployment: 'vm', adapters: noStore.adapters, config }), (e) => e.code === 'ADAPTER_INCOMPATIBLE');
  await assert.rejects(() => composeApplication({ deployment: 'vm', adapters: createCatalog().adapters, config: { ...config, stores: [] } }), (e) => e.code === 'NO_STORES');
});

test('多源并存接线：primary + cache + object 三源；专用端口经 registry 判空取用；未知集合拒绝', async () => {
  const { adapters, instances } = createCatalog();
  const app = await composeApplication({
    deployment: 'vm',
    adapters,
    config: {
      adapters: { auth: null, mail: null },
      stores: [
        { name: 'primary', kind: 'primary', adapter: 'sql', engine: 'sqlite' },
        { name: 'cache', kind: 'cache', adapter: 'cache', engine: 'memory-cache' },
        { name: 'files', kind: 'object', adapter: 'object', engine: 'local-fs' },
      ],
      routes: { notes: { store: 'primary' } },
      allowRelations: [['primary', 'cache']],
    },
  });
  assert.deepEqual(app.registry.descriptors().map((d) => `${d.name}:${d.kind}:${d.engine}`), [
    'primary:primary:sqlite',
    'cache:cache:memory-cache',
    'files:object:local-fs',
  ]);
  const notes = app.context.source('notes');
  await notes.save({ id: 'n1', title: '多源' });
  assert.equal(instances['primary:sql'].calls.some(([op]) => op === 'save'), true, '集合路由到 primary store');
  assert.equal(typeof app.registry.portOf('cache', 'cache').get, 'function', '缓存专用端口可取');
  assert.equal(typeof app.registry.portOf('files', 'objectStorage').signedUrl, 'function', '对象存储专用端口可取');
  assert.equal(app.registry.portOf('primary', 'cache'), undefined, '未实现端口判空');
  assert.equal(app.policy.allowRelation('primary', 'cache'), true, '显式声明的跨库关系放行');
  assert.equal(app.policy.allowRelation('primary', 'files'), false, '未声明跨库关系默认禁止');
  assert.throws(() => app.context.source('ghost'), (e) => e.code === 'ROUTE_NOT_FOUND');
  // 装配上下文只暴露 D08 AssemblyContext 四件，不向业务泄露部署开关/适配器实例
  assert.deepEqual(Object.keys(app.context).sort(), ['clock', 'ids', 'logger', 'source']);
  assert.equal(Object.isFrozen(app.context), true);
});

test('多源路由经装配根生效：读写分离 + 读意图/写意图由 hint 决定', async () => {
  const { adapters, instances } = createCatalog();
  const app = await composeApplication({
    deployment: 'vm',
    adapters,
    config: {
      adapters: { auth: null, mail: null },
      stores: [
        { name: 'primary', kind: 'primary', adapter: 'sql' },
        { name: 'replica', kind: 'replica', adapter: 'remote' },
      ],
      routes: { notes: { readStore: 'replica', writeStore: 'primary' } },
    },
  });
  const split = app.context.source('notes');
  await split.save({ id: 'n1', title: '写到主库' });
  assert.equal(instances['primary:sql'].records.has('n1'), true, '写入落 writeStore');
  assert.equal(instances['replica:remote'].records.has('n1'), false, '写入不落 readStore');
  await split.list();
  assert.equal(instances['replica:remote'].calls.some(([op]) => op === 'list'), true, '读取走 readStore');
  const writer = app.context.source('notes', { intent: 'write' });
  await writer.save({ id: 'n2', title: '显式写' });
  assert.equal(instances['primary:sql'].records.has('n2'), true, '写意图直取 writeStore');
});

test('生命周期：init 全量 → start 全量 → running；退出反序 stop → 反序 dispose；重复调用幂等', async () => {
  const log = [];
  const { adapters } = createCatalog(log);
  const app = await composeApplication({
    deployment: 'vm',
    adapters,
    config: { adapters: { mail: null }, routes: {} },
    components: [{
      name: 'worker',
      init() { log.push('worker:init'); },
      start() { log.push('worker:start'); },
      stop() { log.push('worker:stop'); },
      dispose() { log.push('worker:dispose'); },
    }],
  });
  assert.equal(app.status().state, 'created');
  assert.equal(app.isReady(), false);
  await app.start();
  assert.equal(app.status().state, 'running');
  assert.equal(app.isReady(), true);
  assert.deepEqual(log, ['store:primary:init', 'auth:init', 'worker:init', 'store:primary:start', 'auth:start', 'worker:start']);
  await app.start(); // 幂等：不重复执行钩子
  assert.equal(log.length, 6);
  await app.stop();
  assert.equal(app.status().state, 'stopped');
  assert.equal(app.isReady(), false);
  assert.deepEqual(log.slice(6), ['worker:stop', 'auth:stop', 'store:primary:stop', 'worker:dispose', 'auth:dispose', 'store:primary:dispose']);
  await app.stop();
  assert.equal(log.length, 12, '重复 stop 不重复执行钩子');
  assert.equal(app.status().ready, false);
});

test('启动失败回滚已初始化/已启动组件并进 failed；退出失败仍清完所有组件且收敛到 stopped', async () => {
  const log = [];
  const { adapters } = createCatalog(log);
  const app = await composeApplication({
    deployment: 'vm',
    adapters,
    config: { adapters: { store: 'failingStart', auth: null, mail: null }, routes: {} },
    components: [{ name: 'tail', init() { log.push('tail:init'); }, start() { log.push('tail:start'); }, stop() { log.push('tail:stop'); }, dispose() { log.push('tail:dispose'); } }],
  });
  await assert.rejects(() => app.start(), /启动失败/);
  assert.equal(app.status().state, 'failed');
  assert.deepEqual(log, ['bad:init', 'tail:init', 'bad:start', 'bad:stop', 'bad:dispose', 'tail:dispose'], '未启动的 tail 只 dispose，不 stop');
  await app.stop();
  assert.equal(app.status().state, 'stopped');
  assert.equal(log.length, 6, 'failed 回滚后 stop 不重复清理');

  // 退出阶段某组件 stop 抛错：其余组件照常 stop/dispose，最终报 SHUTDOWN_FAILED 且状态收敛
  const log2 = [];
  const catalog2 = createCatalog(log2);
  const app2 = await composeApplication({
    deployment: 'vm',
    adapters: catalog2.adapters,
    config: { adapters: { mail: null }, routes: {} },
    components: [{ name: 'flaky', stop() { log2.push('flaky:stop'); throw new Error('关不掉'); }, dispose() { log2.push('flaky:dispose'); } }],
  });
  await app2.start();
  let shutdownErr = null;
  try { await app2.stop(); } catch (e) { shutdownErr = e; }
  assert.ok(isCompositionError(shutdownErr) && shutdownErr.code === 'SHUTDOWN_FAILED', '退出失败报 CompositionError(SHUTDOWN_FAILED)');
  assert.equal(shutdownErr.details.errors.length, 1);
  assert.equal(app2.status().state, 'stopped', '即使有钩子失败，状态仍收敛到 stopped');
  assert.ok(log2.includes('flaky:dispose') && log2.includes('store:primary:dispose') && log2.includes('store:primary:stop'), '其余组件已清理');
});

// ---------- 换引擎 / 换部署形态，业务 0 改动 ----------
class Note extends AggregateRoot {
  constructor({ id, title, version, persisted }) {
    super({ id, version, persisted });
    this.title = title;
    this.assertInvariants();
  }
  invariants() {
    return [invariant('TITLE_REQUIRED', '标题不能为空', (n) => typeof n.title === 'string' && n.title.trim().length > 0)];
  }
  retitle(title) {
    invariant('TITLE_REQUIRED', '标题不能为空', (n) => typeof n.title === 'string' && n.title.trim().length > 0).assert({ title });
    this.title = title;
    this.raise({ type: 'note.retitled', title });
    return this.title;
  }
}

/** 业务侧代码：只认识 app.context（端口）与领域对象 Note，不认识任何适配器/部署形态。 */
async function runBusinessFlow(app) {
  await app.start();
  const useCase = new AggregateUseCase({
    source: app.context.source('notes'),
    ids: app.context.ids,
    logger: app.context.logger,
    collection: 'notes',
  });
  const created = await useCase.create((id) => new Note({ id, title: '初始标题' }));
  await useCase.perform(created.id, (note) => { note.retitle('改后的标题'); });
  let rejected = null;
  try { await useCase.perform(created.id, (note) => { note.retitle('   '); }); } catch (e) { rejected = e; }
  assert.ok(rejected instanceof InvariantViolation, '非法标题被领域不变量拒绝');
  const final = await useCase.load(created.id);
  await app.stop();
  return { title: final.title, version: final.version, persisted: final.persisted };
}

test('换数据库引擎/换部署形态业务 0 改动：同一 Note 聚合与 C01 用例在三套装配上结果一致', async () => {
  const catalog = createCatalog();
  const config = { routes: { notes: { store: 'primary' } } };
  const vmSql = await composeApplication({ deployment: 'vm', adapters: catalog.adapters, config });
  const edgeRemote = await composeApplication({ deployment: 'edge', adapters: catalog.adapters, config });
  const vmRemote = await composeApplication({ deployment: 'vm', adapters: catalog.adapters, config: { ...config, adapters: { store: 'remote' } } });
  assert.notEqual(vmSql.wiring.stores[0].adapter, edgeRemote.wiring.stores[0].adapter, '两套装配确实选了不同适配器');
  const [r1, r2, r3] = [await runBusinessFlow(vmSql), await runBusinessFlow(edgeRemote), await runBusinessFlow(vmRemote)];
  assert.deepEqual(r1, { title: '改后的标题', version: 2, persisted: true });
  assert.deepEqual(r2, r1, '换部署形态（vm→edge）业务结果一致');
  assert.deepEqual(r3, r1, '同一形态只改 config.adapters.store 换引擎，业务结果一致');
});
