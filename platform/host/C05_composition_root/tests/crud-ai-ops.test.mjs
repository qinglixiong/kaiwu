import test from 'node:test';
import assert from 'node:assert/strict';
import { defineResourceContract, defineModuleManifest } from '#b07';
import {
  createAiOperationsBridge, createMcpGateway, assembleModules, createTenantConsoleBridge,
  createOfflineSyncBridge, OfflineSyncError,
} from '../src/index.mjs';

const order = defineResourceContract({
  name: 'orders', title: '订单', timestamps: true, audit: true,
  fields: [
    { name: 'code', label: '单号', type: 'string', required: true, unique: true, query: 'eq' },
    { name: 'amount', label: '金额', type: 'number', required: true, query: 'range' },
    { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'paid'], default: 'draft', query: 'eq' },
  ],
});

function fakeApp({ allowDelete = true } = {}) {
  const rows = new Map(); let seq = 0;
  const base = { id: 'seed', code: 'S0', amount: 100, status: 'draft', version: 1, createdAt: 100, updatedAt: 100 };
  rows.set('seed', base);
  async function dispatchAs({ resource, action, actor, payload = {} }) {
    if (resource !== 'orders') return { status: 404, body: { error: '未知', code: 'ACTION_UNKNOWN' } };
    if (!actor?.id) return { status: 401, body: { error: '未登录', code: 'UNAUTHORIZED' } };
    if (!allowDelete && action === 'remove') return { status: 403, body: { error: '禁止删除', code: 'FORBIDDEN' } };
    if (action === 'list') return { status: 200, body: { data: { rows: [...rows.values()] } } };
    if (action === 'info') return rows.has(payload.id) ? { status: 200, body: { data: structuredClone(rows.get(payload.id)) } } : { status: 404, body: { error: '不存在', code: 'NOT_FOUND' } };
    if (action === 'add') { const r = { ...payload, id: `o${++seq}`, version: 1, createdAt: 200 + seq, updatedAt: 200 + seq }; rows.set(r.id, r); return { status: 200, body: { data: r } }; }
    if (action === 'update') { const cur = rows.get(payload.id); if (!cur) return { status: 404, body: { error: '不存在', code: 'NOT_FOUND' } }; const r = { ...cur, ...payload, version: cur.version + 1, updatedAt: 300 + seq++ }; rows.set(r.id, r); return { status: 200, body: { data: r } }; }
    if (action === 'remove') { if (!rows.has(payload.id)) return { status: 404, body: { error: '不存在', code: 'NOT_FOUND' } }; rows.delete(payload.id); return { status: 200, body: { data: { id: payload.id } } }; }
    return { status: 400, body: { error: '不支持', code: 'BAD_ACTION' } };
  }
  return { rows, dispatchAs };
}

test('S31 C05 AI 操作桥 + MCP 网关：审批/幂等/补偿/删除开关/schema 仅管理员/技能按需', async () => {
  const app = fakeApp({ allowDelete: false });
  const delay = (ms) => new Promise((r) => setTimeout(r, ms));
  void delay;
  const audits = [];
  const comps = [];
  const bridge = createAiOperationsBridge({
    app, contracts: [order], allowDelete: false, clock: { now: () => 1000 },
    audit: { async record(e) { audits.push(e); } },
    compensationQueue: { async enqueue(task) { const t = { id: `c${comps.length + 1}`, ...task }; comps.push(t); return t; } },
  });
  const writer = { id: 'u1', permissions: new Set(['orders:list', 'orders:add', 'orders:update', 'orders:remove']) };
  const admin = { id: 'admin', permissions: new Set(['*']) };
  const tools = await bridge.listTools({ user: writer });
  assert.ok(tools.some((t) => t.name === 'orders_add') && tools.some((t) => t.name === 'orders_list'));
  assert.ok(!tools.some((t) => t.name === 'orders_remove'));
  // dry-run 返回字段差异
  const dry = await bridge.invoke({ toolName: 'orders_update', user: writer, input: { payload: { id: 'seed', amount: 180 } }, dryRun: true });
  assert.equal(dry.status, 'dry_run');
  assert.ok(dry.diff.some((d) => d.field === 'amount' && d.before === 100 && d.after === 180));
  // 待审批→审批→执行→补偿
  const pending = await bridge.invoke({ toolName: 'orders_update', user: writer, input: { payload: { id: 'seed', amount: 180 } }, idempotencyKey: 'k1' });
  assert.equal(pending.status, 'pending_approval');
  // 审批者需有 ai:approve 权限（admin * 通过），且用 bridge.approve
  await assert.rejects(() => bridge.approve({ approvalId: pending.approvalId, approver: { id: 'admin2', permissions: new Set(['orders:list']) } }), (e) => e.code === 'AI_APPROVAL_FORBIDDEN');
  await bridge.approve({ approvalId: pending.approvalId, approver: admin });
  const ok = await bridge.invoke({ toolName: 'orders_update', user: writer, input: { payload: { id: 'seed', amount: 180 } }, idempotencyKey: 'k1', approvalId: pending.approvalId });
  assert.equal(ok.status, 'ok');
  assert.equal(ok.result.amount, 180);
  assert.equal(comps.length, 1);
  assert.equal(app.rows.get('seed').version, 2);
  // 删除工具关闭
  await assert.rejects(() => bridge.invoke({ toolName: 'orders_remove', user: writer, input: { payload: { id: 'seed' } }, idempotencyKey: 'k2' }), (e) => e.code === 'AI_TOOL_NOT_FOUND' || e.code === 'AI_DELETE_DISABLED');
  // MCP 网关：initialize / tools/list / tools/call / schema 仅管理员与开关 / skills 按需
  let schemaCalls = 0;
  const mcp = createMcpGateway({
    aiOps: bridge, contracts: [order], schemaOpsEnabled: true,
    schemaTools: [{ name: 'schema_migrate', handler: async () => { schemaCalls += 1; return { applied: 1 }; } }],
    skills: [{ name: 'orders-guide', description: '订单操作指南', body: 'SKILL BODY' }],
    allowedOrigins: ['https://app.test'], audit: { async record() {} },
  });
  assert.equal((await mcp.handle({ id: 1, method: 'nope' }, { user: admin })).error.data.code, 'MCP_METHOD_NOT_FOUND');
  assert.equal((await mcp.handle({ id: 1, method: 'initialize' }, { user: admin })).result.serverInfo.name, 'kaiwu-crud');
  assert.equal((await mcp.handle({ id: 1, method: 'initialize' }, { user: admin, origin: 'https://evil.test' })).error.data.code, 'MCP_ORIGIN_FORBIDDEN');
  const listWriter = await mcp.handle({ id: 2, method: 'tools/list', params: { user: writer, allowDelete: false } }, { user: writer });
  assert.ok(!listWriter.result.tools.some((t) => t.name === 'schema_migrate'));
  const listAdmin = await mcp.handle({ id: 3, method: 'tools/list' }, { user: admin });
  assert.ok(listAdmin.result.tools.some((t) => t.name === 'schema_migrate'));
  const denied = await mcp.handle({ id: 4, method: 'tools/call', params: { name: 'schema_migrate', arguments: {}, user: writer } }, { user: writer, tenant: 't1' });
  assert.equal(denied.error.data.code, 'MCP_SCHEMA_FORBIDDEN');
  const allowed = await mcp.handle({ id: 5, method: 'tools/call', params: { name: 'schema_migrate', arguments: {} } }, { user: admin, tenant: 't1' });
  assert.equal(allowed.result.structuredContent.status, 'ok');
  assert.equal(schemaCalls, 1);
  const call = await mcp.handle({ id: 6, method: 'tools/call', params: { name: 'orders_list', arguments: { payload: {} } } }, { user: writer, tenant: 't1' });
  assert.equal(call.result.structuredContent.status, 'ok');
  const listSkills = await mcp.handle({ id: 7, method: 'skills/list' }, { user: writer });
  assert.equal(listSkills.result.skills[0].name, 'orders-guide');
  assert.equal(listSkills.result.skills[0].body, undefined);
  const getSkill = await mcp.handle({ id: 8, method: 'skills/get', params: { name: 'orders-guide' } }, { user: writer });
  assert.equal(getSkill.result.content, 'SKILL BODY');
  const noSchema = createMcpGateway({ aiOps: bridge, contracts: [order], schemaTools: [{ name: 'schema_migrate', handler: async () => ({}) }], schemaOpsEnabled: false });
  const disabled = await noSchema.handle({ id: 9, method: 'tools/call', params: { name: 'schema_migrate', arguments: {} } }, { user: admin });
  assert.equal(disabled.error.data.code, 'MCP_SCHEMA_DISABLED');
});

test('S31 C05 模块组合/租户台/离线同步：DAG、平台权限、拉取/推送/幂等/冲突重放', async () => {
  const modules = assembleModules([
    defineModuleManifest({ name: 'retail-core', resources: [order], permissions: ['orders:list'] }),
    defineModuleManifest({ name: 'retail-app', dependsOn: ['retail-core'], resources: ['customers'], menus: [{ id: 'customers', title: '客户' }] }),
  ]);
  assert.deepEqual(modules.order, ['retail-core', 'retail-app']);
  assert.ok(modules.digest.startsWith('m-'));
  const consoleOps = createTenantConsoleBridge({ tenants: [{ id: 't1', plan: 'free' }], quotaManager: { used: () => 5 } });
  assert.equal((await consoleOps.listTenants({ user: { id: 'p', perms: ['platform:admin'] } })).length, 1);
  await assert.rejects(() => consoleOps.listTenants({ user: { id: 'x', perms: ['*'] } }), (e) => e.code === 'TENANT_OPS_FORBIDDEN');

  const app = fakeApp();
  let tick = 1000;
  const sync = createOfflineSyncBridge({ app, contracts: [order], clock: { now: () => tick } });
  const writer = { id: 'u1', permissions: new Set(['orders:list', 'orders:add', 'orders:update', 'orders:remove']) };
  const pulled = await sync.pull({ user: writer, resource: 'orders' });
  assert.equal(pulled.rows.length, 1);
  // create + update 带 baseVersion 成功
  const p1 = await sync.push({ user: writer, changes: [
    { idempotencyKey: 'c1', op: 'create', resource: 'orders', payload: { code: 'S1', amount: 50, status: 'draft' } },
    { idempotencyKey: 'u1', op: 'update', resource: 'orders', id: 'seed', baseVersion: 1, payload: { amount: 150 } },
  ] });
  assert.equal(p1.applied.length, 2);
  assert.equal(p1.conflicts.length, 0);
  assert.equal(app.rows.get('seed').amount, 150);
  // 重放同键同参数 → replayed 不重复执行
  const replay = await sync.push({ user: writer, changes: [{ idempotencyKey: 'u1', op: 'update', resource: 'orders', id: 'seed', baseVersion: 1, payload: { amount: 150 } }] });
  assert.equal(replay.results[0].replayed, true);
  // 同键不同参数 → 幂等冲突
  const idem = await sync.push({ user: writer, changes: [{ idempotencyKey: 'u1', op: 'update', resource: 'orders', id: 'seed', baseVersion: 1, payload: { amount: 999 } }] });
  assert.equal(idem.conflicts[0].code, 'OFFLINE_IDEMPOTENCY_CONFLICT');
  // 旧 baseVersion 冲突，不覆盖服务端
  const stale = await sync.push({ user: writer, changes: [{ idempotencyKey: 'u2', op: 'update', resource: 'orders', id: 'seed', baseVersion: 1, payload: { amount: 777 } }] });
  assert.equal(stale.conflicts[0].code, 'OFFLINE_CONFLICT');
  assert.equal(app.rows.get('seed').amount, 150);
  // 清除冲突：采用本地合并
  const resolved = await sync.resolveConflict({ user: writer, conflictId: stale.conflicts[0].conflictId, strategy: 'merge', payload: { status: 'paid' } });
  assert.equal(resolved.status, 'resolved');
  assert.equal(app.rows.get('seed').amount, 777);
  assert.equal(app.rows.get('seed').status, 'paid');
  // 更新不存在记录冲突
  const missing = await sync.push({ user: writer, changes: [{ idempotencyKey: 'u3', op: 'update', resource: 'orders', id: 'nope', baseVersion: 1, payload: { amount: 1 } }] });
  assert.equal(missing.conflicts[0].code, 'OFFLINE_NOT_FOUND');
  await assert.rejects(() => sync.push({ user: writer, changes: [{ op: 'create', resource: 'orders', payload: {} }] }), (e) => e instanceof OfflineSyncError && e.code === 'OFFLINE_IDEMPOTENCY_REQUIRED');
  await assert.rejects(() => sync.push({ user: writer, changes: [{ idempotencyKey: 'x', op: 'update', resource: 'unknown', id: '1', payload: {} }] }), (e) => e.code === 'OFFLINE_RESOURCE_UNKNOWN');
});
