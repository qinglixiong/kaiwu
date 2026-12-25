import test from 'node:test';
import assert from 'node:assert/strict';
import { createOfflineClient, TransportError } from '#a06';

function memoryStorage() {
  const map = new Map();
  return { map, async getItem(k) { return map.has(k) ? map.get(k) : null; }, async setItem(k, v) { map.set(k, v); } };
}

test('S31 A06 离线客户端：本地队列持久化/去重、flush 成功与冲突、pull 缓存、解决冲突', async () => {
  const storage = memoryStorage();
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : null });
    const json = (status, body) => ({ ok: status < 400, status, async text() { return JSON.stringify(body); } });
    if (url.endsWith('/data-ops/offline/push')) {
      const changes = JSON.parse(init.body).changes;
      return json(200, {
        applied: changes.filter((c) => c.idempotencyKey !== 'k-conflict').map((c) => c.idempotencyKey),
        results: changes.map((c) => c.idempotencyKey === 'k-conflict' ? { idempotencyKey: c.idempotencyKey, status: 'ok' } : { idempotencyKey: c.idempotencyKey, status: 'ok' }),
        conflicts: changes.filter((c) => c.idempotencyKey === 'k-conflict').map((c) => ({ conflictId: 'oc1', idempotencyKey: c.idempotencyKey, code: 'OFFLINE_CONFLICT' })),
        cursor: 999,
      });
    }
    if (url.includes('/data-ops/offline/pull')) return json(200, { rows: [{ id: 'o1', code: 'A', updatedAt: 5 }], cursor: 500 });
    if (url.endsWith('/data-ops/offline/conflicts/resolve')) return json(200, { status: 'resolved' });
    return json(404, { message: 'not found' });
  };
  const client = createOfflineClient({ baseUrl: 'https://demo.test', fetchImpl, storage, now: () => 1000 });
  const item = await client.enqueue({ resource: 'orders', op: 'create', payload: { code: 'A' } });
  assert.ok(item.idempotencyKey.startsWith('offline-'));
  await client.enqueue({ resource: 'orders', op: 'create', idempotencyKey: 'k-conflict', payload: { code: 'B' } });
  await client.enqueue({ resource: 'orders', op: 'create', idempotencyKey: 'k-conflict', payload: { code: 'B' } });
  assert.equal((await client.queue()).length, 2);
  const out = await client.flush({ tenant: 't1' });
  assert.equal(out.results.length, 2);
  assert.equal((await client.queue()).length, 0);
  assert.equal((await client.conflicts()).length, 1);
  const pulled = await client.pull({ resource: 'orders', since: 100, tenant: 't1' });
  assert.equal(pulled.rows.length, 1);
  assert.equal((await client.cache('orders')).length, 1);
  const resolved = await client.resolveConflict({ conflictId: 'oc1', strategy: 'merge', payload: { code: 'C' }, tenant: 't1' });
  assert.equal(resolved.status, 'resolved');
  assert.equal((await client.conflicts())[0].resolved, true);
  assert.ok(calls.some((c) => c.url.includes('/data-ops/offline/pull?resource=orders')));
  // 错误响应转异常
  const badClient = createOfflineClient({ baseUrl: 'https://demo.test', fetchImpl: async () => ({ ok: false, status: 500, async text() { return JSON.stringify({ code: 'BOOM', message: '炸了' }); } }) });
  await assert.rejects(() => badClient.pull({ resource: 'orders' }), (e) => e.status === 500 && e.code === 'BOOM');
});

test('离线客户端：credentials include 透传；fetch 拒绝归一为 TransportError', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push(init);
    return { ok: true, status: 200, async text() { return JSON.stringify({ rows: [], cursor: 1 }); } };
  };
  const client = createOfflineClient({
    baseUrl: 'https://demo.test', fetchImpl, credentials: 'include',
  });
  await client.pull({ resource: 'orders' });
  assert.equal(calls[0].credentials, 'include');

  const cause = new TypeError('Failed to fetch');
  const netClient = createOfflineClient({ baseUrl: 'https://demo.test', fetchImpl: async () => { throw cause; } });
  await assert.rejects(netClient.pull({ resource: 'orders' }), (e) => {
    assert.ok(e instanceof TransportError);
    assert.equal(e.code, 'TRANSPORT_ERROR');
    assert.equal(e.cause, cause);
    return true;
  });
});
