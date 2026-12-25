import test from 'node:test';
import assert from 'node:assert/strict';
import { CrudClient } from '../src/index.mjs';

function mockFetch(handler) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init, body: init.body ? JSON.parse(init.body) : undefined });
    const result = handler(url, init, JSON.parse(init.body ?? '{}'));
    return { ok: result.status >= 200 && result.status < 300, status: result.status, text: async () => (result.body === undefined ? '' : JSON.stringify(result.body)) };
  };
  return { fetchImpl, calls };
}

test('CrudClient v2：info(include)/restore/purge/batch/import/export/runAction 的动作与载荷', async () => {
  const { fetchImpl, calls } = mockFetch((url, init, body) => {
    if (url.endsWith('/info')) return { status: 200, body: { id: body.id, included: body.include } };
    if (url.endsWith('/restore')) return { status: 200, body: { id: body.id, deleted: false, version: body.version } };
    if (url.endsWith('/purge')) return { status: 200, body: { purged: true, id: body.id } };
    if (url.endsWith('/batchUpdate')) return { status: 200, body: { ok: true, affected: body.ids.length } };
    if (url.endsWith('/batchRemove')) return { status: 200, body: { ok: true, affected: body.ids.length, softDeleted: true } };
    if (url.endsWith('/import')) return { status: 200, body: { ok: true, created: 1, ids: ['n1'] } };
    if (url.endsWith('/export')) return { status: 200, body: { columns: ['name'], rows: [], total: 0, csv: 'name' } };
    if (url.endsWith('/submit')) return { status: 200, body: { id: body.id, status: 'submitted' } };
    return { status: 404, body: { error: '未知动作' } };
  });
  const client = new CrudClient({ baseUrl: '/api', resource: 'orders', fetchImpl, getAuthHeaders: () => ({ authorization: 'Bearer t' }) });
  assert.deepEqual(await client.info('o1', { include: ['customer'] }), { id: 'o1', included: ['customer'] });
  assert.deepEqual(calls.at(-1).body, { id: 'o1', include: ['customer'] });
  assert.deepEqual(calls.at(-1).init.headers.authorization, 'Bearer t');

  assert.equal((await client.restore('o1', { version: 4 })).deleted, false);
  assert.equal(calls.at(-1).url, '/api/orders/restore');
  assert.deepEqual(calls.at(-1).body, { id: 'o1', version: 4 });
  assert.equal((await client.purge('o1', { version: 5 })).purged, true);
  assert.deepEqual(calls.at(-1).body, { id: 'o1', version: 5 });

  assert.equal((await client.batchUpdate(['o1', 'o2'], { status: 'paid' }, { versions: [1, 2] })).affected, 2);
  assert.equal(calls.at(-1).url, '/api/orders/batchUpdate');
  assert.deepEqual(calls.at(-1).body, { ids: ['o1', 'o2'], values: { status: 'paid' }, versions: [1, 2] });
  assert.equal((await client.batchRemove(['o1'], { versions: [1] })).softDeleted, true);
  assert.deepEqual(calls.at(-1).body, { ids: ['o1'], versions: [1] });

  assert.equal((await client.importRows('name\n甲')).created, 1);
  assert.equal(calls.at(-1).url, '/api/orders/import');
  assert.deepEqual(calls.at(-1).body, { csv: 'name\n甲' });
  assert.equal((await client.importRows({ rows: [{ name: '甲' }] })).created, 1);
  assert.deepEqual(calls.at(-1).body, { rows: [{ name: '甲' }] });

  assert.equal((await client.exportRows({ keyword: '甲' })).csv, 'name');
  assert.equal(calls.at(-1).url, '/api/orders/export');
  assert.deepEqual(calls.at(-1).body, { keyword: '甲' });

  assert.equal((await client.runAction('submit', { id: 'o1' })).status, 'submitted');
  assert.equal(calls.at(-1).url, '/api/orders/submit');
  assert.deepEqual(calls.at(-1).body, { id: 'o1' });
});
