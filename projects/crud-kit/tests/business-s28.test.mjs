import test from 'node:test';
import assert from 'node:assert/strict';
import { createBusinessExample } from '../shared/business.mjs';
import { createBusinessHttpServer } from '../shared/business-server.mjs';

async function start() {
  const example = await createBusinessExample();
  const server = createBusinessHttpServer(example);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = async (account, password = '123456') => {
    const res = await fetch(`${base}/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ account, password }) });
    return { status: res.status, body: await res.json().catch(() => ({})), cookie: res.headers.get('set-cookie')?.split(';')[0] ?? null };
  };
  const call = async (resource, verb, body, cookie, tenant = 't1', extra = {}) => {
    const res = await fetch(`${base}/api/${resource}/${verb}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}), ...(tenant ? { 'x-tenant': tenant } : {}), ...extra },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => ({})) };
  };
  return { example, server, base, login, call, close: () => new Promise((resolve) => server.close(resolve)) };
}

function bootOf(html) {
  const m = /<script type="application\/json" id="crud-runtime-boot">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(m, '页面应注入 crud-runtime-boot');
  return JSON.parse(m[1]);
}

test('S28 通用页运行时与系统域 HTTP：页面装配/boot/静态模块/系统初始化可用', async () => {
  const ctx = await start();
  try {
    const admin = await ctx.login('admin');
    assert.equal(admin.status, 200);
    const home = await (await fetch(`${ctx.base}/`, { headers: { cookie: admin.cookie } })).text();
    assert.match(home, /\/runtime\/app-shell\/A01_view\/src\/crud-runtime\.client\.mjs/);
    assert.match(home, /id="crud-runtime-boot"/);
    const boot = bootOf(home);
    assert.equal(boot.resource, 'customers');
    assert.ok(boot.view.filters.length >= 1);
    assert.ok(boot.relatedViews.orders, '客户页带 hasMany 子表契约视图');
    assert.ok(boot.a02.intents.intents.length > 0 && boot.a02.keys.scopes.length > 0 && boot.a02.focus.surfaces.length > 0);

    const ordersPage = await (await fetch(`${ctx.base}/?resource=orders`, { headers: { cookie: admin.cookie } })).text();
    const ordersBoot = bootOf(ordersPage);
    const attachment = ordersBoot.view.formFields.find((f) => f.name === 'attachment');
    assert.equal(attachment.type, 'file');

    const usersPage = await (await fetch(`${ctx.base}/?resource=users`, { headers: { cookie: admin.cookie } })).text();
    const usersBoot = bootOf(usersPage);
    const passwordField = usersBoot.view.formFields.find((f) => f.name === 'password');
    assert.equal(passwordField.persist, false);

    const auditPage = await (await fetch(`${ctx.base}/?resource=audit-logs`, { headers: { cookie: admin.cookie } })).text();
    assert.doesNotMatch(auditPage, /data-action="create"/);
    assert.doesNotMatch(auditPage, /data-action="batch-delete"/);

    for (const rel of [
      'contracts/B07_contract/src/index.mjs',
      'app-shell/A01_view/src/crud-view.mjs',
      'design-system/A02_interaction/behaviors/index.mjs',
      'client-runtime/A03_state/src/index.mjs',
      'client-runtime/A06_data_access/src/crud_client.mjs',
    ]) {
      const res = await fetch(`${ctx.base}/runtime/${rel}`, { headers: { cookie: admin.cookie } });
      assert.equal(res.status, 200, `运行时模块应可访问：${rel}`);
      assert.match(res.headers.get('content-type'), /javascript/);
    }
    assert.equal((await fetch(`${ctx.base}/runtime/../../package.json`)).status, 404);
    assert.equal((await fetch(`${ctx.base}/runtime/app-shell/A01_view/tests/crud-view.test.mjs`)).status, 404);

    // 空租户 t2 初始化：角色/组织/部门/参数/字典/通知模板/菜单种子幂等可用
    const t2 = await ctx.example.systemAdmin.bootstrap({ tenant: 't2', actor: ctx.example.systemAdmin.bootstrapActor });
    assert.equal(t2.counts.roles.created, 3);
    assert.ok(t2.counts.menus.created > 0);
    assert.equal(t2.counts.parameters.created, 2);
    assert.ok(t2.orgRootId && t2.deptRootId);
    const t2Menus = await ctx.call('menus', 'page', { pageSize: 200 }, admin.cookie, 't2');
    assert.equal(t2Menus.status, 200);
    assert.ok(t2Menus.body.rows.every((m) => m.tenantId === 't2'));
  } finally {
    await ctx.close();
  }
});

test('S28 系统域用户闭环：带密码新建/密码不回传/角色同步/禁用会话/改密/只读审计', async () => {
  const ctx = await start();
  try {
    const admin = await ctx.login('admin');
    const created = await ctx.call('users', 'add', { account: 'alice', name: 'Alice', role: 'sales', password: 'secret1', status: 'active' }, admin.cookie);
    assert.equal(created.status, 200, JSON.stringify(created.body));
    assert.equal(created.body.account, 'alice');
    assert.equal('password' in created.body, false);
    const uid = created.body.id;
    const usersPage = await ctx.call('users', 'page', { page: 1, pageSize: 50 }, admin.cookie);
    assert.equal(JSON.stringify(usersPage.body).includes('secret1'), false);
    assert.equal(JSON.stringify(usersPage.body).includes('password'), false);
    const auditPage = await ctx.call('audit-logs', 'page', { page: 1, pageSize: 200 }, admin.cookie);
    assert.equal(JSON.stringify(auditPage.body).includes('secret1'), false);

    const alice = await ctx.login('alice', 'secret1');
    assert.equal(alice.status, 200, '新用户可登录');
    const salesAdd = await ctx.call('customers', 'add', { name: '销售客户', level: 'normal' }, alice.cookie);
    assert.equal(salesAdd.status, 200, '销售角色有 customers:add 权限');

    const dup = await ctx.call('users', 'add', { account: 'alice', name: '重复', role: 'viewer', password: 'secret1' }, admin.cookie);
    assert.equal(dup.status, 400);
    assert.ok(dup.body.fields?.account, '重复账号返回字段错误');

    // 动态角色权限更新后，同一会话的页面按钮投影立即同步
    const roles = await ctx.call('roles', 'page', { page: 1, pageSize: 50 }, admin.cookie);
    const viewerRole = roles.body.rows.find((r) => r.code === 'viewer');
    const roleInfo = await ctx.call('roles', 'info', { id: viewerRole.id }, admin.cookie);
    const viewer = await ctx.login('viewer');
    const beforeHtml = await (await fetch(`${ctx.base}/`, { headers: { cookie: viewer.cookie } })).text();
    assert.doesNotMatch(beforeHtml, /data-action="create"/);
    const roleUpdated = await ctx.call('roles', 'update', {
      id: viewerRole.id, version: roleInfo.body.version,
      values: { permissions: [...roleInfo.body.permissions, 'customers:add'] },
    }, admin.cookie);
    assert.equal(roleUpdated.status, 200);
    const afterHtml = await (await fetch(`${ctx.base}/`, { headers: { cookie: viewer.cookie } })).text();
    assert.match(afterHtml, /data-action="create"/, '角色权限刷新后页面按钮同步');
    assert.doesNotMatch(afterHtml, /data-action="batch-delete"/);
    // 还原 viewer 权限
    const roleInfo2 = await ctx.call('roles', 'info', { id: viewerRole.id }, admin.cookie);
    await ctx.call('roles', 'update', { id: viewerRole.id, version: roleInfo2.body.version, values: { permissions: roleInfo.body.permissions } }, admin.cookie);

    const info1 = await ctx.call('users', 'info', { id: uid }, admin.cookie);
    const disabled = await ctx.call('users', 'update', { id: uid, version: info1.body.version, values: { status: 'disabled' } }, admin.cookie);
    assert.equal(disabled.status, 200);
    assert.equal(disabled.body.status, 'disabled');
    const afterDisable = await ctx.call('customers', 'list', {}, alice.cookie);
    assert.equal(afterDisable.status, 401, '禁用后旧会话失效');

    const info2 = await ctx.call('users', 'info', { id: uid }, admin.cookie);
    const reenabled = await ctx.call('users', 'update', { id: uid, version: info2.body.version, values: { status: 'active' } }, admin.cookie);
    assert.equal(reenabled.status, 200);
    const info3 = await ctx.call('users', 'info', { id: uid }, admin.cookie);
    const pwChanged = await ctx.call('users', 'update', { id: uid, version: info3.body.version, values: { password: 'newpass1' } }, admin.cookie);
    assert.equal(pwChanged.status, 200);
    assert.equal('password' in pwChanged.body, false);
    assert.equal((await ctx.login('alice', 'secret1')).status, 401, '旧密码失效');
    const relogin = await ctx.login('alice', 'newpass1');
    assert.equal(relogin.status, 200, '新密码可登录');

    const auditAdd = await ctx.call('audit-logs', 'add', { resource: 'x', action: 'y' }, admin.cookie);
    assert.equal(auditAdd.status, 403);
    const auditUpdate = await ctx.call('audit-logs', 'update', { id: 'a1', values: { action: 'z' } }, admin.cookie);
    assert.equal(auditUpdate.status, 403);

    const removed = await ctx.call('users', 'remove', { id: uid }, admin.cookie);
    assert.equal(removed.status, 200);
    const afterRemove = await ctx.call('customers', 'list', {}, relogin.cookie);
    assert.equal(afterRemove.status, 401, '删除后旧会话失效');
  } finally {
    await ctx.close();
  }
});

test('S28 基础附件闭环：登录+权限+类型/大小校验→F05→受保护下载', async () => {
  const ctx = await start();
  try {
    const admin = await ctx.login('admin');
    const viewer = await ctx.login('viewer');
    const form = new FormData();
    form.append('file', new Blob(['hello-pdf'], { type: 'application/pdf' }), '合同 1.pdf');
    const up = await fetch(`${ctx.base}/files/upload`, { method: 'POST', headers: { cookie: admin.cookie, 'x-tenant': 't1' }, body: form });
    const upBody = await up.json();
    assert.equal(up.status, 200, JSON.stringify(upBody));
    assert.match(upBody.key, /^uploads\/t1\//);
    assert.equal(upBody.mime, 'application/pdf');
    assert.equal(upBody.size, 9);

    const download = await fetch(`${ctx.base}/files/${encodeURIComponent(upBody.key)}`, { headers: { cookie: admin.cookie } });
    assert.equal(download.status, 200);
    assert.equal(download.headers.get('content-type'), 'application/pdf');
    assert.equal(await download.text(), 'hello-pdf');
    assert.equal((await fetch(`${ctx.base}/files/${encodeURIComponent(upBody.key)}`)).status, 401);

    const viewerUpload = await fetch(`${ctx.base}/files/upload`, {
      method: 'POST', headers: { cookie: viewer.cookie, 'x-tenant': 't1' },
      body: (() => { const f = new FormData(); f.append('file', new Blob(['x'], { type: 'text/plain' }), 'x.txt'); return f; })(),
    });
    assert.equal(viewerUpload.status, 403, '无 files:upload 权限拒绝');
    const htmlUpload = await fetch(`${ctx.base}/files/upload`, {
      method: 'POST', headers: { cookie: admin.cookie, 'x-tenant': 't1' },
      body: (() => { const f = new FormData(); f.append('file', new Blob(['<script>'], { type: 'text/html' }), 'x.html'); return f; })(),
    });
    assert.equal(htmlUpload.status, 400, '危险 MIME 拒绝');
    const missing = await fetch(`${ctx.base}/files/not-exist.pdf`, { headers: { cookie: admin.cookie } });
    assert.equal(missing.status, 404);
  } finally {
    await ctx.close();
  }
});
