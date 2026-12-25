/**
 * 换装实证：同一套业务动作在 file 与 node:sqlite 两后端下跑，断言结果快照逐项一致。
 * 只替换项目自身 STOREFRONT_BACKEND 与数据文件，业务代码零改动、不依赖平台配置。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../build.ts';
import { startServer } from '../server.ts';
import type { StoreKind } from '../contracts/types.d.ts';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
await build();
const constants = JSON.parse(await readFile(join(root, 'contracts/constants.json'), 'utf8'));
const errorCodes = JSON.parse(await readFile(join(root, 'contracts/error-codes.json'), 'utf8'));

interface ApiRow {
  id: string;
  name: string;
  price: number;
  stock: number;
  status: string;
  orderNo: string;
  [key: string]: unknown;
}

interface ApiJson {
  ok: boolean;
  data: {
    backend: string;
    csrf: string;
    message: string;
    row: ApiRow;
    rows: ApiRow[];
  };
  error: { code: string; message: string };
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  withCsrf?: boolean;
}

function makeClient(base: string) {
  let cookie = '';
  let csrf = '';
  return {
    async request(path: string, { method = 'GET', body, withCsrf = false }: RequestOptions = {}): Promise<{ status: number; body: ApiJson }> {
      const headers: Record<string, string> = {};
      if (cookie) headers.cookie = cookie;
      if (body !== undefined) headers['content-type'] = 'application/json';
      if (withCsrf) headers['x-csrf-token'] = csrf;
      const init: RequestInit = { method, headers };
      if (body !== undefined) init.body = JSON.stringify(body);
      const res = await fetch(`${base}${path}`, init);
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) cookie = setCookie.split(';')[0] ?? '';
      const json = await res.json() as ApiJson;
      if (json?.data?.csrf) csrf = json.data.csrf;
      return { status: res.status, body: json };
    },
  };
}

async function runBusinessScenario(backend: StoreKind) {
  const tmp = await mkdtemp(join(tmpdir(), 'storefront-switch-'));
  const dataFile = join(tmp, backend === 'sqlite' ? 'storefront.sqlite' : 'storefront.json');
  const started = await startServer({ backend, dataFile, port: 0, host: '127.0.0.1' });
  const base = `http://127.0.0.1:${started.port}`;
  const client = makeClient(base);
  try {
    const health = await client.request(constants.HEALTH_PATH);
    assert.equal(health.body.data.backend, backend, `${backend} 适配器应已生效`);
    assert.equal((await client.request(constants.LOGIN_PATH, {
      method: 'POST', body: { username: 'admin', password: 'admin123' },
    })).status, 200);

    assert.equal((await client.request(constants.PRODUCTS_SAVE_PATH, {
      method: 'POST', withCsrf: true,
      body: { name: '换装验证商品', sku: 'SW-001', price: -1, stock: 7, status: '在售', note: '换装' },
    })).body.error.code, errorCodes.VALIDATION_FAILED);
    const createdProduct = await client.request(constants.PRODUCTS_SAVE_PATH, {
      method: 'POST', withCsrf: true,
      body: { name: '换装验证商品', sku: 'SW-001', price: 39.5, stock: 7, status: '在售', note: '换装' },
    });
    assert.equal(createdProduct.status, 200);
    const product = createdProduct.body.data.row;
    assert.ok(product.id);

    const editedProduct = await client.request(constants.PRODUCTS_SAVE_PATH, {
      method: 'POST', withCsrf: true,
      body: { id: product.id, name: '换装验证商品改', sku: 'SW-001', price: 49.5, stock: 6, status: '在售', note: '已编辑' },
    });
    assert.equal(editedProduct.status, 200);

    const createdOrder = await client.request(constants.ORDERS_SAVE_PATH, {
      method: 'POST', withCsrf: true,
      body: { customer: '换装客户', orderNo: 'SO-SW-1', amount: 88.5, status: '待支付', note: '' },
    });
    assert.equal(createdOrder.status, 200);
    const order = createdOrder.body.data.row;
    assert.ok(order.id);

    assert.equal((await client.request(constants.ORDERS_STATUS_PATH, {
      method: 'POST', withCsrf: true, body: { id: order.id, status: '已支付' },
    })).status, 200);

    const paidPage = await client.request(`${constants.ORDERS_LIST_PATH}?status=${encodeURIComponent('已支付')}`);
    const canceledPage = await client.request(`${constants.ORDERS_LIST_PATH}?status=${encodeURIComponent('已取消')}`);
    const productList = await client.request(constants.PRODUCTS_LIST_PATH);
    const orderList = await client.request(constants.ORDERS_LIST_PATH);

    // 剔除各次运行动态生成的 id 与时间戳，比较业务字段与全表顺序
    const normalize = (rows: readonly ApiRow[], volatile: readonly string[]): Array<Record<string, unknown>> => rows.map((row) => {
      const copy: Record<string, unknown> = { ...row };
      for (const key of volatile) delete copy[key];
      return copy;
    });
    return {
      product: { name: editedProduct.body.data.row.name, price: editedProduct.body.data.row.price, stock: editedProduct.body.data.row.stock, status: editedProduct.body.data.row.status },
      order: { customer: '换装客户', orderNo: 'SO-SW-1', amount: 88.5, status: '已支付' },
      paidVisible: paidPage.body.data.rows.some((row) => row.orderNo === 'SO-SW-1'),
      canceledVisible: canceledPage.body.data.rows.some((row) => row.orderNo === 'SO-SW-1'),
      products: normalize(productList.body.data.rows, ['id']),
      orders: normalize(orderList.body.data.rows, ['id', 'createdAt', 'updatedAt']),
      messages: { product: createdProduct.body.data.message, order: createdOrder.body.data.message },
    };
  } finally {
    await started.close();
    await rm(tmp, { recursive: true, force: true });
  }
}

test('换装实证：file 与 node:sqlite 两后端同一业务操作快照完全一致', async () => {
  const fileResult = await runBusinessScenario('file');
  const sqliteResult = await runBusinessScenario('sqlite');
  assert.equal(fileResult.paidVisible, true);
  assert.equal(fileResult.canceledVisible, false);
  assert.deepEqual(sqliteResult, fileResult);
});
