// I03 形态端到端：登录 → CRUD → 审计，按部署形态分组接线。
//  - full-server（paas/vm/container 一类有常驻服务端进程的开发期替身）：进程内 C05 装配，内存数据源，全链路实测。
//  - serverless（函数形态）：函数入口与 KV/远程绑定、审计落库接线未就位，显式 skip 并注明依赖卡，不冒充覆盖。
// 形态口径唯一源：delivery/I05_deploy/kinds/*.yaml；C05 profileFor 登记各形态宿主能力画像
// （runtime/persistent/localState/provides/forbiddenEngines），画像只描述宿主能力，不绑定具体适配器。
import test from 'node:test';
import assert from 'node:assert/strict';
import { defineResourceContract } from '#b07';
import { createMemoryDataSource } from '#e04';
import { createMemoryAuth, buildSessionCookie } from '#f04';
import {
  createCrudApplication,
  createStoreRegistry,
  defineRoutes,
  createSessionActorResolver,
  createAuthPolicy,
  profileFor,
} from '#c05';
import { CrudClient } from '#a06';

const contract = defineResourceContract({
  name: 'materials',
  title: '装修材料',
  fields: [
    { name: 'name', label: '名称', type: 'string', required: true, query: 'like', searchable: true },
    { name: 'spec', label: '规格', type: 'string', required: true, query: 'eq' },
    { name: 'qty', label: '数量', type: 'number', required: true, min: 0 },
    { name: 'ownerId', label: '归属人', type: 'string', default: 'u1', query: 'eq' },
  ],
  timestamps: true,
  audit: true,
  dataScope: { ownerField: 'ownerId' },
});

function makeFetch(app, token) {
  const auth = token ? { cookie: buildSessionCookie(token) } : {};
  return async (url, init) => {
    const res = await app.handle({
      action: url.replace(/^\/+/, ''),
      method: init.method,
      headers: { ...(init.headers ?? {}), ...auth },
      body: init.body,
    });
    return {
      ok: res.status >= 200 && res.status < 300,
      status: res.status,
      text: async () => (res.body === undefined ? '' : JSON.stringify(res.body)),
    };
  };
}

test('形态画像：常驻 / 无状态 / 静态三类宿主能力口径与 I05 六形态一致', () => {
  const provides = (kind) => profileFor(kind).provides;
  const has = (kind, cap) => provides(kind).includes(cap);

  for (const kind of ['paas', 'vm', 'container']) {
    const profile = profileFor(kind);
    assert.equal(profile.runtime, true, `${kind} 是常驻服务端形态`);
    assert.equal(profile.persistent, true, `${kind} 进程跨请求常驻`);
    assert.ok(has(kind, 'persistent-process'), `${kind} 提供常驻进程能力`);
  }

  const edge = profileFor('edge');
  assert.equal(edge.runtime, true, '边缘形态有请求接入进程');
  assert.ok(has('edge', 'request-scoped'), '边缘形态请求级无状态');
  assert.ok(has('edge', 'edge-isolate'), '边缘形态隔离运行时');
  assert.ok(edge.forbiddenEngines.includes('sqlite'), '边缘隔离运行时禁 node:sqlite');

  const serverless = profileFor('serverless');
  assert.equal(serverless.runtime, true, '函数形态有请求接入进程');
  assert.ok(has('serverless', 'request-scoped'), '函数形态请求级无状态');
  assert.ok(has('serverless', 'function-handler'), '函数形态提供 handler 入口');

  const statik = profileFor('static');
  assert.equal(statik.runtime, false, '静态形态不装配应用根');
  assert.deepEqual(statik.provides, [], '静态形态不提供运行时能力');
});

test('full-server 形态替身：F04 登录 → 增/查/改/删 → 审计逐条落记录', async () => {
  const source = createMemoryDataSource({ versioned: true });
  const registry = createStoreRegistry([{ name: 'main', kind: 'primary', engine: 'memory', source }]);
  const routes = defineRoutes({ materials: { store: 'main' } }, registry);

  const auth = createMemoryAuth({ rolePermissions: { admin: ['*'] }, passwordIterations: 50 });
  await auth.initAdmin('admin', '123456');

  const audits = [];
  let seq = 0;
  const app = createCrudApplication({
    contracts: [contract],
    registry,
    routes,
    ids: { newId: () => `m${++seq}` },
    clock: { now: () => 10000 + seq },
    policy: createAuthPolicy({ authService: auth }),
    audit: { record: (entry) => audits.push(entry) },
    resolveActor: createSessionActorResolver({ authService: auth, userLoader: (id) => ({ id, allScope: true }) }),
  });

  const token = (await auth.login('admin', '123456')).token;
  const client = new CrudClient({ baseUrl: '/api', resource: 'materials', fetchImpl: makeFetch(app, token) });

  const created = await client.add({ name: '铜线', spec: '2.5 平方', qty: 50, ownerId: 'u1' });
  assert.equal(created.id, 'm1');
  assert.equal(created.version, 1);

  const listed = await client.page({ page: 1, pageSize: 10 });
  assert.equal(listed.total, 1);

  const updated = await client.update(created.id, { qty: 80 }, { version: 1 });
  assert.equal(updated.version, 2);

  await client.remove(created.id, { version: 2 });
  assert.equal((await client.page({})).total, 0);

  assert.deepEqual(audits.map((a) => a.action), ['add', 'update', 'remove']);
  for (const entry of audits) {
    assert.equal(entry.resource, 'materials');
    assert.ok(entry.user, '审计记录带操作者');
    assert.ok(typeof entry.at === 'number', '审计记录带时间戳');
  }
});

test('serverless 形态：登录 → CRUD → 审计（待函数入口与 KV/远程绑定接线）', {
  skip: '依赖部署形态卡：serverless 函数入口、KV/远程数据源绑定与审计落库接线就位后启用；当前显式 skip，不计入已覆盖',
}, async () => {
  // 接线后同 full-server 链路：函数入口接收请求 → 远程/KV 数据源 CRUD → 审计落库并逐条断言。
});
