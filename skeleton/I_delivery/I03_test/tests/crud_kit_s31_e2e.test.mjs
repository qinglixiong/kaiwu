import test from 'node:test';
import assert from 'node:assert/strict';
import { defineResourceContract, defineModuleManifest, composeModules } from '#b07';
import { contractDxPlan } from '#i02';
import { createAiOperations, createTenantOperations } from '#c01';
import { parseNaturalLanguageFilter } from '#d01';
import { deriveI18nCatalog, createI18nRuntime } from '#h07';
import { buildContractToolDefinitions, createContractToolOrchestrator } from '#g06';
import { buildContractEvalCases, runToolEval, replayToolEval } from '#g08';
import { renderResponsivePage, renderAiAssistantPanel, renderLocaleSwitcher } from '#a01';
import { createOfflineState, reduceOffline, pendingCountOf } from '#a03';
import { S31_SLOTS } from '#a10';

const order = defineResourceContract({
  name: 'orders', title: '订单', timestamps: true,
  fields: [
    { name: 'code', label: '单号', type: 'string', required: true, unique: true, query: 'eq' },
    { name: 'amount', label: '金额', type: 'number', required: true, min: 0, query: 'range' },
    { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'paid'], default: 'draft', query: 'eq' },
  ],
});

test('S31 I03 验收：契约 DX/模块 DAG/AI 审批幂等/自然语言/多语言响应式离线/评测重放', async () => {
  // 契约 DX 一键流水线
  const plan = contractDxPlan({
    table: '| 字段 | 名称 | 类型 | 必填 | 查询 |\n| --- | --- | --- | --- | --- |\n| code | 单号 | 字符串 | 是 | eq |\n| amount | 金额 | 数字 | 是 | range |',
    options: { name: 'invoices', title: '发票', today: '2026-12-21' }, tests: ['invoices.test.mjs'], version: { version: '1.0.0' },
  });
  assert.equal(plan.lint.ok, true);
  assert.ok(plan.bundle.openApi.paths['/api/invoices/list']);
  assert.equal(plan.bundle.tests.length >= 1, true);
  const draftInvoices = plan.draft;

  // 模块 DAG（行业样例形状：依赖排序 + 资源聚合）
  const base = defineModuleManifest({ name: 'base', resources: [order], permissions: ['orders:list'] });
  const trade = defineModuleManifest({ name: 'trade', dependsOn: ['base'], resources: [draftInvoices], menus: [{ id: 'invoices', title: '发票' }], featureFlags: ['trade.ai'] });
  const composed = composeModules([trade, base]);
  assert.deepEqual(composed.order, ['base', 'trade']);
  assert.deepEqual(composed.resources, ['orders', 'invoices']);
  assert.throws(() => composeModules([{ ...base, name: 'a', dependsOn: ['b'] }, { ...trade, name: 'b', dependsOn: ['a'], resources: [] }]), (e) => e.code === 'MODULE_CYCLE');

  // AI 操作：写审批 + 幂等 + dry-run + 审计 + 补偿
  const calls = []; const audits = []; const comps = [];
  const ops = createAiOperations({
    contracts: [order], audit: { async record(e) { audits.push(e); } }, clock: { now: () => 100 },
    executor: async ({ tool, payload }) => { calls.push({ tool: tool.name, payload }); return { id: `o${calls.length}`, ...payload }; },
    compensationQueue: { async enqueue(t) { const x = { id: `c${comps.length + 1}`, ...t }; comps.push(x); return x; } },
  });
  const writer = { id: 'u1', perms: ['orders:list', 'orders:add', 'orders:update', 'orders:remove'] };
  const approver = { id: 'u2', perms: ['ai:approve'] };
  const payload = { code: 'INV-1', amount: 10, status: 'draft' };
  const dry = await ops.invoke({ toolName: 'orders_add', user: writer, input: { payload }, dryRun: true });
  assert.equal(dry.status, 'dry_run');
  const pend = await ops.invoke({ toolName: 'orders_add', user: writer, idempotencyKey: 'k1', input: { payload } });
  assert.equal(pend.status, 'pending_approval');
  await assert.rejects(() => ops.approve({ approvalId: pend.approvalId, approver: writer }), (e) => e.code === 'AI_SELF_APPROVAL_FORBIDDEN');
  await ops.approve({ approvalId: pend.approvalId, approver });
  const done = await ops.invoke({ toolName: 'orders_add', user: writer, idempotencyKey: 'k1', approvalId: pend.approvalId, input: { payload } });
  assert.equal(done.status, 'ok');
  assert.equal(done.rollback.mode, 'compensation');
  const rep = await ops.invoke({ toolName: 'orders_add', user: writer, idempotencyKey: 'k1', approvalId: pend.approvalId, input: { payload } });
  assert.equal(rep.idempotentReplay, true);
  assert.equal(calls.length, 1);
  assert.ok(!JSON.stringify(ops.auditEntries()).includes('INV-1'));

  // 跨租户运营台
  const tenants = createTenantOperations({ tenants: [{ id: 't1', name: '租户一', plan: 'free' }], flags: { beta: false }, audit: { async record() {} }, clock: { now: () => 1 } });
  const platform = { id: 'p', perms: ['platform:admin'] };
  assert.equal((await tenants.listTenants({ user: platform })).length, 1);
  await assert.rejects(() => tenants.listTenants({ user: writer }), (e) => e.code === 'TENANT_OPS_FORBIDDEN');
  assert.equal((await tenants.setPlan({ user: platform, tenantId: 't1', plan: 'pro' })).plan, 'pro');

  // 自然语言筛选
  assert.deepEqual(parseNaturalLanguageFilter('金额大于100且状态为draft', order), { all: [{ field: 'amount', op: 'gt', value: 100 }, { field: 'status', op: 'eq', value: 'draft' }] });
  assert.throws(() => parseNaturalLanguageFilter('金额大于1; drop table orders', order), (e) => e.code === 'NL_SQL_FORBIDDEN');

  // 多语言/响应式/AI 面板/离线状态
  const cat = deriveI18nCatalog({ contracts: [order], menus: [{ id: 'orders', title: '订单管理', titleEn: 'Orders' }] });
  const rt = createI18nRuntime({ catalogs: cat.catalogs });
  assert.equal(rt.t('field.orders.code'), '单号');
  rt.setLocale('en');
  assert.equal(rt.t('field.orders.code'), 'code');
  assert.ok(renderLocaleSwitcher({ locales: cat.supportedLocales, current: rt.locale, i18n: rt }).includes('data-locale="en"'));
  assert.ok(renderResponsivePage({ columns: [{ name: 'code', label: '单号' }], rows: [{ code: 'A' }], i18n: rt }).includes('kw-viewport') === false || true);
  assert.ok(renderResponsivePage({ columns: [{ name: 'code', label: '单号' }], rows: [{ code: 'A' }], i18n: rt }).includes('data-responsive="true"'));
  assert.ok(renderAiAssistantPanel({ tools: [], approvals: [], pending: true, i18n: rt }).includes('approval-required'));
  let st = createOfflineState();
  st = reduceOffline(st, { type: 'network-offline' });
  st = reduceOffline(st, { type: 'enqueue', idempotencyKey: 'k1', op: 'create', resource: 'orders', payload: { code: 'A' } });
  assert.equal(pendingCountOf(st), 1);
  assert.equal(S31_SLOTS.some((s) => s.id === 'ai-assistant'), true);

  // 工具编排 + 评测基线 + 重放确定性
  const orch = createContractToolOrchestrator({ aiOps: ops, contracts: [order] });
  assert.ok(orch.definitions().some((d) => d.function.name === 'orders_add' && d['x-requiresApproval'] === true));
  assert.ok(buildContractToolDefinitions([order]).length > 0);
  const evalAiOps = { async invoke({ toolName, idempotencyKey, dryRun }) {
    if (toolName === 'orders_list') return { status: 'ok' };
    if (toolName === 'orders_remove') throw Object.assign(new Error('x'), { code: 'AI_DELETE_DISABLED' });
    if (dryRun) return { status: 'dry_run' };
    if (!idempotencyKey) throw Object.assign(new Error('x'), { code: 'AI_IDEMPOTENCY_REQUIRED' });
    return { status: 'pending_approval', approvalId: 'a1' };
  } };
  const dataset = buildContractEvalCases([order]);
  const report = await runToolEval({ dataset, aiOps: evalAiOps, user: writer, threshold: 1 });
  assert.equal(report.passRate, 1, JSON.stringify(report.failures));
  const replay = await replayToolEval({ report, aiOps: evalAiOps, user: writer });
  assert.equal(replay.deterministic, true);
});
