import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAppStore, loadCrudPage, restoreCrudRecord, purgeCrudRecord,
  batchUpdateCrudRecords, batchRemoveCrudRecords, importCrudRecords, exportCrudRecords, runCrudAction,
} from '../src/index.mjs';

function makeClient() {
  const calls = [];
  return {
    calls,
    async page(query) { calls.push(['page', query]); return { rows: [{ id: 'o1' }], total: 1 }; },
    async restore(id, options) { calls.push(['restore', id, options]); return { id, deleted: false }; },
    async purge(id, options) { calls.push(['purge', id, options]); return { purged: true, id }; },
    async batchUpdate(ids, values, options) { calls.push(['batchUpdate', ids, values, options]); return { ok: true, affected: ids.length, rows: ids.map((id) => ({ id })) }; },
    async batchRemove(ids, options) { calls.push(['batchRemove', ids, options]); if (ids.includes('bad')) { const e = new Error('删除冲突'); e.fields = { ids: '包含已删除记录' }; throw e; } return { ok: true, affected: ids.length, softDeleted: true }; },
    async importRows(payload) { calls.push(['importRows', payload]); if (payload?.fail) { const e = new Error('导入校验失败'); e.fields = { rows: '第 1 行非法' }; throw e; } return { ok: true, created: 1, failed: 0, errors: [], ids: ['n1'] }; },
    async exportRows(query) { calls.push(['exportRows', query]); return { columns: ['name'], rows: [{ name: '甲' }], total: 1, truncated: false, csv: 'name\r\n甲' }; },
    async runAction(action, payload) { calls.push(['runAction', action, payload]); if (payload?.id === 'bad') throw new Error('状态不允许'); return { id: payload.id, status: 'submitted' }; },
  };
}

test('restore/purge 与批量 thunk：调对方法、带版本、成功后失效资源键', async () => {
  const store = createAppStore();
  const client = makeClient();
  await store.dispatch(loadCrudPage({ key: 'orders', client, query: {} }));
  const r = await store.dispatch(restoreCrudRecord({ client, id: 'o1', version: 2, key: 'orders' }));
  assert.equal(r.deleted, false);
  assert.deepEqual(client.calls.at(-1), ['restore', 'o1', { version: 2 }]);
  assert.equal(store.getState().resources.orders.status, 'idle');
  const p = await store.dispatch(purgeCrudRecord({ client, id: 'o1', version: 3, key: 'orders' }));
  assert.equal(p.purged, true);
  assert.deepEqual(client.calls.at(-1), ['purge', 'o1', { version: 3 }]);

  let seen = null;
  const b = await store.dispatch(batchUpdateCrudRecords({ client, ids: ['o1', 'o2'], values: { status: 'paid' }, versions: [1, 2], key: 'orders', onSuccess: (result) => { seen = result; } }));
  assert.equal(b.affected, 2);
  assert.equal(seen.affected, 2);
  assert.deepEqual(client.calls.at(-1), ['batchUpdate', ['o1', 'o2'], { status: 'paid' }, { versions: [1, 2] }]);
  const bd = await store.dispatch(batchRemoveCrudRecords({ client, ids: ['o1'], key: 'orders' }));
  assert.equal(bd.softDeleted, true);
  await assert.rejects(() => store.dispatch(batchRemoveCrudRecords({ client, ids: ['bad'], key: 'orders' })), /删除冲突/);
  assert.deepEqual(store.getState().form.fields.ids.error, '包含已删除记录');
  assert.equal(store.getState().form.submitError, '删除冲突');
});

test('import/export/流程动作 thunk：错误回填、结果透传、参数校验', async () => {
  const store = createAppStore();
  const client = makeClient();
  await store.dispatch(loadCrudPage({ key: 'orders', client, query: {} }));
  const imported = await store.dispatch(importCrudRecords({ client, payload: { csv: 'name\n甲' }, key: 'orders' }));
  assert.equal(imported.created, 1);
  assert.deepEqual(client.calls.at(-1), ['importRows', { csv: 'name\n甲' }]);
  assert.equal(store.getState().resources.orders.status, 'idle');

  await assert.rejects(() => store.dispatch(importCrudRecords({ client, payload: { fail: true }, key: 'orders' })), /导入校验失败/);
  assert.equal(store.getState().form.fields.rows.error, '第 1 行非法');
  assert.equal(store.getState().form.submitting, false);

  const exported = await store.dispatch(exportCrudRecords({ client, query: { keyword: '甲' }, key: 'orders' }));
  assert.equal(exported.csv, 'name\r\n甲');
  assert.deepEqual(client.calls.at(-1), ['exportRows', { keyword: '甲' }]);

  const action = await store.dispatch(runCrudAction({ client, action: 'submit', payload: { id: 'o1' }, key: 'orders' }));
  assert.equal(action.status, 'submitted');
  assert.deepEqual(client.calls.at(-1), ['runAction', 'submit', { id: 'o1' }]);
  assert.equal(store.getState().resources.orders.status, 'idle');
  await assert.rejects(() => store.dispatch(runCrudAction({ client, action: 'pay', payload: { id: 'bad' }, key: 'orders' })), /状态不允许/);
  assert.equal(store.getState().form.submitError, '状态不允许');

  assert.throws(() => restoreCrudRecord({ id: 'x' }), /restore/);
  assert.throws(() => purgeCrudRecord({ id: 'x' }), /purge/);
  assert.throws(() => batchUpdateCrudRecords({ ids: ['x'], values: {} }), /batchUpdate/);
  assert.throws(() => batchRemoveCrudRecords({ ids: ['x'] }), /batchRemove/);
  assert.throws(() => importCrudRecords({ payload: {} }), /importRows/);
  assert.throws(() => exportCrudRecords({}), /exportRows/);
  assert.throws(() => runCrudAction({ action: '', payload: {} }), /action|runAction/);
});
