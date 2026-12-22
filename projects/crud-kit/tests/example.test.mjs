import test from 'node:test';
import assert from 'node:assert/strict';
import { createProductsExample, createHttpServer } from '../shared/products-server.mjs';

async function start() {
  const example = await createProductsExample();
  const server = createHttpServer(example);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const call = async (action, body = {}, userId = 'admin') => {
    const res = await fetch(`${base}/api/products/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(userId ? { 'x-user-id': userId } : {}) },
      body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  return { example, server, base, call, close: () => new Promise((resolve) => server.close(resolve)) };
}

test('projects/crud-kit：一份契约 → 页面 + 六动作 API 全链可用', async () => {
  const ctx = await start();
  try {
    const home = await fetch(`${ctx.base}/`);
    assert.equal(home.status, 200);
    const html = await home.text();
    assert.match(html, /BV2\.5 铜线/);
    assert.match(html, /五孔插座/);
    assert.match(html, /data-action="create"/);
    assert.match(html, /data-action="edit"/);
    assert.match(html, /data-action="delete"/);
    assert.match(html, /<form class="crud-form" data-resource="products" data-mode="add"/);

    const js = await fetch(`${ctx.base}/app.js`);
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type'), /javascript/);

    assert.equal((await ctx.call('page', {}, null)).status, 401, '未登录拒绝');
    assert.equal((await ctx.call('add', { name: '越权', sku: 'NO-1', price: 1 }, 'staff')).status, 403, '无新增权限拒绝');
    assert.equal((await ctx.call('page', {}, 'staff')).status, 200, '只读账号可查询');

    const added = await ctx.call('add', { name: '漏电保护器', sku: 'RCD-1', price: '89.9', active: true, status: 'on' });
    assert.equal(added.status, 200);
    assert.equal(added.body.price, 89.9);
    assert.equal(added.body.version, 1);

    const bad = await ctx.call('add', { name: '重复', sku: 'RCD-1', price: 1 });
    assert.equal(bad.status, 400);
    assert.match(bad.body.fields.sku, /已存在/);
    const tooExpensive = await ctx.call('add', { name: '天价', sku: 'HI-1', price: 99999 });
    assert.equal(tooExpensive.status, 422);
    assert.equal(tooExpensive.body.code, 'RULE_VIOLATION');

    const page = await ctx.call('page', { page: 1, pageSize: 10 });
    assert.equal(page.body.total, 3);

    const info = await ctx.call('info', { id: added.body.id });
    assert.equal(info.body.sku, 'RCD-1');
    const updated = await ctx.call('update', { id: added.body.id, values: { price: 92, status: 'draft' }, version: 1 });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.version, 2);
    assert.equal((await ctx.call('update', { id: added.body.id, values: { price: 100 }, version: 1 })).status, 409, '旧版本冲突');

    const removed = await ctx.call('remove', { id: added.body.id, version: 2 });
    assert.equal(removed.status, 200);
    assert.equal((await ctx.call('info', { id: added.body.id })).status, 404);
    assert.equal((await ctx.call('page', {})).body.total, 2);

    const badJson = await fetch(`${ctx.base}/api/products/add`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-user-id': 'admin' },
      body: '{bad',
    });
    assert.equal(badJson.status, 400);
    assert.equal((await badJson.json()).code, 'BAD_JSON');
    assert.ok(ctx.example.auditLog.some((entry) => entry.action === 'remove'));
  } finally {
    await ctx.close();
  }
});
