/**
 * 项目级契约单测：前端纯函数、契约声明、后端两适配器与接口错误码。
 * 不启动 server.ts、不依赖平台；临时文件写在系统临时目录并清理。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../build.ts';
import type { Product, StoreKind } from '../contracts/types.d.ts';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
await build();

const constants = JSON.parse(await readFile(join(root, 'contracts/constants.json'), 'utf8'));
const errorCodes = JSON.parse(await readFile(join(root, 'contracts/error-codes.json'), 'utf8'));
const typesDecl = await readFile(join(root, 'contracts/types.d.ts'), 'utf8');
/** 构建产物（dist/*.mjs）在类型层按对应源码模块取类型，运行期由 Node 直接加载。 */
const loadDist = <T>(specifier: string): Promise<T> => import(specifier) as Promise<T>;
const catalogVm = await loadDist<typeof import('../frontend/catalog-view-model.ts')>('../frontend/dist/catalog-view-model.mjs');
const catalogRender = await loadDist<typeof import('../frontend/catalog-render.ts')>('../frontend/dist/catalog-render.mjs');
const ordersVm = await loadDist<typeof import('../frontend/orders-view-model.ts')>('../frontend/dist/orders-view-model.mjs');
const ordersRender = await loadDist<typeof import('../frontend/orders-render.ts')>('../frontend/dist/orders-render.mjs');
const { createStore } = await loadDist<typeof import('../backend/store.ts')>('../backend/dist/store.mjs');
const { createAuth } = await loadDist<typeof import('../backend/auth.ts')>('../backend/dist/auth.mjs');
const { seed } = await loadDist<typeof import('../backend/seed.ts')>('../backend/dist/seed.mjs');
const { handleApi } = await loadDist<typeof import('../backend/http.ts')>('../backend/dist/http.mjs');

test('contracts 仅含声明且彼此一致', () => {
  for (const code of Object.values(errorCodes)) {
    assert.ok(typesDecl.includes(`'${code}'`), `ErrorCode 缺少 ${code}`);
  }
  const decls = [...typesDecl.matchAll(/export\s+(?:interface|type)\s+(\w+)/g)].map((m) => m[1] ?? '');
  for (const name of ['ErrorCode', 'Product', 'Order', 'StoreKind', 'ApiOk', 'ApiErrorBody', 'HealthData', 'SessionData', 'LoginData']) {
    assert.ok(decls.includes(name), `types.d.ts 缺少 ${name}`);
  }
  assert.equal(constants.LOW_STOCK_THRESHOLD, 10);
  assert.deepEqual(constants.PRODUCT_STATUSES, ['在售', '下架']);
  assert.deepEqual(constants.ORDER_STATUSES, ['待支付', '已支付', '已取消']);
});

test('前端视图模型与渲染为纯函数，业务行为与旧 storefront 一致', () => {
  const products = structuredClone(seed.products);
  const model = catalogVm.createCatalogViewModel(products, { canWrite: true });
  assert.deepEqual(model.stats, { total: 4, onSale: 3, lowStock: 1, averagePrice: (1999 + 899 + 299) / 3 });
  assert.equal(catalogVm.selectProducts(products, '下架').length, 1);
  assert.equal(catalogVm.selectProducts(products, '', 'KW-DESIGN').length, 1);
  assert.equal(catalogVm.validateProductInput({ name: '  ', price: 1 }), '商品名称必填');
  assert.equal(catalogVm.validateProductInput({ name: 'A', price: -1 }), '价格需为不小于 0 的数字');
  assert.equal(catalogVm.validateProductInput({ name: 'A', price: 9.9 }), null);
  const html = catalogRender.renderCatalogPage(model);
  assert.equal(html, catalogRender.renderCatalogPage(model));
  assert.ok(html.includes('分层底座 · 标准版'));
  assert.ok(html.includes('新建商品'));
  assert.ok(!catalogRender.renderCatalogPage(catalogVm.createCatalogViewModel(products)).includes('新建商品'));

  const orders = structuredClone(seed.orders);
  assert.equal(ordersVm.selectOrders(orders, '', '黔北').length, 1);
  assert.equal(ordersVm.selectOrders(orders, '已支付', '黔北').length, 1);
  assert.equal(ordersVm.selectOrders(orders, '待支付', '黔北').length, 0);
  const ordersModel = ordersVm.createOrdersViewModel(orders, { statusFilter: '已支付' });
  assert.equal(ordersModel.orders.length, 2);
  assert.equal(ordersModel.keyword, '');
  assert.equal(ordersVm.createOrdersViewModel(orders, { keyword: '黔北' }).orders.length, 1);
  assert.equal(ordersModel.stats.pending, 0);
  assert.equal(ordersModel.stats.paidAmount, 1999 + 2898);
  assert.equal(ordersVm.dateShort('2026-12-01T09:00:00.000Z'), '2026-12-01');
  assert.equal(ordersVm.validateOrderStatus('已取消'), null);
  assert.equal(ordersVm.validateOrderStatus('无效'), '无效的订单状态');
  const ordersHtml = ordersRender.renderOrdersPage(ordersVm.createOrdersViewModel(orders, { canWrite: true }));
  assert.ok(ordersHtml.includes('SO20261208002'));
  assert.ok(ordersHtml.includes('改状态'));
  assert.ok(ordersHtml.includes('name="q"'));
  assert.ok(ordersRender.renderOrdersPage(ordersVm.createOrdersViewModel(orders, { keyword: '黔北' })).includes('黔北建材'));
  assert.ok(ordersHtml.includes('&lt;script&gt;') === false);
  const firstOrder = orders[0];
  assert.ok(firstOrder);
  const xssModel = ordersVm.createOrdersViewModel([
    { ...firstOrder, customer: '<script>alert(1)</script>' },
  ]);
  assert.ok(!ordersRender.renderOrdersPage(xssModel).includes('<script>alert(1)</script>'));
  assert.ok(ordersRender.renderOrdersPage(xssModel).includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});

test('file 与 sqlite 适配器 CRUD 结果一致', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'storefront-adapter-'));
  try {
    const kinds: StoreKind[] = ['file', 'sqlite'];
    for (const kind of kinds) {
      const store = createStore(kind, join(dir, `data.${kind}`));
      await store.init(seed);
      assert.equal((await store.listProducts()).length, 4);
      const created: Product = { id: 'prd-x', name: '适配器商品', sku: 'AD-1', price: 12.5, stock: 3, status: '在售', note: '' };
      await store.saveProduct(created);
      assert.deepEqual(await store.getProduct('prd-x'), created);
      assert.equal(await store.removeProduct('prd-x'), true);
      assert.equal(await store.removeProduct('prd-x'), false);
      assert.equal(await store.getOrder('ord-1') !== null, true);
      assert.equal((await store.listOrders()).length, 3);
      store.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('后端 handleApi：授权、错误码与 CRUD', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'storefront-api-'));
  const store = createStore('file', join(dir, 'storefront.json'));
  await store.init(seed);
  const auth = createAuth();
  const server = createServer((req, res) => {
    void handleApi(req, res, { store, auth, backend: 'file', serviceName: 'storefront' });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('无法获取监听端口');
  const base = `http://127.0.0.1:${address.port}`;
  interface RequestOptions {
    method?: string;
    body?: unknown;
    cookie?: string | null;
    csrf?: string | null;
  }
  interface ApiJson {
    ok: boolean;
    data: { backend: string; csrf: string; message: string; row: { id: string; price: number } };
    error: { code: string; message: string };
  }
  const request = async (path: string, { method = 'GET', body, cookie, csrf }: RequestOptions = {}): Promise<{ status: number; cookie: string | null; body: ApiJson }> => {
    const headers: Record<string, string> = {};
    if (cookie) headers.cookie = cookie;
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (csrf) headers['x-csrf-token'] = csrf;
    const init: RequestInit = { method, headers };
    if (body !== undefined) init.body = JSON.stringify(body);
    const res = await fetch(`${base}${path}`, init);
    return { status: res.status, cookie: res.headers.get('set-cookie')?.split(';')[0] ?? null, body: await res.json() as ApiJson };
  };
  try {
    const health = await request(constants.HEALTH_PATH);
    assert.equal(health.status, 200);
    assert.equal(health.body.data.backend, 'file');
    assert.equal((await request(constants.PRODUCTS_LIST_PATH)).body.error.code, errorCodes.UNAUTHORIZED);

    const login = await request(constants.LOGIN_PATH, { method: 'POST', body: { username: 'viewer', password: 'viewer123' } });
    assert.equal(login.status, 200);
    const viewerCookie = login.cookie;
    const viewerCsrf = login.body.data.csrf;
    assert.equal((await request(constants.PRODUCTS_LIST_PATH, { cookie: viewerCookie })).status, 200);
    const denied = await request(constants.PRODUCTS_SAVE_PATH, {
      method: 'POST', cookie: viewerCookie, csrf: viewerCsrf, body: { name: '越权', price: 1 },
    });
    assert.equal(denied.status, 403);
    assert.equal(denied.body.error.code, errorCodes.FORBIDDEN);

    const admin = await request(constants.LOGIN_PATH, { method: 'POST', body: { username: 'admin', password: 'admin123' } });
    const adminCookie = admin.cookie;
    const adminCsrf = admin.body.data.csrf;
    const badName = await request(constants.PRODUCTS_SAVE_PATH, {
      method: 'POST', cookie: adminCookie, csrf: adminCsrf, body: { name: '', price: -1 },
    });
    assert.equal(badName.status, 422);
    assert.equal(badName.body.error.code, errorCodes.VALIDATION_FAILED);
    assert.equal(badName.body.error.message, '商品名称必填');
    const noCsrf = await request(constants.PRODUCTS_SAVE_PATH, {
      method: 'POST', cookie: adminCookie, body: { name: '无令牌', price: 1 },
    });
    assert.equal(noCsrf.status, 403);
    assert.equal(noCsrf.body.error.code, errorCodes.FORBIDDEN);

    const saved = await request(constants.PRODUCTS_SAVE_PATH, {
      method: 'POST', cookie: adminCookie, csrf: adminCsrf,
      body: { name: '单测商品', sku: 'T-1', price: 19.9, stock: 8, status: '在售', note: '' },
    });
    assert.equal(saved.status, 200);
    const id = saved.body.data.row.id;
    assert.equal(saved.body.data.row.price, 19.9);
    assert.equal((await request(constants.PRODUCTS_REMOVE_PATH, {
      method: 'POST', cookie: adminCookie, csrf: adminCsrf, body: { id: 'prd-missing' },
    })).body.error.code, errorCodes.NOT_FOUND);
    assert.equal((await request(constants.PRODUCTS_REMOVE_PATH, {
      method: 'POST', cookie: adminCookie, csrf: adminCsrf, body: { id },
    })).status, 200);

    const badStatus = await request(constants.ORDERS_STATUS_PATH, {
      method: 'POST', cookie: adminCookie, csrf: adminCsrf, body: { id: 'ord-1', status: '无效' },
    });
    assert.equal(badStatus.status, 422);
    assert.equal(badStatus.body.error.message, '无效的订单状态');
    assert.equal((await request(`${constants.ORDERS_LIST_PATH}?status=${encodeURIComponent('非法')}`, {
      cookie: adminCookie,
    })).body.error.code, errorCodes.VALIDATION_FAILED);
    const notFoundApi = await request('/api/nope', { cookie: adminCookie });
    assert.equal(notFoundApi.status, 404);
    assert.equal(notFoundApi.body.error.code, errorCodes.NOT_FOUND);
    const wrongMethod = await request(constants.PRODUCTS_LIST_PATH, { method: 'POST', cookie: adminCookie });
    assert.equal(wrongMethod.status, 405);
    assert.equal(wrongMethod.body.error.code, errorCodes.METHOD_NOT_ALLOWED);
  } finally {
    await new Promise<void>((done) => server.close(() => done()));
    store.close();
    await rm(dir, { recursive: true, force: true });
  }
});
