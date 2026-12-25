import test from 'node:test';
import assert from 'node:assert/strict';
import { CrudClient, CrudRequestError, ConflictError } from '../src/index.mjs';

function mockFetch(handler) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const result = await handler(url, init);
    return { ok: result.status >= 200 && result.status < 300, status: result.status, text: async () => (result.body === undefined ? '' : JSON.stringify(result.body)) };
  };
  return { fetchImpl, calls };
}

test('CrudClient：动作 URL/方法/JSON 头/鉴权头/请求体与结果解析', async () => {
  const { fetchImpl, calls } = mockFetch((url, init) => {
    const body = JSON.parse(init.body);
    if (url === '/api/products/page') return { status: 200, body: { rows: [{ id: 'p1' }], total: 1 } };
    if (url === '/api/products/info') return { status: 200, body: { id: body.id } };
    if (url === '/api/products/add') return { status: 200, body: { id: 'p2', ...body } };
    if (url === '/api/products/update') return { status: 200, body: { id: body.id, values: body.values, version: body.version } };
    if (url === '/api/products/remove') return { status: 200, body: { ok: true, id: body.id } };
    if (url === '/api/products/list') return { status: 200, body: { rows: [] } };
    return { status: 404, body: { error: '未知动作' } };
  });
  const client = new CrudClient({
    baseUrl: '/api/',
    resource: 'products',
    fetchImpl,
    headers: { 'x-app': 'demo' },
    getAuthHeaders: async () => ({ authorization: 'Bearer token-1' }),
  });
  assert.deepEqual(await client.page({ page: 1, pageSize: 10 }), { rows: [{ id: 'p1' }], total: 1 });
  assert.equal(calls[0].url, '/api/products/page');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers['content-type'], 'application/json');
  assert.equal(calls[0].init.headers['x-app'], 'demo');
  assert.equal(calls[0].init.headers.authorization, 'Bearer token-1');
  assert.deepEqual(JSON.parse(calls[0].init.body), { page: 1, pageSize: 10 });

  assert.deepEqual(await client.info('p1'), { id: 'p1' });
  assert.deepEqual(await client.add({ name: '铜线' }), { id: 'p2', name: '铜线' });
  assert.deepEqual(await client.update('p2', { name: '新名' }, { version: 3 }), { id: 'p2', values: { name: '新名' }, version: 3 });
  assert.deepEqual(await client.remove('p2', { version: 4 }), { ok: true, id: 'p2' });
  assert.deepEqual(await client.list({ limit: 5 }), { rows: [] });
  assert.deepEqual(JSON.parse(calls.at(-1).init.body), { limit: 5 });
});

test('CrudClient：401/403/400 带字段、409 归 ConflictError、500 缺省文案', async () => {
  const statuses = [];
  const { fetchImpl } = mockFetch((url) => {
    const next = statuses.shift();
    return next;
  });
  const client = new CrudClient({ baseUrl: '/api', resource: 'products', fetchImpl });

  statuses.push({ status: 400, body: { error: '字段校验失败', code: 'VALIDATION_FAILED', fields: { sku: '已存在' } } });
  await assert.rejects(() => client.add({ sku: 'A' }), (e) => {
    assert.ok(e instanceof CrudRequestError);
    assert.equal(e.status, 400);
    assert.equal(e.code, 'VALIDATION_FAILED');
    assert.deepEqual(e.fields, { sku: '已存在' });
    return true;
  });

  statuses.push({ status: 409, body: { error: '已被其他写入更新', code: 'ConflictError' } });
  await assert.rejects(() => client.update('p1', { name: 'x' }), (e) => e instanceof ConflictError && e.status === 409 && /其他写入/.test(e.message));

  statuses.push({ status: 403, body: { error: '没有操作权限', code: 'FORBIDDEN' } });
  await assert.rejects(() => client.remove('p1'), (e) => e instanceof CrudRequestError && e.status === 403 && e.code === 'FORBIDDEN');

  statuses.push({ status: 500, body: {} });
  await assert.rejects(() => client.info('p1'), (e) => e instanceof CrudRequestError && e.status === 500 && /HTTP 500/.test(e.message));

  assert.throws(() => new CrudClient({ resource: '' }), /resource/);
  assert.throws(() => new CrudClient({ resource: 'x', fetchImpl: null }), /fetch/);
});

test('CrudClient：凭证策略默认 same-origin，显式 include/omit 透传，非法值抛 TypeError', async () => {
  const { fetchImpl, calls } = mockFetch(() => ({ status: 200, body: { rows: [] } }));

  const defaultClient = new CrudClient({ resource: 'products', fetchImpl });
  await defaultClient.page({});
  assert.equal(defaultClient.credentials, 'same-origin');
  assert.equal(calls.at(-1).init.credentials, 'same-origin');

  const includeClient = new CrudClient({ resource: 'products', credentials: 'include', fetchImpl });
  await includeClient.page({});
  assert.equal(includeClient.credentials, 'include');
  assert.equal(calls.at(-1).init.credentials, 'include');

  const omitClient = new CrudClient({ resource: 'products', credentials: 'omit', fetchImpl });
  await omitClient.page({});
  assert.equal(omitClient.credentials, 'omit');
  assert.equal(calls.at(-1).init.credentials, 'omit');

  assert.throws(
    () => new CrudClient({ resource: 'products', credentials: 'cross-site' }),
    /CrudClient credentials 取值须为 same-origin \/ include \/ omit/,
  );
});