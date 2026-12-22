import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAppStore,
  loadCrudPage,
  createCrudRecord,
  updateCrudRecord,
  deleteCrudRecord,
} from '../src/index.mjs';

function makeClient() {
  const calls = [];
  const client = {
    calls,
    async page(query) {
      calls.push(['page', query]);
      if (query?.fail) throw new Error('加载炸了');
      return { rows: [{ id: 'p1', name: '铜线' }], total: 1, page: 2, pageSize: 10, nextCursor: 'c1', engine: 'memory' };
    },
    async add(values) {
      calls.push(['add', values]);
      if (values.fail) {
        const error = new Error('字段校验失败');
        error.fields = { sku: '已存在' };
        throw error;
      }
      return { id: 'p2', ...values };
    },
    async update(id, values, options) {
      calls.push(['update', id, values, options]);
      return { id, ...values };
    },
    async remove(id, options) {
      calls.push(['remove', id, options]);
      return { ok: true, id };
    },
  };
  return client;
}

test('loadCrudPage：保留分页元数据并驱动 loading/success/error', async () => {
  const store = createAppStore();
  const client = makeClient();
  const page = await store.dispatch(loadCrudPage({ key: 'products', client, query: { page: 2, pageSize: 10 } }));
  assert.equal(page.total, 1);
  const entry = store.getState().resources.products;
  assert.equal(entry.status, 'success');
  assert.equal(entry.total, 1);
  assert.equal(entry.page, 2);
  assert.equal(entry.pageSize, 10);
  assert.equal(entry.nextCursor, 'c1');
  assert.equal(entry.engine, 'memory');
  assert.deepEqual(entry.rows, [{ id: 'p1', name: '铜线' }]);

  await assert.rejects(() => store.dispatch(loadCrudPage({ key: 'products', client, query: { fail: true } })), /加载炸了/);
  assert.equal(store.getState().resources.products.status, 'error');
  assert.equal(store.getState().resources.products.error, '加载炸了');
});

test('create/update/delete thunk：提交态、字段错误回填、成功后失效资源键', async () => {
  const store = createAppStore();
  const client = makeClient();
  await store.dispatch(loadCrudPage({ key: 'products', client, query: {} }));
  assert.equal(store.getState().resources.products.status, 'success');

  const created = await store.dispatch(createCrudRecord({ client, values: { name: '开关', sku: 'SW-1' }, key: 'products' }));
  assert.equal(created.id, 'p2');
  assert.equal(store.getState().form.submitting, false);
  assert.equal(store.getState().form.submitError, null);
  assert.equal(store.getState().resources.products.status, 'idle', '新增后资源失效');

  await assert.rejects(() => store.dispatch(createCrudRecord({ client, values: { fail: true }, key: 'products' })), /字段校验失败/);
  assert.equal(store.getState().form.submitError, '字段校验失败');
  assert.deepEqual(store.getState().form.fields.sku.error, '已存在');

  const updated = await store.dispatch(updateCrudRecord({ client, id: 'p2', values: { name: '新名' }, version: 3, key: 'products' }));
  assert.equal(updated.name, '新名');
  assert.deepEqual(client.calls.at(-1), ['update', 'p2', { name: '新名' }, { version: 3 }]);

  const removed = await store.dispatch(deleteCrudRecord({ client, id: 'p2', version: 4, key: 'products' }));
  assert.deepEqual(removed, { ok: true, id: 'p2' });
  assert.deepEqual(client.calls.at(-1), ['remove', 'p2', { version: 4 }]);
  assert.equal(store.getState().resources.products.status, 'idle');

  assert.throws(() => loadCrudPage({ key: 'x' }), /page/);
  assert.throws(() => createCrudRecord({ values: {} }), /add/);
  assert.throws(() => updateCrudRecord({ id: 'p1', values: {} }), /update/);
  assert.throws(() => deleteCrudRecord({ id: 'p1' }), /remove/);
});