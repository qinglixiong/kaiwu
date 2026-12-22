// 换装实证（S61）：同一 storefront 业务在 local / memory 两种认证后端下跑同一套动作，
// 断言登录、会话解析、权限判定、业务结果与匿名拒绝快照逐项一致；业务项目代码零改动。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '#shell-config';
import { compositionRoot } from '#platform/host';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function makeBrowser(base) {
  const cookies = new Map();
  async function req(pathname, { method = 'GET', form, redirect = 'manual' } = {}) {
    const headers = cookies.size ? { cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; ') } : {};
    let body;
    if (form) {
      headers['content-type'] = 'application/x-www-form-urlencoded';
      body = new URLSearchParams(form).toString();
    }
    const res = await fetch(base + pathname, { method, headers, body, redirect });
    for (const sc of res.headers.getSetCookie?.() ?? []) {
      const [pair] = sc.split(';');
      const idx = pair.indexOf('=');
      const key = pair.slice(0, idx).trim();
      const val = pair.slice(idx + 1);
      if (val) cookies.set(key, val); else cookies.delete(key);
    }
    const text = redirect === 'manual' && [301, 302, 303, 307, 308].includes(res.status) ? '' : await res.text();
    return { status: res.status, location: res.headers.get('location'), text };
  }
  async function csrf(pagePath) {
    const res = await req(pagePath);
    return res.text.match(/name="_csrf" value="([^"]+)"/)?.[1];
  }
  async function postForm(pagePath, fields) {
    const token = await csrf(pagePath);
    assert.ok(token, `${pagePath} 页面应有表单 CSRF 令牌`);
    return req(pagePath, { method: 'POST', form: { _csrf: token, ...fields } });
  }
  return { req, postForm, cookies };
}

async function runBusinessScenario(authBackend) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-auth-switch-'));
  const app = await compositionRoot.createAppHost({
    rootDir,
    config: { ...config, backends: { ...config.backends, auth: authBackend } },
    profileName: 'dev', host: '127.0.0.1', port: 0, quiet: true,
    dataDir: path.join(tmp, 'auth'), projectDataRoot: path.join(tmp, 'projects'),
    initialAdminPassword: 'admin123',
  });
  const addr = await app.listen();
  const browser = makeBrowser(`http://127.0.0.1:${addr.port}`);
  const store = app.stores.get('storefront');
  try {
    // 匿名访问：页面被引导登录，API 返回 401（两种后端必须同口径）
    const anonymous = makeBrowser(`http://127.0.0.1:${addr.port}`);
    const anonymousPage = await anonymous.req('/storefront/business/catalog/catalog');
    const anonymousApi = await anonymous.req('/api/storefront/products/list');
    const login = await browser.postForm('/login', { username: 'admin', password: 'admin123', _next: '/' });

    // 会话解析与权限判定：从宿主 auth 门面读取，不触碰业务代码
    const session = app.auth.resolve(browser.cookies.get('kaiwu_sid'));
    assert.ok(session, `${authBackend} 后端应解析出会话`);
    const sessionSnapshot = {
      username: session.user.username,
      role: session.role.id,
      mustChangePassword: session.user.mustChangePassword,
      hasCsrf: Boolean(session.csrf),
    };
    const permissions = {
      viewBusiness: app.auth.can(session, 'business', 'view'),
      writeBusiness: app.auth.can(session, 'business', 'write'),
      viewManage: app.auth.can(session, 'manage', 'view'),
    };

    const catalog = '/storefront/business/catalog/catalog';
    const orders = '/storefront/business/orders/orders';
    assert.equal((await browser.postForm(catalog, {
      _action: 'products.save', _next: catalog,
      name: '换认证验证商品', sku: 'AUTH-SW-001', price: '39.5', stock: '7', status: '在售', note: '换认证',
    })).status, 303);
    const product = store.list('products').find((row) => row.sku === 'AUTH-SW-001');
    assert.ok(product, `${authBackend} 后端应能查到新建商品`);

    assert.equal((await browser.postForm(catalog, {
      _action: 'products.save', _next: catalog, id: product.id,
      name: '换认证验证商品改', sku: 'AUTH-SW-001', price: '49.5', stock: '6', status: '在售', note: '已编辑',
    })).status, 303);

    assert.equal((await browser.postForm(orders, {
      _action: 'orders.save', _next: orders,
      customer: '换认证客户', orderNo: 'AUTH-SO-1', amount: '88.5', status: '待支付', note: '',
    })).status, 303);
    const order = store.list('orders').find((row) => row.orderNo === 'AUTH-SO-1');
    assert.ok(order, `${authBackend} 后端应能查到新建订单`);

    assert.equal((await browser.postForm(orders, {
      _action: 'orders.updateStatus', _next: orders, id: order.id, status: '已支付',
    })).status, 303);

    const paidPage = await browser.req(`${orders}?status=${encodeURIComponent('已支付')}`);
    const canceledPage = await browser.req(`${orders}?status=${encodeURIComponent('已取消')}`);

    return {
      anonymous: { page: anonymousPage.status, api: anonymousApi.status },
      login: login.status,
      session: sessionSnapshot,
      permissions,
      product: {
        name: store.get('products', product.id).name,
        price: store.get('products', product.id).price,
        stock: store.get('products', product.id).stock,
      },
      order: {
        customer: store.get('orders', order.id).customer,
        amount: store.get('orders', order.id).amount,
        status: store.get('orders', order.id).status,
      },
      paidVisible: paidPage.text.includes('AUTH-SO-1'),
      canceledVisible: canceledPage.text.includes('AUTH-SO-1'),
      productCount: store.list('products').length,
      orderCount: store.list('orders').length,
    };
  } finally {
    await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

test('换装实证：同一 storefront 在 local 与 memory 认证后端下结果完全一致', async () => {
  const localResult = await runBusinessScenario('local');
  const memoryResult = await runBusinessScenario('memory');
  assert.deepEqual(memoryResult, localResult);
  // 上述快照包含：登录 303、会话解析、三项权限、匿名拒绝、商品/订单业务结果与筛选可见性。
  assert.equal(localResult.login, 303);
  assert.equal(localResult.anonymous.api, 401);
  assert.deepEqual(localResult.permissions, { viewBusiness: true, writeBusiness: true, viewManage: true });
});
