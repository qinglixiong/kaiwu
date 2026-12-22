import test from 'node:test';
import assert from 'node:assert/strict';
import { defineResourceContract } from '#b07';
import { createMemoryDataSource, createOutboxStore } from '#e04';
import { createMemoryBus, createMemoryCursorStore } from '#f01';
import { createOutboundWebhookClient, verifyWebhook } from '#f03';
import {
  CONNECTOR_MANIFEST, createConnectorRegistry, createWebhookConnector,
  createAutomationEngine, createOutboxWorker,
} from '../src/index.mjs';

const contract = defineResourceContract({
  name: 'orders', title: '订单',
  fields: [{ name: 'amount', label: '金额', type: 'number' }],
  automations: [{
    name: 'paid-followup', event: 'orders.paid',
    when: { field: 'amount', op: 'gt', value: 100 },
    maxAttempts: 2, backoffMs: 100,
    actions: [
      { type: 'notify', channel: 'email', template: 'paid', to: 'owner@example.com', vars: { orderId: '{{after.id}}', amount: '{{after.amount}}' } },
      { type: 'inbox', kind: 'todo', to: 'u-fin', title: '大单已收款 {{after.id}}', body: '金额 {{after.amount}}' },
      { type: 'webhook', connector: 'erp', payload: { eventId: '{{event.id}}', orderId: '{{after.id}}', amount: '{{after.amount}}' } },
      { type: 'useCase', useCase: 'syncErp', payload: { orderId: '{{after.id}}' } },
    ],
  }],
});

function makeEvent(id, amount) {
  return {
    id, source: 'crud:orders', type: 'orders.paid', specversion: '1.0', time: '2026-12-21T00:00:00.000Z',
    subject: 'orders/o1', data: { resource: 'orders', action: 'pay', id: 'o1', tenant: 't1', before: { amount: 1 }, after: { id: 'o1', amount } },
  };
}

async function setup({ fetchImpl, webhookSecret = 'whsec_super_secret_value' } = {}) {
  let seq = 0;
  let now = 100000;
  const clock = { now: () => now };
  const ids = { newId: () => `auto${++seq}` };
  const source = createMemoryDataSource();
  const inboxSource = createMemoryDataSource();
  const sent = [];
  const notificationService = {
    async send(msg) {
      const key = `${msg.channel}:${msg.idempotencyKey ?? ''}`;
      if (sent.some((s) => `${s.channel}:${s.idempotencyKey ?? ''}` === key && msg.idempotencyKey)) return { id: null, status: 'duplicate' };
      sent.push(msg);
      return { id: `n${sent.length}`, status: 'sent' };
    },
  };
  const remoteRequests = [];
  const f3 = createOutboundWebhookClient({
    fetchImpl: fetchImpl ?? (async (url, init) => { remoteRequests.push({ url, init }); return new Response('ok', { status: 200 }); }),
    lookup: async () => [{ address: '93.184.216.34', family: 4 }],
    now: () => now,
  });
  const connectors = createConnectorRegistry({
    adapters: { erp: createWebhookConnector({ name: 'erp', webhookClient: f3, url: 'https://hooks.example.com/erp', secret: webhookSecret }) },
  });
  const useCaseCalls = [];
  const useCaseRuntime = {
    listDeclarations: () => [{ name: 'syncErp' }],
    async run(args) { useCaseCalls.push(args); return { ok: true, orderId: args.payload.orderId }; },
  };
  const engine = createAutomationEngine({
    contracts: [contract], source, ids, clock, connectors, notificationService, inboxSource, useCaseRuntime,
    allowedUseCases: ['syncErp'], useCaseActor: { id: 'u-system', perms: ['*'] },
  });
  return { engine, source, inboxSource, notificationService, sent, connectors, remoteRequests, useCaseCalls, clock, setNow: (v) => { now = v; }, webhookSecret };
}

test('S29 自动化：条件订阅→通知/站内信待办/Webhook 签名/白名单用例，步骤日志与事件幂等', async () => {
  const ctx = await setup();
  const ignored = await ctx.engine.handleEvent(makeEvent('e0', 50));
  assert.equal(ignored.created.length, 0, '条件不满足不创建运行');
  const created = await ctx.engine.handleEvent(makeEvent('e1', 500));
  assert.equal(created.created.length, 1);
  const runId = created.created[0].run.id;
  // 同一事件重复投递不新建运行
  const dup = await ctx.engine.handleEvent(makeEvent('e1', 500));
  assert.equal(dup.created[0].duplicate, true);
  assert.equal((await ctx.engine.listRuns()).length, 1);

  const out = await ctx.engine.runOnce({ now: 100000 });
  assert.equal(out.count, 1);
  const run = await ctx.engine.getRun(runId);
  assert.equal(run.status, 'completed');
  assert.equal(run.stepIndex, 4);
  assert.equal(run.steps.length, 4);
  assert.ok(run.steps.every((s) => s.status === 'ok'));
  assert.equal(ctx.sent.length, 1);
  assert.equal(ctx.sent[0].to, 'owner@example.com');
  assert.equal(ctx.sent[0].vars.orderId, 'o1');
  const inbox = (await ctx.inboxSource.list({})).rows;
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].kind, 'todo');
  assert.equal(inbox[0].to, 'u-fin');
  assert.match(inbox[0].title, /o1/);
  assert.equal(ctx.remoteRequests.length, 1);
  const req = ctx.remoteRequests[0];
  const verified = verifyWebhook({
    id: req.init.headers['webhook-id'], timestamp: req.init.headers['webhook-timestamp'],
    payload: req.init.body, signature: req.init.headers['webhook-signature'],
    secret: ctx.webhookSecret, now: () => 100000,
  });
  assert.equal(verified.id, 'e1');
  assert.deepEqual(JSON.parse(req.init.body), { eventId: 'e1', orderId: 'o1', amount: '500' });
  assert.equal(JSON.stringify(run).includes(ctx.webhookSecret), false, '步骤日志不含 secret');
  assert.equal(JSON.stringify(ctx.connectors.describe()).includes(ctx.webhookSecret), false);
  assert.equal(ctx.useCaseCalls.length, 1);
  assert.deepEqual(ctx.useCaseCalls[0].payload, { orderId: 'o1' });
  assert.equal(ctx.useCaseCalls[0].tenant, 't1');

  // 再跑一次不应重放任何已完成动作
  await ctx.engine.runOnce({ now: 101000 });
  assert.equal(ctx.sent.length, 1);
  assert.equal(ctx.useCaseCalls.length, 1);
});

test('S29 自动化：失败即停、退避重试、死信查看与安全重放（外部成功步骤不重用）', async () => {
  let failRemote = true;
  let remoteCalls = 0;
  const ctx = await setup({
    fetchImpl: async () => {
      remoteCalls += 1;
      if (failRemote) return new Response('down', { status: 503 });
      return new Response('ok', { status: 200 });
    },
  });
  const created = await ctx.engine.handleEvent(makeEvent('e2', 800));
  const runId = created.created[0].run.id;
  let out = await ctx.engine.runOnce({ now: 100000 });
  let run = await ctx.engine.getRun(runId);
  assert.equal(run.status, 'pending');
  assert.equal(run.attempts, 1);
  assert.equal(run.stepIndex, 2, '通知与站内信成功已推进到 Webhook 步骤');
  assert.equal(ctx.sent.length, 1, '通知只发一次');
  assert.equal((await ctx.inboxSource.list({})).rows.length, 1, '纯 DB 的站内信步骤已提交');
  assert.equal(ctx.useCaseCalls.length, 0, '失败后续步骤未执行');
  assert.equal(run.nextRunAt, 100100);

  // 未到退避时间不执行
  out = await ctx.engine.runOnce({ now: 100050 });
  assert.equal(out.count, 0);
  out = await ctx.engine.runOnce({ now: 100100 });
  run = await ctx.engine.getRun(runId);
  assert.equal(run.status, 'dead', '达到 maxAttempts 进死信');
  assert.equal(run.attempts, 2);
  assert.equal(ctx.sent.length, 1, '重试不重放已成功的通知步骤');
  const dead = await ctx.engine.listDead();
  assert.equal(dead.length, 1);
  assert.equal(dead[0].id, runId);
  assert.equal(dead[0].steps.filter((s) => s.status === 'failed').length, 2);

  failRemote = false;
  const replayed = await ctx.engine.replayDead(runId, { now: 100200, actor: { id: 'u-admin' } });
  assert.equal(replayed.status, 'pending');
  assert.equal(replayed.stepIndex, 2);
  assert.equal(replayed.attempts, 0);
  out = await ctx.engine.runOnce({ now: 100200 });
  run = await ctx.engine.getRun(runId);
  assert.equal(run.status, 'completed');
  assert.equal(ctx.sent.length, 1, '死信重放不从头重放通知');
  assert.equal((await ctx.inboxSource.list({})).rows.length, 1);
  assert.equal(ctx.useCaseCalls.length, 1);
  assert.equal(remoteCalls, 3, '失败2次+重放成功1次');
  await assert.rejects(() => ctx.engine.replayDead(runId), (e) => e.status === 409);
});

test('S29 连接器清单与 Outbox Worker：relay 崩溃重启不丢事件、消费端按事件 ID 去重', async () => {
  assert.deepEqual(CONNECTOR_MANIFEST.map((c) => c.kind), ['email', 'sms', 'storage', 'payment', 'webhook']);
  const registry = createConnectorRegistry({ adapters: { mail: { kind: 'email', send: async () => ({ ok: true }) } } });
  const manifest = registry.manifest();
  assert.equal(manifest.find((c) => c.kind === 'email').configured, 1);
  assert.equal(manifest.find((c) => c.kind === 'payment').configured, 0);
  await assert.rejects(() => registry.invoke('nope', {}), (e) => e.code === 'CONNECTOR_UNKNOWN');

  let seq = 0;
  const outboxSource = createMemoryDataSource();
  const outbox = createOutboxStore({ source: outboxSource, ids: { newId: () => `o${++seq}` }, now: () => 1700000000000 });
  await outbox.append({ event: { id: 'ev-1', source: 'crud:orders', type: 'orders.paid', specversion: '1.0', data: { id: 'o1' } }, key: 'orders:o1' });
  await outbox.append({ event: { id: 'ev-2', source: 'crud:orders', type: 'orders.paid', specversion: '1.0', data: { id: 'o2' } }, key: 'orders:o2' });

  const bus = createMemoryBus();
  const delivered = [];
  const handler = async (event) => { delivered.push(event.id); };
  const seenSet = new Set();
  const seenStore = { async has(k) { return seenSet.has(k); }, async mark(k) { seenSet.add(k); } };
  // 模拟 relay 崩溃：发布成功后游标保存失败
  let failCursorOnce = true;
  const baseCursor = createMemoryCursorStore();
  const flakyCursor = {
    async load(name) { return baseCursor.load(name); },
    async save(name, cursor) {
      if (failCursorOnce) { failCursorOnce = false; throw new Error('cursor save crash'); }
      return baseCursor.save(name, cursor);
    },
  };
  const crashed = createOutboxWorker({ outbox, bus, cursorStore: flakyCursor, seenStore, handler, group: 'g1' });
  await assert.rejects(() => crashed.pump(), /cursor save crash/);
  assert.equal(delivered.length, 0, '崩溃时尚未消费');

  // 重启：同一游标存储仍为 0，relay 重放同批事件；消费端按事件 ID 去重
  const restarted = createOutboxWorker({ outbox, bus, cursorStore: flakyCursor, seenStore, handler, group: 'g1' });
  const out = await restarted.pump();
  assert.equal(out.relayed.published, 2);
  assert.equal(out.processed, 2);
  assert.equal(out.duplicates, 2, '重放的同批事件被消费端幂等跳过');
  assert.deepEqual(delivered, ['ev-1', 'ev-2'], '每个事件恰好生效一次');
  assert.equal(bus.stats()['domain-events'].messages, 4, '至少一次投递产生重复消息');
  // 再次 pump 无新消息
  const again = await restarted.pump();
  assert.equal(again.processed, 0);
  assert.equal(again.duplicates, 0);
  assert.equal(delivered.length, 2);
});
