import test from 'node:test';
import assert from 'node:assert/strict';
import { PORT_SUITES, TIER_CAPABILITIES, capabilityState, evaluateCompatibility, resolveCapability, createReferenceAdapter, runConformance, runConformanceMatrix, simulateOutbox, resolveConflict } from '../adapter-conformance.mjs';

test('端口一致性套件 × 档位矩阵：16 端口 × G0/G1/G2/G3/G4/G6 全过', async () => {
  assert.equal(Object.keys(PORT_SUITES).length, 16);
  for (const [port, id] of Object.entries(PORT_SUITES)) { assert.match(id, /^conformance\.[A-Za-z]+\/v1$/); assert.ok(!/http|sql|redis|websocket/i.test(port), `端口名应技术中立：${port}`); }
  const m = await runConformanceMatrix();
  assert.equal(m.tiers.length, 6);
  assert.equal(m.total, 96);
  assert.equal(m.pass, 96);
});

test('外部服务三分法：HTTP 适配器全联网档共用；②长连接看 realtime.duplex；③服务端看承载能力', async () => {
  for (const tier of ['G1', 'G2', 'G4', 'G6']) {
    const store = createReferenceAdapter('DocumentStore', tier, TIER_CAPABILITIES[tier]);
    assert.equal(store.name, 'http-document-store', `${tier} 应使用①类 HTTP 适配器`);
    assert.equal(store.compatibility, 'compatible');
    const r = await runConformance('DocumentStore', store); assert.ok(r.results.every((x) => x.ok));
  }
  const g0 = createReferenceAdapter('DocumentStore', 'G0', TIER_CAPABILITIES.G0);
  assert.equal(g0.name, 'local-collection');
  assert.equal(g0.compatibility, 'compatible', '本地配方不要求 outboundHttp');
  const g0rt = createReferenceAdapter('RealtimeChannel', 'G0', TIER_CAPABILITIES.G0);
  assert.equal(g0rt.publish({ x: 1 }).status, 'queued');
  assert.equal(g0rt.publish({ x: 1 }).refreshOnOpen, true);
  const g1rt = createReferenceAdapter('RealtimeChannel', 'G1', TIER_CAPABILITIES.G1);
  assert.equal(g1rt.name, 'client-websocket');
  assert.equal(g1rt.publish({ x: 1 }).status, 'delivered');
  const g4rt = createReferenceAdapter('RealtimeChannel', 'G4', TIER_CAPABILITIES.G4);
  assert.equal(g4rt.name, 'server-duplex');
  const noWs = { ...TIER_CAPABILITIES.G1, realtime: { duplex: 'none' } };
  assert.equal(createReferenceAdapter('RealtimeChannel', 'G1', noWs).name, 'broadcast');
  const g0pay = createReferenceAdapter('PaymentGateway', 'G0', TIER_CAPABILITIES.G0);
  assert.equal(g0pay.charge('o1', 100).status, 'accepted_pending');
  const g1pay = createReferenceAdapter('PaymentGateway', 'G1', TIER_CAPABILITIES.G1);
  assert.equal(g1pay.charge('o1', 100).status, 'paid');
  assert.equal(createReferenceAdapter('Scheduler', 'G0', TIER_CAPABILITIES.G0).name, 'on-open-catchup');
  assert.equal(createReferenceAdapter('Scheduler', 'G4', TIER_CAPABILITIES.G4).name, 'external-scheduler');
});

test('热铁盒 G3 事实基线：出站/后台/定时未实测（null）不判 compatible，降级实现不裁功能', async () => {
  assert.equal(capabilityState(null), 'unknown');
  assert.equal(capabilityState('true'), 'unknown');
  assert.equal(capabilityState(true), true);
  assert.equal(capabilityState(false), false);
  assert.equal(evaluateCompatibility({ outboundHttp: true }, TIER_CAPABILITIES.G3).compatibility, 'unknown');
  assert.equal(evaluateCompatibility({ outboundHttp: true }, { ...TIER_CAPABILITIES.G3, network: { outbound: true } }).compatibility, 'compatible');
  assert.equal(evaluateCompatibility({ outboundHttp: true }, TIER_CAPABILITIES.G0).compatibility, 'incompatible');
  assert.equal(evaluateCompatibility({ background: true }, TIER_CAPABILITIES.G3).compatibility, 'unknown');
  assert.equal(resolveCapability(TIER_CAPABILITIES.G3, 'websocket'), true, 'FAQ 确认 WebSocket=server-duplex');
  const g3Store = createReferenceAdapter('DocumentStore', 'G3', TIER_CAPABILITIES.G3);
  assert.equal(g3Store.name, 'local-collection');
  assert.equal(g3Store.fidelity, 'local-equivalent');
  assert.equal(g3Store.compatibility, 'compatible', '所选本地实现不依赖 unknown 能力');
  const r = await runConformance('DocumentStore', g3Store); assert.ok(r.results.every((x) => x.ok));
  assert.equal(createReferenceAdapter('Scheduler', 'G3', TIER_CAPABILITIES.G3).name, 'on-open-catchup');
  assert.equal(createReferenceAdapter('RealtimeChannel', 'G3', TIER_CAPABILITIES.G3).name, 'server-duplex');
  const probed = { ...TIER_CAPABILITIES.G3, network: { outbound: true, inbound: true } };
  const g3Probed = createReferenceAdapter('DocumentStore', 'G3', probed);
  assert.equal(g3Probed.name, 'http-document-store');
  assert.equal(g3Probed.compatibility, 'compatible');
});

test('Transactional Outbox：at-least-once、稳定幂等键、按聚合保序、恢复补做、重复投递去重、死信', () => {
  const effects = [
    { id: 'a1', aggregateId: 'A', idempotencyKey: 'k-a1' },
    { id: 'b1', aggregateId: 'B', idempotencyKey: 'k-b1' },
    { id: 'a2', aggregateId: 'A', idempotencyKey: 'k-a2' },
  ];
  // 离线写入：pending，不丢意图
  const pending = simulateOutbox({ effects, offline: false });
  assert.equal(pending.outbox.length, 3);
  const offlineRun = simulateOutbox({ effects, offline: true, duplicateAtRecovery: true });
  assert.equal(offlineRun.applied, 3, '重复投递也只产生 3 个业务效果');
  assert.equal(offlineRun.keys.length, 3);
  // 重复投递条目被 dedupe，不新增 applied
  assert.ok(offlineRun.outbox.some((e) => e.status === 'deduped'));
  // 按聚合保序：A 的 a1 在 a2 前
  const orderIds = offlineRun.order.map((e) => e.id);
  assert.ok(orderIds.indexOf('a1') < orderIds.indexOf('a2'), '同聚合 a1 必须先于 a2');
  // 失败进死信
  const dead = simulateOutbox({ effects, offline: true, failIds: ['a2'] });
  assert.equal(dead.dead, 1);
  assert.equal(dead.outbox.find((e) => e.id === 'a2').status, 'dead');
  assert.equal(dead.applied, 2);
  // 至少一次：同一稳定键多次执行只保留一次
  const dup = simulateOutbox({ effects: [{ id: 'x', idempotencyKey: 'same' }, { id: 'y', idempotencyKey: 'same' }], offline: true });
  assert.equal(dup.applied, 1);
});

test('冲突策略五选一 + 语义冲突必须权威端校验', () => {
  const local = { amount: 80, updatedAt: 2, note: 'local' };
  const remote = { amount: 100, updatedAt: 1, note: 'remote', stock: 5 };
  assert.equal(resolveConflict('LWW', local, remote).resolved.amount, 80);
  const merge = resolveConflict('field-merge', local, remote);
  assert.equal(merge.resolved.amount, 80);
  assert.equal(merge.resolved.stock, 5);
  assert.equal(merge.resolved.note, 'local');
  const sr = resolveConflict('server-rule', local, remote);
  assert.equal(sr.needsServerValidation, true);
  assert.equal(sr.resolved.amount, 100);
  const manual = resolveConflict('manual', local, remote);
  assert.equal(manual.resolved, null);
  assert.equal(manual.needsServerValidation, true);
  const crdt = resolveConflict('CRDT', local, remote);
  assert.equal(crdt.needsServerValidation, true, '金额语义冲突 CRDT 合并后仍须权威端校验');
  const crdtNoConflict = resolveConflict('CRDT', { note: 'a', updatedAt: 1 }, { note: 'b', updatedAt: 1 });
  assert.equal(crdtNoConflict.needsServerValidation, false);
});
