/**
 * 商品列表可选 minStock 筛选：服务层与 HTTP 路由校验、缺省兼容与非法值错误码。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../build.ts';
import type { Product } from '../contracts/types.d.ts';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
await build();

const constants = JSON.parse(await readFile(join(root, 'contracts/constants.json'), 'utf8'));
const errorCodes = JSON.parse(await readFile(join(root, 'contracts/error-codes.json'), 'utf8'));
/** 构建产物（dist/*.mjs）在类型层按对应源码模块取类型，运行期由 Node 直接加载。 */
const loadDist = <T>(specifier: string): Promise<T> => import(specifier) as Promise<T>;
const { createStore } = await loadDist<typeof import('../backend/store.ts')>('../backend/dist/store.mjs');
const { createAuth } = await loadDist<typeof import('../backend/auth.ts')>('../backend/dist/auth.mjs');
const { seed } = await loadDist<typeof import('../backend/seed.ts')>('../backend/dist/seed.mjs');
const { listProducts } = await loadDist<typeof import('../backend/service.ts')>('../backend/dist/service.mjs');
const { AppError } = await loadDist<typeof import('../backend/errors.ts')>('../backend/dist/errors.mjs');
const { handleApi } = await loadDist<typeof import('../backend/http.ts')>('../backend/dist/http.mjs');

const stocks = (rows: readonly Product[]): number[] => rows.map((row) => row.stock);

test('listProducts 的 minStock 筛选：缺省/空值不变，0 合法，边界与组合筛选', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'storefront-minstock-'));
  const store = createStore('file', join(dir, 'storefront.json'));
  await store.init(seed);
  try {
    assert.deepEqual(stocks(await listProducts(store, new URLSearchParams())), [100, 30, 5, 0]);
    assert.deepEqual(stocks(await listProducts(store, new URLSearchParams('minStock='))), [100, 30, 5, 0]);
    assert.deepEqual(stocks(await listProducts(store, new URLSearchParams('minStock=%20%20'))), [100, 30, 5, 0]);
    assert.deepEqual(stocks(await listProducts(store, new URLSearchParams('minStock=0'))), [100, 30, 5, 0]);
    assert.deepEqual(stocks(await listProducts(store, new URLSearchParams('minStock=5'))), [100, 30, 5]);
    assert.deepEqual(stocks(await listProducts(store, new URLSearchParams('minStock=30'))), [100, 30]);
    assert.deepEqual(stocks(await listProducts(store, new URLSearchParams('minStock=101'))), []);
    assert.deepEqual(stocks(await listProducts(store, new URLSearchParams('minStock=6&status=%E5%9C%A8%E5%94%AE'))), [100, 30]);
    assert.deepEqual(stocks(await listProducts(store, new URLSearchParams('minStock=30&q=KW-DESIGN'))), []);
  } finally {
    store.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('listProducts 的 minStock 非法值：抛出与既有筛选一致的 validationFailed', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'storefront-minstock-invalid-'));
  const store = createStore('file', join(dir, 'storefront.json'));
  await store.init(seed);
  try {
    for (const value of ['-1', '1.5', 'abc', '1e2', '+3', 'NaN', '999999999999999999999']) {
      await assert.rejects(
        () => listProducts(store, new URLSearchParams({ minStock: value })),
        (error) => error instanceof AppError && error.status === 422
          && error.code === errorCodes.VALIDATION_FAILED && error.message === '无效的最小库存',
        `minStock=${value} 应触发校验失败`,
      );
    }
  } finally {
    store.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('GET 商品列表接口支持 minStock 并返回既有校验失败错误码', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'storefront-minstock-api-'));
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
  try {
    const login = await fetch(`${base}${constants.LOGIN_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'viewer', password: 'viewer123' }),
    });
    const cookie = login.headers.get('set-cookie')?.split(';')[0] ?? '';
    const ok = await fetch(`${base}${constants.PRODUCTS_LIST_PATH}?minStock=5`, { headers: { cookie } });
    assert.equal(ok.status, 200);
    assert.deepEqual(stocks((await ok.json()).data.rows), [100, 30, 5]);
    const bad = await fetch(`${base}${constants.PRODUCTS_LIST_PATH}?minStock=-2`, { headers: { cookie } });
    assert.equal(bad.status, 422);
    const body = await bad.json();
    assert.equal(body.error.code, errorCodes.VALIDATION_FAILED);
    assert.equal(body.error.message, '无效的最小库存');
  } finally {
    await new Promise<void>((done) => server.close(() => done()));
    store.close();
    await rm(dir, { recursive: true, force: true });
  }
});
