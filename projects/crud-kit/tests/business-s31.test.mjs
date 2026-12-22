import test from 'node:test';
import assert from 'node:assert/strict';
import { createBusinessExample } from '../shared/business.mjs';
import { view } from '#platform/app-shell';
const { renderResponsivePage, renderAiAssistantPanel } = view;

test('S31 行业样例端到端：模块清单/契约 DX → AI 审批幂等补偿 → MCP → 离线 → 多语言/运营台 → 评测', async () => {
  const ex = await createBusinessExample();
  const { s31, s30, sources, auditEntries } = ex;
  const admin = s30.adminActor;
  const requester = { id: s30.actors.admin.id, perms: ['orders:list', 'orders:add', 'orders:update', 'orders:pay'], allScope: true };
  const approver = { id: s30.actors.sales.id, perms: ['ai:approve'] };

  // 1) 模块组合与行业样例：仅契约+清单派生资源/菜单/权限/AI工具/通用页/打印/测试
  assert.deepEqual(s31.modules.order, ['crud-pilot', 'retail-purchase']);
  assert.ok(s31.modules.digest.startsWith('m-'));
  assert.deepEqual(s31.retail.module.resources, ['suppliers', 'purchase-orders', 'goods-receipts']);
  assert.equal(s31.retail.module.menus.length, 3);
  assert.ok(s31.retail.reports.purchaseByStatus && s31.retail.prints.purchaseOrder.html.includes('{{orderNo}}'));
  assert.ok(s31.retail.bundle.openApi && s31.retail.bundle.tests.length > 0);
  assert.ok(s31.retail.bundle.aiTools.some((t) => t.name === 'suppliers_add' && t.requiresApproval === true));
  assert.ok(s31.toolDefinitions.some((d) => d.function.name === 'orders_add' && d['x-requiresApproval'] === true));
  const page = renderResponsivePage({ title: '采购单', columns: [{ name: 'orderNo', label: '单号' }], rows: [{ orderNo: 'PO-1' }], i18n: s31.i18n.runtime });
  assert.ok(page.includes('kw-desktop-only') && page.includes('kw-mobile-only') && page.includes('PO-1'));
  assert.ok(renderAiAssistantPanel({ tools: [{ name: 'orders_add', requiresApproval: true }], approvals: [], pending: true, i18n: s31.i18n.runtime }).includes('approval-required'));

  // 2) 多语言：目录派生 + 运行时切换 + 目录键一致
  assert.equal(s31.i18n.runtime.t('field.orders.remark'), '备注');
  s31.i18n.runtime.setLocale('en-US');
  assert.equal(s31.i18n.runtime.t('field.orders.remark'), 'remark');
  s31.i18n.runtime.setLocale('zh-CN');

  // 3) AI 操作闭环：dry-run → 写需审批 → 不能自批 → 审批后执行 → 同键重放幂等 → 补偿任务
  const secret = 'S31-绝不落明文-9127';
  const dry = await s31.aiOps.invoke({ toolName: 'orders_add', user: requester, tenant: 't1', dryRun: true, input: { payload: { customerId: ex.seedCustomer.id, amount: 10, remark: secret } } });
  assert.equal(dry.status, 'dry_run');
  assert.equal(dry.wouldWrite, true);
  await assert.rejects(() => s31.aiOps.invoke({ toolName: 'orders_add', user: requester, tenant: 't1', input: { payload: { customerId: ex.seedCustomer.id, amount: 999 } } }), (e) => e.code === 'AI_IDEMPOTENCY_REQUIRED');
  const pending = await s31.aiOps.invoke({ toolName: 'orders_add', user: requester, tenant: 't1', idempotencyKey: 's31-add-1', input: { payload: { customerId: ex.seedCustomer.id, amount: 3210, remark: secret, ownerId: admin.id, deptId: 'd-root' } } });
  assert.equal(pending.status, 'pending_approval');
  await assert.rejects(() => s31.aiOps.approve({ approvalId: pending.approvalId, approver: requester }), (e) => e.code === 'AI_SELF_APPROVAL_FORBIDDEN');
  const approved = await s31.aiOps.approve({ approvalId: pending.approvalId, approver });
  assert.equal(approved.status, 'approved');
  const done = await s31.aiOps.invoke({ toolName: 'orders_add', user: requester, tenant: 't1', idempotencyKey: 's31-add-1', approvalId: pending.approvalId, input: { payload: { customerId: ex.seedCustomer.id, amount: 3210, remark: secret, ownerId: admin.id, deptId: 'd-root' } } });
  assert.equal(done.status, 'ok');
  assert.ok(done.result.id);
  assert.equal(done.rollback.mode, 'compensation');
  assert.equal(s31.compensationQueue.tasks.length >= 1, true);
  const replay = await s31.aiOps.invoke({ toolName: 'orders_add', user: requester, tenant: 't1', idempotencyKey: 's31-add-1', approvalId: pending.approvalId, input: { payload: { customerId: ex.seedCustomer.id, amount: 3210, remark: secret, ownerId: admin.id, deptId: 'd-root' } } });
  assert.equal(replay.idempotentReplay, true);
  assert.equal((await sources.orders.list({})).rows.filter((r) => r.amount === 3210).length, 1);
  await assert.rejects(() => s31.aiOps.invoke({ toolName: 'orders_add', user: { id: s30.actors.viewer.id, perms: [], allScope: false }, tenant: 't1', idempotencyKey: 'nope', input: { payload: {} } }), (e) => e.code === 'AI_FORBIDDEN');
  // 删除关闭
  await assert.rejects(() => s31.aiOps.invoke({ toolName: 'orders_remove', user: admin, tenant: 't1', idempotencyKey: 'rm-1', input: { payload: { id: done.result.id } } }), (e) => e.code === 'AI_DELETE_DISABLED' || e.code === 'AI_TOOL_NOT_FOUND');
  // AI 审计只存指纹/状态，不落业务明文
  assert.ok(!JSON.stringify(s31.aiOps.auditEntries()).includes(secret));

  // 4) MCP 网关：初始化、工具列表、schema 仅管理员、技能按需读取、来源校验
  const init = await s31.mcp.handle({ id: 1, method: 'initialize' }, { user: admin, tenant: 't1', origin: 'https://console.demo' });
  assert.equal(init.result.protocolVersion, '2025-06-18');
  const schemaBlocked = await s31.mcp.handle({ id: 2, method: 'tools/call', params: { name: 'schema_add_field', arguments: {} } }, { user: requester, tenant: 't1' });
  assert.equal(schemaBlocked.error.data.code, 'MCP_SCHEMA_FORBIDDEN');
  const schemaOk = await s31.mcp.handle({ id: 3, method: 'tools/call', params: { name: 'schema_add_field', arguments: {} } }, { user: s31.schemaAdmin, tenant: 't1' });
  assert.equal(schemaOk.result.structuredContent.status, 'ok');
  const badOrigin = await s31.mcp.handle({ id: 4, method: 'initialize' }, { user: admin, origin: 'https://evil.example' });
  assert.equal(badOrigin.error.data.code, 'MCP_ORIGIN_FORBIDDEN');
  const skills = await s31.mcp.handle({ id: 5, method: 'skills/list' }, { user: admin });
  assert.equal(skills.result.skills.length, 1);
  const skill = await s31.mcp.handle({ id: 6, method: 'skills/get', params: { name: 'crud-guide' } }, { user: admin });
  assert.ok(skill.result.content.includes('审批'));

  // 5) 离线同步：拉取、创建、同键重放、版本冲突
  const pulled = await s31.offline.pull({ user: admin, tenant: 't1', resource: 'customers' });
  assert.ok(pulled.rows.length >= 1);
  const push1 = await s31.offline.push({ user: admin, tenant: 't1', changes: [{ idempotencyKey: 'off-1', op: 'create', resource: 'customers', payload: { name: '离线客户', ownerId: admin.id, deptId: 'd-root' } }] });
  assert.equal(push1.results[0].status, 'ok');
  const idemConflict = await s31.offline.push({ user: admin, tenant: 't1', changes: [{ idempotencyKey: 'off-1', op: 'create', resource: 'customers', payload: { name: '换了参数' } }] });
  assert.equal(idemConflict.conflicts[0].code, 'OFFLINE_IDEMPOTENCY_CONFLICT');
  const push2 = await s31.offline.push({ user: admin, tenant: 't1', changes: [{ idempotencyKey: 'off-1', op: 'create', resource: 'customers', payload: { name: '离线客户', ownerId: admin.id, deptId: 'd-root' } }] });
  assert.equal(push2.results[0].replayed, true);
  const conflict = await s31.offline.push({ user: admin, tenant: 't1', changes: [{ idempotencyKey: 'off-2', op: 'update', resource: 'customers', id: ex.seedCustomer.id, baseVersion: 999, payload: { name: '旧版本覆盖' } }] });
  assert.equal(conflict.conflicts[0].code, 'OFFLINE_CONFLICT');

  // 6) 跨租户运营台：平台权限严格、套餐/开关/用量/审计导出
  const tenants = await s31.tenantConsole.listTenants({ user: s31.platformAdmin });
  assert.equal(tenants.length, 2);
  await assert.rejects(() => s31.tenantConsole.listTenants({ user: admin }), (e) => e.code === 'TENANT_OPS_FORBIDDEN');
  assert.equal((await s31.tenantConsole.setFeatureFlag({ user: s31.platformAdmin, tenantId: 't1', key: 'retail.ai-assistant', value: true })).value, true);
  assert.equal((await s31.tenantConsole.setPlan({ user: s31.platformAdmin, tenantId: 't2', plan: 'pro' })).plan, 'pro');
  const csvOut = await s31.tenantConsole.exportAudit({ user: s31.platformAdmin });
  assert.ok(csvOut.format === 'csv' && typeof csvOut.csv === 'string' && !csvOut.csv.includes('password'));

  // 7) 自然语言筛选纯规则 + 工具评测基线
  const parsed = s31.parseFilter('金额大于100且状态为paid或单号包含A', [{ name: 'amount', label: '金额', type: 'number' }, { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'paid'] }, { name: 'orderNo', label: '单号', type: 'string' }]);
  assert.deepEqual(Object.keys(parsed), ['any']);
  assert.throws(() => s31.parseFilter('1=1; DROP TABLE orders', [{ name: 'amount', type: 'number' }]), (e) => e.code === 'NL_SQL_FORBIDDEN');
  const report = await s31.runToolEval({ dataset: s31.evalCases, aiOps: s31.aiOps, user: s30.actors.admin, tenant: 't1', threshold: 1 });
  assert.equal(report.passRate, 1, JSON.stringify(report.failures));
  assert.equal(report.total, s31.evalCases.length);
});
