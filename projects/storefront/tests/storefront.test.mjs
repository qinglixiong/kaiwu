// 商城前台项目端到端测试：商品与订单增删改、状态流转、筛选、权限与 API。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '#shell-config';
import { compositionRoot } from '#platform/host';
const { createAppHost } = compositionRoot;

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function makeBrowser(base) {
  const cookies = new Map();
  async function req(pathname, { method = 'GET', form, headers = {}, redirect = 'manual' } = {}) {
    const h = { ...headers };
    if (cookies.size) h.cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    let body;
    if (form) {
      h['content-type'] = 'application/x-www-form-urlencoded';
      body = new URLSearchParams(form).toString();
    }
    const res = await fetch(base + pathname, { method, headers: h, body, redirect });
    for (const sc of res.headers.getSetCookie?.() ?? []) {
      const [pair] = sc.split(';');
      const idx = pair.indexOf('=');
      const k = pair.slice(0, idx).trim();
      const v = pair.slice(idx + 1);
      if (v) cookies.set(k, v); else cookies.delete(k);
    }
    const isRedir = [301, 302, 303, 307, 308].includes(res.status);
    const text = redirect === 'manual' && isRedir ? '' : await res.text();
    return { status: res.status, location: res.headers.get('location'), headers: res.headers, text };
  }
  async function csrf(pagePath = '/login') {
    const r = await req(pagePath);
    return r.text.match(/name="_csrf" value="([^"]+)"/)?.[1];
  }
  async function login(username, password) {
    const token = await csrf('/login');
    return req('/login', { method: 'POST', form: { _csrf: token, username, password, _next: '/' } });
  }
  async function postForm(pagePath, fields) {
    const token = await csrf(pagePath);
    assert.ok(token, `${pagePath} 页面应有表单 CSRF 令牌`);
    return req(pagePath, { method: 'POST', form: { _csrf: token, ...fields } });
  }
  return { req, csrf, login, postForm };
}

test('商城前台：商品与订单闭环', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-storefront-test-'));
  const app = await createAppHost({
    rootDir, config, profileName: 'dev', host: '127.0.0.1', port: 0, quiet: true,
    dataDir: path.join(tmp, 'auth'), projectDataRoot: path.join(tmp, 'projects'), initialAdminPassword: 'admin123',
  });
  const addr = await app.listen();
  const base = `http://127.0.0.1:${addr.port}`;
  t.after(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

  const admin = makeBrowser(base);
  assert.equal((await admin.login('admin', 'admin123')).status, 303);

  await t.test('目录与订单页可访问，多项目切换可见', async () => {
    const cat = await admin.req('/storefront/business/catalog/catalog');
    assert.equal(cat.status, 200);
    assert.match(cat.text, /商品目录/);
    assert.match(cat.text, /data-project="cockpit"/);
    assert.match(cat.text, /data-project="storefront"/);
    assert.match(cat.text, /分层底座 · 标准版/);
    const ord = await admin.req('/storefront/business/orders/orders');
    assert.equal(ord.status, 200);
    assert.match(ord.text, /SO20261201001/);
    assert.equal((await admin.req('/storefront')).status, 302);
  });

  await t.test('商品新建、校验、编辑、删除与写盘', async () => {
    const c = await admin.postForm('/storefront/business/catalog/catalog', {
      _action: 'products.save', _next: '/storefront/business/catalog/catalog',
      name: '测试商品', sku: 'T-001', price: '19.9', stock: '8', status: '在售', note: '测试',
    });
    assert.equal(c.status, 303);
    assert.match(decodeURIComponent(c.location), /flash=商品「测试商品」已保存/);
    const page = await admin.req('/storefront/business/catalog/catalog');
    assert.match(page.text, /测试商品/);
    assert.match(page.text, /T-001/);
    const row = app.stores.get('storefront').list('products').find((p) => p.sku === 'T-001');
    assert.ok(row);
    assert.equal(row.price, 19.9);

    const bad = await admin.postForm('/storefront/business/catalog/catalog', {
      _action: 'products.save', _next: '/storefront/business/catalog/catalog', name: '', price: '-1',
    });
    assert.equal(bad.status, 303);
    assert.match(decodeURIComponent(bad.location), /error=/);

    const editPage = await admin.req(`/storefront/business/catalog/catalog?edit=${row.id}`);
    assert.equal(editPage.status, 200);
    assert.match(editPage.text, /编辑商品：测试商品/);

    const e = await admin.postForm('/storefront/business/catalog/catalog', {
      _action: 'products.save', _next: '/storefront/business/catalog/catalog',
      id: row.id, name: '测试商品改', sku: 'T-001', price: '29', stock: '0', status: '在售', note: '已编辑',
    });
    assert.equal(e.status, 303);
    assert.equal(app.stores.get('storefront').get('products', row.id).name, '测试商品改');

    const d = await admin.postForm('/storefront/business/catalog/catalog', {
      _action: 'products.remove', _next: '/storefront/business/catalog/catalog', id: row.id,
    });
    assert.equal(d.status, 303);
    assert.equal(app.stores.get('storefront').get('products', row.id), null);
  });

  await t.test('订单新建、状态流转、筛选与删除', async () => {
    const c = await admin.postForm('/storefront/business/orders/orders', {
      _action: 'orders.save', _next: '/storefront/business/orders/orders',
      customer: '测试客户', orderNo: 'SO-TEST-1', amount: '88.5', status: '待支付', note: '',
    });
    assert.equal(c.status, 303);
    assert.match(decodeURIComponent(c.location), /flash=订单「SO-TEST-1」已保存/);
    const row = app.stores.get('storefront').list('orders').find((o) => o.orderNo === 'SO-TEST-1');
    assert.ok(row);
    assert.equal(row.amount, 88.5);

    const s = await admin.postForm('/storefront/business/orders/orders', {
      _action: 'orders.updateStatus', _next: '/storefront/business/orders/orders', id: row.id, status: '已支付',
    });
    assert.equal(s.status, 303);
    assert.equal(app.stores.get('storefront').get('orders', row.id).status, '已支付');

    const filtered = await admin.req(`/storefront/business/orders/orders?status=${encodeURIComponent('已支付')}`);
    assert.equal(filtered.status, 200);
    assert.match(filtered.text, /SO-TEST-1/);
    const none = await admin.req(`/storefront/business/orders/orders?status=${encodeURIComponent('已取消')}`);
    assert.equal(none.status, 200);
    assert.doesNotMatch(none.text, /SO-TEST-1/);

    const bad = await admin.postForm('/storefront/business/orders/orders', {
      _action: 'orders.save', _next: '/storefront/business/orders/orders', customer: '', amount: 'x',
    });
    assert.equal(bad.status, 303);
    assert.match(decodeURIComponent(bad.location), /error=/);

    const d = await admin.postForm('/storefront/business/orders/orders', {
      _action: 'orders.remove', _next: '/storefront/business/orders/orders', id: row.id,
    });
    assert.equal(d.status, 303);
    assert.equal(app.stores.get('storefront').get('orders', row.id), null);
  });

  await t.test('只读角色：表单与写入均被拒绝，API 读写受控', async () => {
    const created = await admin.postForm('/cockpit/manage/system/accounts', {
      _action: 'accounts.create', _next: '/cockpit/manage/system/accounts',
      username: 'viewer-sf', name: '只读访客', role: 'viewer', password: 'viewer123',
    });
    assert.equal(created.status, 303);
    assert.doesNotMatch(decodeURIComponent(created.location), /error=/);

    const viewer = makeBrowser(base);
    assert.equal((await viewer.login('viewer-sf', 'viewer123')).status, 303);
    const cat = await viewer.req('/storefront/business/catalog/catalog');
    assert.equal(cat.status, 200);
    assert.doesNotMatch(cat.text, /products\.save/);
    const w = await viewer.postForm('/storefront/business/catalog/catalog', {
      _action: 'products.save', _next: '/storefront/business/catalog/catalog', name: '越权商品', price: '1',
    });
    assert.equal(w.status, 303);
    assert.match(decodeURIComponent(w.location), /error=/);
    assert.equal(app.stores.get('storefront').list('products').some((p) => p.name === '越权商品'), false);

    const list = await viewer.req('/api/storefront/products.list');
    assert.equal(list.status, 200);
    assert.equal(JSON.parse(list.text).ok, true);
    const vToken = await viewer.csrf('/storefront/business/catalog/catalog');
    const apiW = await viewer.req('/api/storefront/products.save', {
      method: 'POST', headers: { 'x-csrf-token': vToken }, form: { name: '越权API', price: '1' },
    });
    assert.equal(apiW.status, 403);
  });

  await t.test('健康检查与未知项目/页面返回 404', async () => {
    const health = await admin.req('/healthz');
    assert.equal(health.status, 200);
    const body = JSON.parse(health.text);
    assert.equal(body.ok, true);
    assert.deepEqual(body.projects, ['cockpit', 'crud-kit', 'storefront', 'admin-demo', 'admin-scaffold', 'cooladmin', 'console']);
    assert.equal((await admin.req('/nope/business/x/y')).status, 404);
    assert.equal((await admin.req('/storefront/business/catalog/nope')).status, 404);
    assert.equal((await admin.req('/api/nope/anything')).status, 404);
  });
});
