import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCrudApplication, createStoreRegistry, defineRoutes, createSystemAdminBridge,
  createAuthPolicy, createSessionActorResolver,
} from '../src/index.mjs';
import { systemAdminContracts } from '#b07';
import { createMemoryAuth, buildSessionCookie } from '#f04';
import { createMemoryDataSource } from '#e04';

const defaultRolePermissions = {
  admin: ['*'],
  sales: ['customers:list', 'customers:add', 'orders:list', 'orders:pay'],
  viewer: ['customers:list'],
};

function fieldsFor(contract) {
  const names = contract.fields.filter((f) => f.persist !== false).map((f) => f.name);
  const out = ['id', ...names, 'tenantId'];
  if (contract.softDelete) out.push(contract.softDelete.deletedField, contract.softDelete.deletedAtField);
  if (contract.timestamps) out.push(contract.timestamps.createdAt, contract.timestamps.updatedAt);
  if (!contract.readOnly) out.push('version');
  return out;
}

async function setup() {
  const sources = {};
  for (const contract of systemAdminContracts) {
    const raw = createMemoryDataSource({ versioned: !contract.readOnly });
    sources[contract.name] = { fields: fieldsFor(contract), get: (id) => raw.get(id), list: (q) => raw.list(q), save: (e, o) => raw.save(e, o), remove: (id) => raw.remove(id) };
  }
  const registry = createStoreRegistry(systemAdminContracts.map((c) => ({ name: c.name, kind: 'primary', engine: 'memory', source: sources[c.name] })));
  const routes = defineRoutes(Object.fromEntries(systemAdminContracts.map((c) => [c.name, { store: c.name, tenantKey: 'tenantId' }])), registry);
  const auth = createMemoryAuth({ rolePermissions: defaultRolePermissions, passwordIterations: 30 });
  await auth.initAdmin('admin', '123456');
  const login = await auth.login('admin', '123456');
  const adminCookie = buildSessionCookie(login.token);
  let systemAdmin = null;
  let seq = 0;
  const app = createCrudApplication({
    contracts: systemAdminContracts,
    registry, routes,
    ids: { newId: () => `s${++seq}` },
    clock: { now: () => 1700000000000 + seq },
    policy: createAuthPolicy({ authService: auth }),
    audit: { record: async () => {} },
    events: { emit: async () => {} },
    files: { exists: async () => true },
    resolveActor: createSessionActorResolver({
      authService: auth,
      userLoader: (id, req) => systemAdmin?.actorFor(id, req) ?? { id, allScope: req.headers?.['x-all-scope'] === '1' },
    }),
    resolveTenant: (req) => req.headers?.['x-tenant'],
    afterAction: (info) => systemAdmin?.observe(info),
  });
  systemAdmin = createSystemAdminBridge({
    app, auth, tenant: 't1', defaultRolePermissions,
    contracts: systemAdminContracts,
    menuSeedFor: (contract) => [{ id: contract.name, code: `menu:${contract.name}`, label: contract.title, type: 'menu', path: `/?resource=${contract.name}`, permission: `${contract.name}:list` }],
  });
  const synced = await systemAdmin.syncFromAuth({ adminCookie, tenant: 't1', actor: systemAdmin.bootstrapActor });
  const boot = await systemAdmin.bootstrap({ tenant: 't1', actor: systemAdmin.bootstrapActor });
  return { app, auth, adminCookie, systemAdmin, synced, boot, sources };
}

test('S28 系统域桥：同步 F04 账户、空租户种子、角色权限热刷新', async () => {
  const { app, auth, systemAdmin, synced, boot } = await setup();
  assert.equal(synced.accounts, 1);
  assert.equal(synced.created, 1);
  assert.deepEqual(boot.counts.roles, { created: 3 });
  assert.equal(boot.counts.menus.created, systemAdminContracts.length);
  assert.equal(boot.counts.organizations.created, 1);
  assert.equal(boot.counts.departments.created, 1);
  assert.equal(boot.counts.parameters.created, 2);
  assert.equal(boot.counts.dictionaries.created, 1);
  assert.equal(boot.counts.templates.created, 1);
  const again = await systemAdmin.bootstrap({ tenant: 't1', actor: systemAdmin.bootstrapActor });
  assert.equal(again.counts.roles.created, 0);
  assert.equal(again.counts.menus.created, 0);

  const authUsers = await auth.listUsers(buildSessionCookie((await auth.login('admin', '123456')).token));
  const adminId = authUsers.find((u) => u.account === 'admin').id;
  const actor = systemAdmin.actorFor(adminId, { headers: {} });
  assert.equal(actor.role, 'admin');
  assert.deepEqual(actor.perms, ['*']);
  assert.equal(actor.allScope, true);

  const roles = await app.dispatchAs({ resource: 'roles', action: 'page', actor: systemAdmin.bootstrapActor, tenant: 't1', payload: {} });
  const sales = roles.body.rows.find((r) => r.code === 'sales');
  const updated = await app.dispatchAs({
    resource: 'roles', action: 'update', actor: systemAdmin.bootstrapActor, tenant: 't1',
    payload: { id: sales.id, version: sales.version, values: { permissions: ['customers:list'] } },
  });
  assert.equal(updated.status, 200);
  const afterRole = await app.dispatchAs({
    resource: 'roles', action: 'page', actor: systemAdmin.bootstrapActor, tenant: 't1', payload: {},
  });
  const refreshed = afterRole.body.rows.find((r) => r.code === 'sales');
  assert.deepEqual(refreshed.permissions, ['customers:list']);
  const canEdit = await app.dispatchAs({
    resource: 'roles', action: 'page', actor: systemAdmin.bootstrapActor, tenant: 't1', payload: {},
  });
  assert.equal(canEdit.status, 200);
});

test('S28 系统域桥：用户新建/角色同步/禁用会话失效/改密/只读审计/租户隔离', async () => {
  const { app, auth, adminCookie, systemAdmin } = await setup();
  const created = await systemAdmin.createUser({
    adminCookie, actor: systemAdmin.bootstrapActor, tenant: 't1',
    values: { account: 'alice', name: 'Alice', role: 'sales', status: 'active', password: 'secret1' },
  });
  assert.equal(created.account, 'alice');
  assert.equal('password' in created, false);
  const page = await app.dispatchAs({ resource: 'users', action: 'page', actor: systemAdmin.bootstrapActor, tenant: 't1', payload: {} });
  assert.equal(JSON.stringify(page.body).includes('secret1'), false);
  assert.equal(JSON.stringify(page.body).includes('password'), false);

  const login1 = await auth.service.login({ email: 'alice', password: 'secret1' });
  assert.ok(login1?.token, '新建用户可登录');
  const actor1 = systemAdmin.actorFor(login1.userId, { headers: {} });
  assert.equal(actor1.account, 'alice');
  assert.equal(actor1.allScope, false);
  assert.deepEqual(actor1.perms, defaultRolePermissions.sales);

  const v1 = (await app.dispatchAs({ resource: 'users', action: 'info', actor: systemAdmin.bootstrapActor, tenant: 't1', payload: { id: created.id } })).body.version;
  const toViewer = await systemAdmin.updateUser({
    adminCookie, actor: systemAdmin.bootstrapActor, tenant: 't1',
    payload: { id: created.id, version: v1, values: { role: 'viewer' } },
  });
  assert.equal(toViewer.role, 'viewer');
  assert.deepEqual(systemAdmin.actorFor(login1.userId, { headers: {} }).perms, defaultRolePermissions.viewer);

  const v2 = toViewer.version;
  const disabled = await systemAdmin.updateUser({
    adminCookie, actor: systemAdmin.bootstrapActor, tenant: 't1',
    payload: { id: created.id, version: v2, values: { status: 'disabled' } },
  });
  assert.equal(disabled.status, 'disabled');
  assert.equal(systemAdmin.actorFor(login1.userId, { headers: {} }), null);
  assert.equal(await auth.service.resolveSession(login1.token), null, '禁用后旧会话失效');

  const v3 = disabled.version;
  const enabled = await systemAdmin.updateUser({
    adminCookie, actor: systemAdmin.bootstrapActor, tenant: 't1',
    payload: { id: created.id, version: v3, values: { status: 'active', password: 'newpass1' } },
  });
  assert.equal(enabled.status, 'active');
  assert.equal('password' in enabled, false);
  assert.equal(await auth.service.login({ email: 'alice', password: 'secret1' }), null, '旧口令失效');
  const login2 = await auth.service.login({ email: 'alice', password: 'newpass1' });
  assert.ok(login2?.token, '新口令可登录');

  await assert.rejects(() => systemAdmin.createUser({
    adminCookie, actor: systemAdmin.bootstrapActor, tenant: 't1',
    values: { account: 'alice', name: '重复', role: 'viewer', password: 'secret1' },
  }), (e) => Boolean(e.fields?.account));

  const auditAdd = await app.dispatchAs({ resource: 'audit-logs', action: 'add', actor: systemAdmin.bootstrapActor, tenant: 't1', payload: { resource: 'x', action: 'y' } });
  assert.equal(auditAdd.status, 403);
  const auditRemove = await app.dispatchAs({ resource: 'audit-logs', action: 'remove', actor: systemAdmin.bootstrapActor, tenant: 't1', payload: { id: 'a1' } });
  assert.equal(auditRemove.status, 403);

  const t2 = await systemAdmin.bootstrap({ tenant: 't2', actor: systemAdmin.bootstrapActor });
  assert.equal(t2.tenant, 't2');
  assert.equal(t2.counts.roles.created, 3);
  assert.notEqual(t2.deptRootId, 'undefined');
  const t1Menus = await app.dispatchAs({ resource: 'menus', action: 'page', actor: systemAdmin.bootstrapActor, tenant: 't1', payload: { pageSize: 200 } });
  const t2Menus = await app.dispatchAs({ resource: 'menus', action: 'page', actor: systemAdmin.bootstrapActor, tenant: 't2', payload: { pageSize: 200 } });
  assert.equal(t1Menus.body.rows.every((m) => m.tenantId === 't1'), true);
  assert.equal(t2Menus.body.rows.every((m) => m.tenantId === 't2'), true);
  assert.equal(t2Menus.body.total, systemAdminContracts.length);

  const removed = await systemAdmin.removeUser({ adminCookie, actor: systemAdmin.bootstrapActor, tenant: 't1', payload: { id: created.id, version: enabled.version } });
  assert.equal(removed.ok, true);
  assert.equal(systemAdmin.actorFor(login2.userId, { headers: {} }), null);
  assert.equal(await auth.service.resolveSession(login2.token), null, '删除后旧会话失效');
});
