#!/usr/bin/env node
// 门禁 R-CRUD-01 / R-CRUD-02 / R-CRUD-03：业务装配套（资源契约驱动 CRUD + v2 显式能力）
//   1) 结构在位：契约/规则/用例/装配/端侧/生成器/E2E/试点/ADR/承载登记/资产台账
//   2) 契约派生：六动作、四权限点、菜单种子、OpenAPI 与 E02 表声明一致
//   3) 安全默认行为自检（负例必须咬人）：缺策略/缺时钟/缺审计/缺守卫映射/坏契约在装配期抛错；
//      未登录 401、无权限 403、未知/只读字段 400、重复 400、守卫 422、旧版本 409、不存在 404；
//      数据范围外不可见且不可读改；删除后不存在；审计落账。
// 口径正本：B_edge/B07_contract/contracts/resource.md。用法：node J_governance/J03_rules/门禁/检查业务装配套.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineResourceContract, actionsOf, permissionsOf, allVerbsOf, workflowActionsOf, readPermissionOf, aiToolsFromContract } from '#b07';
import { defineCrudModule } from '#c01';
import { defineTable } from '#e02';
import { createMemoryDataSource } from '#e04';
import { tableFromContract, menuSeedFromContract, openApiFromContract, resourceScaffoldFull, contractSuitePlan } from '#i02';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const repoRoot = path.resolve(root, '..');
const errors = [];
const exists = (rel, base = root) => fs.existsSync(path.join(base, rel));

function expectFile(rel, base = root) {
  if (!exists(rel, base)) errors.push(`缺少业务装配套交付物：${rel}`);
}
function read(rel, base = root) {
  const abs = path.join(base, rel);
  return exists(rel, base) ? fs.readFileSync(abs, 'utf8') : '';
}

/* 1) 结构在位 */
const REQUIRED = [
  'B_edge/B07_contract/contracts/resource.md',
  'B_edge/B07_contract/src/resource-contract.mjs',
  'B_edge/B07_contract/src/crud-protocol.mjs',
  'B_edge/B07_contract/src/index.mjs',
  'D_domain/D01_service/src/crud-kit-rules.mjs',
  'C_application/C01_service/src/crud-kit.mjs',
  'C_application/C05_composition_root/src/crud-wiring.mjs',
  'A_client/A06_data_access/src/crud_client.mjs',
  'A_client/A03_state/src/crud.mjs',
  'A_client/A01_view/src/crud-view.mjs',
  'E_data/E02_orm/src/table.mjs',
  'I_delivery/I02_codegen/src/resource-kit.mjs',
  'I_delivery/I02_codegen/src/resource-migration.mjs',
  'I_delivery/I03_test/tests/crud_kit_e2e.test.mjs',
  'I_delivery/I03_test/tests/crud_kit_v2_e2e.test.mjs',
  'B_edge/B07_contract/src/resource-ai.mjs',
  'D_domain/D01_service/src/crud-csv.mjs',
  'C_application/C05_composition_root/src/crud-auth.mjs',
  'C_application/C05_composition_root/src/crud-integrations.mjs',
  'C_application/C05_composition_root/src/crud-ai.mjs',
  'B_edge/B07_contract/src/system-contracts.mjs',
  'C_application/C05_composition_root/src/crud-system.mjs',
  'A_client/A01_view/src/crud-runtime.client.mjs',
  'D_domain/D01_service/src/automation-rules.mjs',
  'C_application/C01_service/src/use-case-kit.mjs',
  'C_application/C01_service/src/approvals.mjs',
  'E_data/E04_persistence/src/outbox-store.mjs',
  'F_infrastructure/F03_integration/src/outbound-webhook.mjs',
  'C_application/C05_composition_root/src/crud-automation.mjs',
  'D_domain/D01_service/src/data-policy.mjs',
  'D_domain/D01_service/src/report-rules.mjs',
  'F_infrastructure/F07_kernel_capability/src/xlsx.mjs',
  'F_infrastructure/F07_kernel_capability/src/field-cipher.mjs',
  'C_application/C01_service/src/data-ops.mjs',
  'C_application/C01_service/src/report-service.mjs',
  'C_application/C01_service/src/job-queue.mjs',
  'C_application/C05_composition_root/src/crud-data-ops.mjs',
  'E_data/E05_read_model/src/report-snapshot.mjs',
  'A_client/A01_view/src/data-ops-view.mjs',
  'A_client/A03_state/src/data-ops-state.mjs',
  'A_client/A06_data_access/src/data-ops-client.mjs',
  'A_client/A10_design_system/src/data-ops-slots.mjs',
  'B_edge/B07_contract/src/contract-dx.mjs',
  'B_edge/B07_contract/src/module-manifest.mjs',
  'D_domain/D01_service/src/nl-filter.mjs',
  'D_domain/D01_service/src/ai-audit-rules.mjs',
  'C_application/C01_service/src/ai-operations.mjs',
  'C_application/C01_service/src/tenant-ops.mjs',
  'C_application/C05_composition_root/src/crud-ai-ops.mjs',
  'C_application/C05_composition_root/src/crud-modules.mjs',
  'C_application/C05_composition_root/src/crud-tenant-ops.mjs',
  'C_application/C05_composition_root/src/crud-offline.mjs',
  'H_cross_cutting/H07_i18n/src/i18n-catalog.mjs',
  'G_ai/G06_agent/src/contract-tools.mjs',
  'G_ai/G08_evaluation/src/ai-eval.mjs',
  'A_client/A01_view/src/i18n-view.mjs',
  'A_client/A01_view/src/mobile-view.mjs',
  'A_client/A03_state/src/offline-state.mjs',
  'A_client/A06_data_access/src/offline-client.mjs',
  'A_client/A10_design_system/src/s31-slots.mjs',
  'I_delivery/I02_codegen/src/contract-dx-kit.mjs',
  'I_delivery/I03_test/tests/crud_kit_s31_e2e.test.mjs',
];
for (const rel of REQUIRED) expectFile(rel);
if (!/REAL/.test(read('E_data/E02_orm/src/table.mjs'))) errors.push('E02 缺少 REAL 列类型（金额/单价等非整数数值）');

const EXAMPLE_FILES = [
  'shared/products.mjs',
  'server.mjs',
  'assets/app.js',
  'tests/example.test.mjs',
  'shared/business.mjs',
  'shared/business-server.mjs',
  'tests/business.test.mjs',
  'tests/business-s28.test.mjs',
  'tests/business-s29.test.mjs',
  'tests/business-s30.test.mjs',
  'shared/retail-module.mjs',
  'tests/business-s31.test.mjs',
  'README.md',
];
for (const rel of EXAMPLE_FILES) expectFile(`projects/crud-kit/${rel}`, repoRoot);
const exampleContract = read('projects/crud-kit/shared/products.mjs', repoRoot);
const exampleServer = read('projects/crud-kit/server.mjs', repoRoot);
const exampleReadme = read('projects/crud-kit/README.md', repoRoot);
if (!exampleContract.includes('defineResourceContract')) errors.push('试点 products.mjs 未用 B07 defineResourceContract 声明契约');
if (!exampleServer.includes('createBusinessExample') || !exampleServer.includes('createBusinessHandler')) errors.push('标准项目 server.mjs 未用 C05 业务装配套装配并导出统一 handler');
const productsServer = read('projects/crud-kit/shared/products-server.mjs', repoRoot);
if (!productsServer.includes('createCrudApplication')) errors.push('最小商品示例 shared/products-server.mjs 未用 C05 createCrudApplication 装配');
if (!read('projects/crud-kit/shared/business.mjs', repoRoot).includes('defineResourceContract') || !read('projects/crud-kit/shared/business.mjs', repoRoot).includes('createCrudApplication')) errors.push('S27 试点 business.mjs 未用 B07 契约 + C05 装配');
if (!read('projects/crud-kit/shared/business.mjs', repoRoot).includes('createSystemAdminBridge')) errors.push('S28 试点 business.mjs 未装配系统域桥');
if (!/\/files\/upload/.test(read('projects/crud-kit/shared/business-server.mjs', repoRoot))) errors.push('S28 试点 business-server.mjs 缺少附件上传路由');
if (!/12\s*份契约|12 个资源/.test(exampleReadme)) errors.push('试点 README 未记录 S28 12 资源试点');
if (!/business-s28\.test\.mjs/.test(exampleReadme)) errors.push('试点 README 未记录 S28 可用性底座验证');
if (!/行数|手写/.test(exampleReadme) || !/2173/.test(exampleReadme)) errors.push('试点 README 缺少与手写版的代码量对比证据');
if (!/S29/.test(exampleReadme) || !/business-s29\.test\.mjs/.test(exampleReadme)) errors.push('试点 README 未记录 S29 业务闭环验证');
if (!read('projects/crud-kit/shared/business.mjs', repoRoot).includes('createUseCaseRuntime') || !read('projects/crud-kit/shared/business.mjs', repoRoot).includes('createApprovalService')) errors.push('S29 试点 business.mjs 未接入用例编排与审批服务');
if (!read('projects/crud-kit/shared/business.mjs', repoRoot).includes('createAutomationEngine')) errors.push('S29 试点 business.mjs 未接入声明式自动化');
if (!read('projects/crud-kit/shared/business.mjs', repoRoot).includes('createDataOperationsBridge') || !read('projects/crud-kit/shared/business.mjs', repoRoot).includes('createFieldCipher')) errors.push('S30 试点 business.mjs 未接入数据运营桥与字段加密');
if (!/S30/.test(exampleReadme) || !/business-s30\.test\.mjs/.test(exampleReadme)) errors.push('试点 README 未记录 S30 数据运营验证');
const exampleBusiness = read('projects/crud-kit/shared/business.mjs', repoRoot);
if (!exampleBusiness.includes('createAiOperationsBridge') || !exampleBusiness.includes('createMcpGateway')) errors.push('S31 试点 business.mjs 未接入 AI 操作桥与 MCP 网关');
if (!exampleBusiness.includes('createOfflineSyncBridge') || !exampleBusiness.includes('assembleModules')) errors.push('S31 试点 business.mjs 未接入离线同步与模块组合');
if (!fs.existsSync(path.join(repoRoot, 'projects/crud-kit/shared/retail-module.mjs'))) errors.push('缺少 S31 行业样例模块 shared/retail-module.mjs');
if (!/S31/.test(exampleReadme) || !/business-s31\.test\.mjs/.test(exampleReadme)) errors.push('试点 README 未记录 S31 规模化与智能验证');

/* S31 静态安全红线：不引第三方/不 eval/不拼接 SQL；写动作强制审批；MCP schema 仅管理员；J10 拆包分片 */
const S31_RUNTIME = [
  'B_edge/B07_contract/src/contract-dx.mjs', 'B_edge/B07_contract/src/module-manifest.mjs',
  'D_domain/D01_service/src/nl-filter.mjs', 'D_domain/D01_service/src/ai-audit-rules.mjs',
  'C_application/C01_service/src/ai-operations.mjs', 'C_application/C01_service/src/tenant-ops.mjs',
  'C_application/C05_composition_root/src/crud-ai-ops.mjs', 'C_application/C05_composition_root/src/crud-modules.mjs',
  'C_application/C05_composition_root/src/crud-tenant-ops.mjs', 'C_application/C05_composition_root/src/crud-offline.mjs',
  'H_cross_cutting/H07_i18n/src/i18n-catalog.mjs', 'G_ai/G06_agent/src/contract-tools.mjs', 'G_ai/G08_evaluation/src/ai-eval.mjs',
  'A_client/A01_view/src/i18n-view.mjs', 'A_client/A01_view/src/mobile-view.mjs', 'A_client/A03_state/src/offline-state.mjs',
  'A_client/A06_data_access/src/offline-client.mjs', 'A_client/A10_design_system/src/s31-slots.mjs',
  'I_delivery/I02_codegen/src/contract-dx-kit.mjs',
];
for (const rel of S31_RUNTIME) {
  const src = read(rel);
  if (/\beval\s*\(|new\s+Function\s*\(|child_process|from\s+['"](?!\.|#)[^'"]+['"]/.test(src)) errors.push(`S31 运行时出现禁用能力（eval/Function/子进程/第三方依赖）：${rel}`);
}
if (!read('C_application/C01_service/src/ai-operations.mjs').includes('AI_WRITE_APPROVAL_REQUIRED')) errors.push('AI 操作未强制写动作 requiresApproval');
if (!read('C_application/C01_service/src/ai-operations.mjs').includes('AI_IDEMPOTENCY_REQUIRED')) errors.push('AI 操作未强制写动作幂等键');
if (!read('C_application/C01_service/src/tenant-ops.mjs').includes('platform:admin')) errors.push('跨租户运营台未要求平台管理员显式权限');
if (!read('C_application/C05_composition_root/src/crud-ai-ops.mjs').includes('schema:admin')) errors.push('MCP schema 管理操作未要求 schema:admin');
if (!read('C_application/C05_composition_root/src/crud-offline.mjs').includes('OFFLINE_IDEMPOTENCY_REQUIRED')) errors.push('离线同步未强制幂等键');
if (!read('D_domain/D01_service/src/nl-filter.mjs').includes('NL_SQL_FORBIDDEN')) errors.push('自然语言筛选未拒绝 SQL 片段');
if (!read('I_delivery/I01_build/generators/derived-project/build.mjs').includes('chunks') || !read('J_governance/J03_rules/门禁/检查验收台.mjs').includes('R-CN-19')) errors.push('J10 验收台未拆包或门禁未兼容同源分片');

/* 治理落位 */
const adrDir = path.join(root, 'J_governance/J02_docs/adr');
const adrFiles = fs.existsSync(adrDir) ? fs.readdirSync(adrDir) : [];
const adrFile = adrFiles.find((n) => /^ADR-0027-.*\.md$/.test(n));
if (!adrFile) errors.push('缺少 ADR-0027（业务装配套决策）');
else {
  const adrText = read(`J_governance/J02_docs/adr/${adrFile}`);
  for (const key of ['状态', '日期', 'deciders', 'next_review_due', '背景', '决策', '考虑过的选项', '后果']) {
    if (!adrText.includes(key)) errors.push(`ADR-0027 缺少必填字段：${key}`);
  }
}
const adr11 = adrFiles.find((n) => /^ADR-0028-.*\.md$/.test(n));
if (!adr11) errors.push('缺少 ADR-0028（业务装配套 v2 边界与安全默认）');
else {
  const adrText = read(`J_governance/J02_docs/adr/${adr11}`);
  for (const key of ['状态', '日期', 'deciders', 'next_review_due', '背景', '决策', '考虑过的选项', '后果']) {
    if (!adrText.includes(key)) errors.push(`ADR-0028 缺少必填字段：${key}`);
  }
}
const adr16 = adrFiles.find((n) => /^ADR-0033-.*\.md$/.test(n));
if (!adr16) errors.push('缺少 ADR-0033（S31 规模化与智能实现决策）');
else {
  const adrText = read(`J_governance/J02_docs/adr/${adr16}`);
  for (const key of ['状态', '日期', 'deciders', 'next_review_due', '背景', '决策', '考虑过的选项', '后果']) {
    if (!adrText.includes(key)) errors.push(`ADR-0033 缺少必填字段：${key}`);
  }
}
try {
  const registry = JSON.parse(read('J_governance/J02_docs/承载点登记.json'));
  const carrier = (registry.carriers || []).find((c) => c.id === 'crud.resource-kit');
  if (!carrier) errors.push('承载点登记.json 缺少 crud.resource-kit 口径');
  else {
    if (!exists(carrier.owner)) errors.push(`crud.resource-kit owner 不存在：${carrier.owner}`);
    if (carrier.gate !== 'J_governance/J03_rules/门禁/检查业务装配套.mjs') errors.push('crud.resource-kit gate 应指向 检查业务装配套.mjs');
  }
  for (const id of ['crud.data-ops', 'crud.reporting-print', 'security.field-cipher', 'crud.ai-ops', 'crud.contract-dx', 'crud.offline-sync']) {
    const c = (registry.carriers || []).find((x) => x.id === id);
    if (!c) errors.push(`承载点登记.json 缺少 ${id} 口径`);
    else {
      if (!exists(c.owner)) errors.push(`${id} owner 不存在：${c.owner}`);
      if (c.gate !== 'J_governance/J03_rules/门禁/检查业务装配套.mjs') errors.push(`${id} gate 应指向 检查业务装配套.mjs`);
    }
  }
} catch (e) {
  errors.push(`承载点登记.json 解析失败：${e.message}`);
}
const rulesText = read('J_governance/J03_rules/规则清单.md');
for (const id of ['R-CRUD-01', 'R-CRUD-02', 'R-CRUD-03', 'R-CRUD-04', 'R-CRUD-05']) {
  const line = rulesText.split('\n').find((l) => l.startsWith(`| ${id} `));
  if (!line) errors.push(`规则清单缺少 ${id}`);
  else if (!line.includes('检查业务装配套.mjs')) errors.push(`${id} 未指向 检查业务装配套.mjs`);
}
const ledger = read('J_governance/J05_assets/资产台账.yaml');
if (!/id:\s*crud-kit\b/.test(ledger)) errors.push('J05 资产台账.yaml 未登记 crud-kit 资产');
if (!/source_license:/.test(ledger)) errors.push('J05 资产台账.yaml 的 crud-kit 缺来源许可');

/* 2) 契约派生一致性 */
const contract = defineResourceContract({
  name: 'items',
  title: '条目',
  fields: [
    { name: 'title', label: '标题', type: 'string', required: true, unique: true },
    { name: 'price', label: '价格', type: 'number' },
    { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'on'], default: 'draft' },
    { name: 'owner', label: '归属', type: 'string', query: 'eq' },
    { name: 'dept', label: '部门', type: 'string', query: 'eq' },
    { name: 'secret', label: '内部', type: 'string', readonly: true },
  ],
  guards: ['big'],
  timestamps: true,
  audit: true,
  dataScope: { ownerField: 'owner', deptField: 'dept' },
});
const table = defineTable(tableFromContract(contract));
const columns = Object.fromEntries(table.schema.columns.map((c) => [c.field, c]));
if (columns.version?.type !== 'INTEGER' || columns.version?.default !== '1') errors.push('契约→E02 表声明缺少 version 列或默认值 1');
if (columns.price?.type !== 'REAL') errors.push('契约 number→E02 应为 REAL');
if (!table.boolFields || table.boolFields.length !== 0) { /* 本契约无布尔字段，仅确认字段存在 */ }
const actions = [...actionsOf(contract)].sort();
const expectedActions = ['api/items/add', 'api/items/info', 'api/items/list', 'api/items/page', 'api/items/remove', 'api/items/update'].sort();
if (JSON.stringify(actions) !== JSON.stringify(expectedActions)) errors.push(`六动作路由不符合约定：${actions.join(',')}（须来自 api/items/{list,page,info,add,update,remove}）`);
const perms = permissionsOf(contract);
if (JSON.stringify(Object.values(perms)) !== JSON.stringify(['items:list', 'items:add', 'items:update', 'items:remove'])) errors.push('四权限点派生不符合约定');
const menuSeed = menuSeedFromContract(contract);
if (menuSeed.length !== 4 || menuSeed.filter((m) => m.type === 'button').length !== 3) errors.push('menuSeedFromContract 未派生四权限点菜单种子');
const openApi = openApiFromContract(contract, { basePath: '/api' });
if (Object.keys(openApi.paths || {}).length !== 6) errors.push('openApiFromContract 未派生六动作路径');

/* 3) 安全默认行为自检（负例必须咬人） */
function mustThrow(fn, label) {
  try { fn(); errors.push(`安全自检失败：${label} 未在装配期拒绝`); } catch { /* expected */ }
}
mustThrow(() => defineResourceContract({ name: 'bad', fields: [] }), '空字段坏契约');
const baseDeps = () => ({
  source,
  ids: { newId: () => `i${++seq}` },
  clock: { now: () => 1000 },
  policy: {
    can: (user, permission) => user.perms.includes('*') || user.perms.includes(permission),
    scope: (user) => user.scope,
  },
  guards: { big: ({ input, action }) => (action !== 'remove' && input.price > 100 ? '价格超限' : null) },
  audit: { record: (entry) => audits.push(entry) },
});
let seq = 0;
const audits = [];
const source = createMemoryDataSource({ table });
mustThrow(() => defineCrudModule(contract, { ...baseDeps(), policy: undefined }), '缺 policy');
mustThrow(() => defineCrudModule(contract, { ...baseDeps(), policy: { can: () => true } }), '缺 policy.scope');
mustThrow(() => defineCrudModule(contract, { ...baseDeps(), clock: undefined }), '缺 clock');
mustThrow(() => defineCrudModule(contract, { ...baseDeps(), audit: undefined }), '缺 audit');
mustThrow(() => defineCrudModule(contract, { ...baseDeps(), guards: {} }), '缺守卫映射');

const module = defineCrudModule(contract, baseDeps());
async function expectStatus(promise, status, label) {
  try {
    await promise;
    errors.push(`安全自检失败：${label} 未被拒绝`);
  } catch (e) {
    if (e.status !== status) errors.push(`安全自检失败：${label} 期望 ${status}，实际 ${e.status ?? e.name}`);
    return e;
  }
  return null;
}

const admin = { id: 'admin', perms: ['*'], scope: { allScope: true, userId: null, deptIds: [] } };
const u1 = { id: 'u1', perms: ['items:list', 'items:add', 'items:update', 'items:remove'], scope: { allScope: false, userId: 'u1', deptIds: [] } };
const u2 = { id: 'u2', perms: ['items:list'], scope: { allScope: false, userId: 'u2', deptIds: [] } };

await expectStatus(module.add({}, { title: 'x', price: 1, owner: 'u1' }), 401, '未登录写');
await expectStatus(module.add({ user: { id: 'nobody', perms: [], scope: { allScope: true, userId: null, deptIds: [] } } }, { title: 'x', price: 1, owner: 'u1' }), 403, '无权限写');
await expectStatus(module.add({ user: admin }, { title: 'x', price: 1, owner: 'u1', hack: true }), 400, '未知字段透传');
await expectStatus(module.add({ user: admin }, { title: 'x', price: 1, owner: 'u1', secret: 'leak' }), 400, '只读字段写入');
const first = await module.add({ user: admin }, { title: '甲', price: 10, owner: 'u9' });
if (first.version !== 1 || first.status !== 'draft') errors.push('新增结果未默认 status=draft 或 version=1');
if (!audits.some((a) => a.action === 'add')) errors.push('写动作未写审计');
await expectStatus(module.add({ user: admin }, { title: '甲', price: 2, owner: 'u9' }), 400, '唯一字段重复');
await expectStatus(module.add({ user: admin }, { title: '乙', price: 101, owner: 'u9' }), 422, '业务守卫违规');
const mine = await module.add({ user: u1 }, { title: '我的', price: 5, owner: 'u1' });
const visible = await module.page({ user: u1 }, { page: 1, pageSize: 10 });
if (visible.total !== 1 || visible.rows[0]?.id !== mine.id) errors.push('数据范围未生效：u1 只应看到自己的 1 条');
const otherPage = await module.page({ user: u2 }, { page: 1, pageSize: 10 });
if (otherPage.total !== 0 || otherPage.rows.length !== 0) errors.push('数据范围未生效：u2 不应看到 u1 的记录');
await expectStatus(module.info({ user: u2 }, { id: first.id }), 403, '数据范围外读取');
await expectStatus(module.update({ user: admin }, { id: first.id, values: { price: 11 }, version: 99 }), 409, '旧版本覆盖写');
const updated = await module.update({ user: admin }, { id: first.id, values: { price: 11 }, version: 1 });
if (updated.version !== 2) errors.push('更新后版本号未递增');
await module.remove({ user: admin }, { id: first.id, version: 2 });
await expectStatus(module.info({ user: admin }, { id: first.id }), 404, '删除后仍可读');


/* 2.5) v2 契约派生一致性（R-CRUD-03） */
const v2Contract = defineResourceContract({
  name: 'orders',
  title: '订单',
  fields: [
    { name: 'customerId', label: '客户', type: 'string', required: true, query: 'eq' },
    { name: 'amount', label: '金额', type: 'number', required: true, min: 0, sensitive: true },
    { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'submitted', 'paid'], default: 'draft', query: 'eq' },
    { name: 'attachment', label: '附件', type: 'file' },
  ],
  relations: [{ name: 'customer', type: 'belongsTo', target: 'customers', foreignKey: 'customerId', label: '客户' }],
  workflow: {
    stateField: 'status',
    actions: {
      submit: { title: '提交', from: 'draft', to: 'submitted' },
      pay: { title: '收款', from: 'submitted', to: 'paid', guards: ['payLimit'] },
    },
  },
  softDelete: true,
  timestamps: true,
  audit: true,
});
const v2Verbs = allVerbsOf(v2Contract);
for (const verb of ['list', 'page', 'info', 'add', 'update', 'remove', 'batchUpdate', 'batchRemove', 'import', 'export', 'restore', 'purge', 'submit', 'pay']) {
  if (!v2Verbs.includes(verb)) errors.push(`v2 契约动词缺失：${verb}`);
}
if (actionsOf(v2Contract).length !== 6) errors.push('v2 契约 actionsOf 必须保持 S26 六动作兼容');
if (readPermissionOf(v2Contract, v2Contract.fields.find((f) => f.name === 'amount')) !== 'orders:read:amount') errors.push('v2 敏感字段默认读权限派生错误');
if (workflowActionsOf(v2Contract).find((a) => a.name === 'pay')?.permission !== 'orders:pay') errors.push('v2 流程动作默认权限派生错误');
if (!v2Contract.softDelete || v2Contract.softDelete.deletedField !== 'deleted') errors.push('v2 softDelete 归一化错误');
const v2Table = defineTable(tableFromContract(v2Contract));
const v2Columns = Object.fromEntries(v2Table.schema.columns.map((c) => [c.field, c]));
if (v2Columns.attachment?.type !== 'TEXT') errors.push('v2 file 字段应派生 TEXT 列');
if (v2Columns.deleted?.default !== '0' || !v2Table.boolFields.includes('deleted')) errors.push('v2 软删列应派生 INTEGER default 0 并进入 boolFields');
const v2Menu = menuSeedFromContract(v2Contract);
if (v2Menu.length !== 7) errors.push(`v2 菜单种子应含四权限点+restore+两个流程动作共 7 个，实际 ${v2Menu.length}`);
const v2OpenApi = openApiFromContract(v2Contract);
if (Object.keys(v2OpenApi.paths || {}).length !== v2Verbs.length) errors.push('v2 OpenAPI 路径数应与 allVerbsOf 一致');
const v2Tools = aiToolsFromContract(v2Contract);
if (!v2Tools.find((t) => t.name === 'orders_pay')?.requiresApproval || v2Tools.find((t) => t.name === 'orders_export')?.requiresApproval !== false) errors.push('v2 AI 工具审批标注错误');
if (resourceScaffoldFull(v2Contract).length !== 6) errors.push('resourceScaffoldFull 应生成六件套（含 ai-tools.json/migration.mjs）');

/* 3.5) v2 安全默认行为自检（负例必须咬人） */
let v2seq = 0;
const v2Audits = [];
const v2Source = createMemoryDataSource({ versioned: true });
const customerStub = Object.freeze({
  get: async (id) => (id === 'c1' ? { id: 'c1', name: '客户甲' } : null),
  list: async () => ({ rows: [], nextCursor: null, engine: 'memory' }),
  save: async () => { throw new Error('stub'); },
  remove: async () => {},
});
const v2BaseDeps = () => ({
  source: v2Source,
  ids: { newId: () => `o${++v2seq}` },
  clock: { now: () => 5000 },
  policy: { can: (u, p) => u.perms.includes('*') || u.perms.includes(p), scope: () => ({ allScope: true, userId: null, deptIds: [] }) },
  guards: { payLimit: ({ input }) => (input.amount > 100 ? '单笔金额超限' : null) },
  audit: { record: (entry) => v2Audits.push(entry) },
  files: { exists: async (key) => key === 'ok/1.pdf' },
  relatedSources: { customers: { source: customerStub } },
});
mustThrow(() => defineCrudModule(v2Contract, { ...v2BaseDeps(), relatedSources: undefined }), 'v2 契约缺关联源');
mustThrow(() => defineCrudModule(v2Contract, { ...v2BaseDeps(), files: undefined }), 'v2 契约缺 files 端口');
mustThrow(() => defineCrudModule(v2Contract, { ...v2BaseDeps(), guards: {} }), 'v2 流程守卫缺映射');
const v2Module = defineCrudModule(v2Contract, v2BaseDeps());
const v2Admin = { id: 'admin', perms: ['*'] };
const v2Viewer = { id: 'viewer', perms: ['orders:list', 'orders:update', 'orders:submit', 'orders:remove'] };
await expectStatus(v2Module.add({ user: v2Admin }, { customerId: 'missing', amount: 10, attachment: 'ok/1.pdf' }), 400, 'v2 belongsTo 目标不存在');
await expectStatus(v2Module.add({ user: v2Admin }, { customerId: 'c1', amount: 10, attachment: 'missing.pdf' }), 400, 'v2 附件引用不存在');
await expectStatus(v2Module.add({ user: v2Viewer }, { customerId: 'c1', amount: 10 }), 403, 'v2 无新增权限');
const v2Order = await v2Module.add({ user: v2Admin }, { customerId: 'c1', amount: 10, attachment: 'ok/1.pdf' });
const v2Masked = await v2Module.info({ user: v2Viewer }, { id: v2Order.id });
if (v2Masked.amount !== '***') errors.push('v2 敏感字段无读权限未脱敏为 ***');
await expectStatus(v2Module.update({ user: v2Viewer }, { id: v2Order.id, values: { amount: 20 } }), 403, 'v2 敏感字段无写权限');
await expectStatus(v2Module.dispatch({ user: v2Admin }, 'pay', { id: v2Order.id }), 422, 'v2 流程非法迁移');
const v2Submitted = await v2Module.dispatch({ user: v2Viewer }, 'submit', { id: v2Order.id });
if (v2Submitted.status !== 'submitted') errors.push('v2 流程动作未迁移状态');
await expectStatus(v2Module.dispatch({ user: v2Viewer }, 'pay', { id: v2Order.id }), 403, 'v2 流程动作缺权限');
const v2Paid = await v2Module.dispatch({ user: v2Admin }, 'pay', { id: v2Order.id });
if (v2Paid.status !== 'paid') errors.push('v2 流程动作未按序收款');
const v2Removed = await v2Module.remove({ user: v2Admin }, { id: v2Order.id });
if (!v2Removed.softDeleted) errors.push('v2 软删未返回 softDeleted');
if ((await v2Module.page({ user: v2Admin }, {})).total !== 0) errors.push('v2 软删后默认查询仍可见');
await expectStatus(v2Module.restore({ user: v2Viewer }, { id: v2Order.id }), 403, 'v2 恢复动作缺权限');
const v2Restored = await v2Module.restore({ user: v2Admin }, { id: v2Order.id });
if (v2Restored.deleted !== false) errors.push('v2 恢复后 deleted 应为 false');
if (!v2Audits.some((a) => a.action === 'pay') || !v2Audits.some((a) => a.action === 'restore')) errors.push('v2 流程/恢复动作未写审计');

/* 4) S29 业务闭环门禁：声明加法兼容 + 安全边界静态断言 */
const s29Files = [
  'D_domain/D01_service/src/automation-rules.mjs',
  'C_application/C01_service/src/use-case-kit.mjs',
  'C_application/C01_service/src/approvals.mjs',
  'E_data/E04_persistence/src/outbox-store.mjs',
  'F_infrastructure/F03_integration/src/outbound-webhook.mjs',
  'C_application/C05_composition_root/src/crud-automation.mjs',
  'D_domain/D01_service/tests/automation-rules.test.mjs',
  'B_edge/B07_contract/tests/business-contracts.test.mjs',
  'E_data/E04_persistence/tests/outbox-store.test.mjs',
  'C_application/C01_service/tests/use-case-kit.test.mjs',
  'C_application/C01_service/tests/approvals.test.mjs',
  'F_infrastructure/F03_integration/tests/outbound-webhook.test.mjs',
  'C_application/C05_composition_root/tests/crud-automation.test.mjs',
  'I_delivery/I03_test/tests/crud_kit_s29_e2e.test.mjs',
];
for (const rel of s29Files) expectFile(rel);
mustThrow(() => defineResourceContract({
  name: 'bad-auto', title: '坏自动化', fields: [{ name: 'x', label: 'X', type: 'string' }],
  automations: [{ name: 'a', event: 'bad-auto.add', actions: [{ type: 'script', code: 'x' }] }],
}), 'S29 自动化任意脚本动作');
mustThrow(() => defineResourceContract({
  name: 'bad-approval', title: '坏审批', fields: [{ name: 'x', label: 'X', type: 'string' }],
  approvals: [{ name: 'ap', levels: [] }],
}), 'S29 审批空级别');
mustThrow(() => defineResourceContract({
  name: 'bad-webhook', title: '坏 Webhook', fields: [{ name: 'x', label: 'X', type: 'string' }],
  automations: [{ name: 'a', event: 'bad-webhook.add', actions: [{ type: 'webhook' }] }],
}), 'S29 Webhook 缺连接器名');
const s29Contract = defineResourceContract({
  name: 's29-orders', title: 'S29 订单', fields: [{ name: 'amount', label: '金额', type: 'number' }],
  useCases: [{ name: 'payOrder', title: '收款', permission: 's29-orders:update' }],
  automations: [{ name: 'paid', event: 's29-orders.paid', when: { field: 'amount', op: 'gt', value: 0 }, actions: [{ type: 'inbox', kind: 'todo', to: 'u1', title: '收款' }] }],
  approvals: [{ name: 'large', title: '大额', levels: [{ name: 'L1', mode: 'any', roles: ['mgr'], timeoutMs: 1000 }, { name: 'L2', mode: 'all', roles: ['fin'] }] }],
});
if (s29Contract.useCases?.[0]?.permission !== 's29-orders:update') errors.push('S29 用例权限归一化错误');
if (s29Contract.automations?.[0]?.maxAttempts !== 3 || s29Contract.automations?.[0]?.actions?.[0]?.kind !== 'todo') errors.push('S29 自动化默认值错误');
if (s29Contract.approvals?.[0]?.levels?.[0]?.timeoutAction !== 'autoReject' || s29Contract.approvals?.[0]?.levels?.[1]?.mode !== 'all' || s29Contract.approvals?.[0]?.permission !== 's29-orders:approval:large') errors.push('S29 审批默认值错误');
const s29Plan = contractSuitePlan([s29Contract])[0];
if (s29Plan.useCases.length !== 1 || s29Plan.automations.length !== 1 || s29Plan.approvals.length !== 1) errors.push('S29 I02 交付计划未投影用例/自动化/审批');
const webhookSrc = read('F_infrastructure/F03_integration/src/outbound-webhook.mjs');
for (const needle of ['WEBHOOK_SSRF_BLOCKED', "redirect: 'manual'", 'WEBHOOK_REDIRECT_LIMIT', 'WEBHOOK_TIMEOUT', 'idempotencyKey']) {
  if (!webhookSrc.includes(needle)) errors.push(`S29 出站 Webhook 缺少安全机制：${needle}`);
}
const autoSrc = read('C_application/C05_composition_root/src/crud-automation.mjs');
for (const needle of ['CONNECTOR_MANIFEST', 'replayDead', 'listDead', 'createOutboxWorker', 'backoffMs']) {
  if (!autoSrc.includes(needle)) errors.push(`S29 自动化引擎缺少：${needle}`);
}
const rulesS29 = read('J_governance/J03_rules/规则清单.md');
if (!rulesS29.includes('检查业务装配套.mjs')) errors.push('规则清单缺少业务装配套门禁指向');
const adr14 = adrFiles.find((n) => /^ADR-0031-.*\.md$/.test(n));
if (!adr14) errors.push('缺少 ADR-0031（S29 业务闭环实现决策）');


/* 5) S30 数据运营门禁：声明加法兼容 + 安全边界静态断言 */
const s30Files = [
  'D_domain/D01_service/src/data-policy.mjs',
  'D_domain/D01_service/src/report-rules.mjs',
  'D_domain/D01_service/tests/data-policy-report.test.mjs',
  'F_infrastructure/F07_kernel_capability/src/xlsx.mjs',
  'F_infrastructure/F07_kernel_capability/src/field-cipher.mjs',
  'F_infrastructure/F07_kernel_capability/tests/data-ops-crypto-xlsx.test.mjs',
  'C_application/C01_service/src/data-ops.mjs',
  'C_application/C01_service/src/report-service.mjs',
  'C_application/C01_service/src/job-queue.mjs',
  'C_application/C01_service/tests/data-ops-report-jobs.test.mjs',
  'C_application/C05_composition_root/src/crud-data-ops.mjs',
  'C_application/C05_composition_root/tests/crud-data-ops.test.mjs',
  'E_data/E05_read_model/src/report-snapshot.mjs',
  'E_data/E05_read_model/tests/report-snapshot.test.mjs',
  'I_delivery/I03_test/tests/crud_kit_s30_e2e.test.mjs',
];
for (const rel of s30Files) expectFile(rel);
mustThrow(() => defineResourceContract({
  name: 'bad-rowpolicy', title: '坏行级', fields: [{ name: 'x', label: 'X', type: 'string' }],
  rowPolicy: { condition: null },
}), 'S30 行级条件缺失');
mustThrow(() => defineResourceContract({
  name: 'bad-share', title: '坏共享', fields: [{ name: 'x', label: 'X', type: 'string' }],
  sharing: 'yes',
}), 'S30 共享开关非布尔');
mustThrow(() => defineResourceContract({
  name: 'bad-field-flag', title: '坏字段', fields: [{ name: 'x', label: 'X', type: 'string', encrypted: 'yes' }],
}), 'S30 加密标记非布尔');
const s30Contract = defineResourceContract({
  name: 's30-orders', title: 'S30 订单', sharing: true, timestamps: true,
  rowPolicy: { condition: { any: [{ field: 'ownerId', op: 'eq', value: { $user: 'id' } }] } },
  fields: [
    { name: 'ownerId', label: '归属', type: 'string', required: true, query: 'eq' },
    { name: 'phone', label: '电话', type: 'string', sensitive: true, encrypted: true },
    { name: 'amount', label: '金额', type: 'number', sensitive: true, readWhen: { field: 'ownerId', op: 'eq', value: { $user: 'id' } }, writeWhen: { field: 'ownerId', op: 'eq', value: { $user: 'id' } } },
  ],
});
if (s30Contract.rowPolicy?.bypassPermission !== 's30-orders:read:all') errors.push('S30 行级条件默认 bypassPermission 派生错误');
if (s30Contract.sharing !== true || s30Contract.fields.find((f) => f.name === 'phone')?.encrypted !== true) errors.push('S30 字段加密/共享归一化错误');
const s30Plan = contractSuitePlan([s30Contract])[0];
if (JSON.stringify(s30Plan.dataOps.encryptedFields) !== JSON.stringify(['phone']) || s30Plan.dataOps.sharing !== true || !s30Plan.dataOps.rowPolicy) errors.push('S30 I02 交付计划未投影数据运营声明');
const xlsxSrc = read('F_infrastructure/F07_kernel_capability/src/xlsx.mjs');
for (const needle of ['XLSX_LIMITS', 'XLSX_FORMULA_LEAD', 'crc32', 'inflateRawSync', 'XLSX_BAD_ZIP', 'XLSX_TOO_LARGE']) {
  if (!xlsxSrc.includes(needle)) errors.push(`S30 XLSX 缺少安全机制：${needle}`);
}
const cipherSrc = read('F_infrastructure/F07_kernel_capability/src/field-cipher.mjs');
for (const needle of ['createAesGcmCipher', 'aad', 'rotate', 'k:']) {
  if (!cipherSrc.includes(needle)) errors.push(`S30 字段加密缺少：${needle}`);
}
const dataPolicySrc = read('D_domain/D01_service/src/data-policy.mjs');
for (const needle of ['compileRowCondition', 'deptSubtreeIds', 'isShareActive', 'allowsFieldRead', 'allowsFieldWrite', 'maskFields', 'suggestIndexes']) {
  if (!dataPolicySrc.includes(needle)) errors.push(`S30 权限规则缺少：${needle}`);
}
if (/eval\s*\(|new Function\s*\(/.test(dataPolicySrc + read('D_domain/D01_service/src/report-rules.mjs'))) errors.push('S30 条件/报表规则不得使用 eval/Function');
const dataOpsSrc = read('C_application/C01_service/src/data-ops.mjs');
for (const needle of ['allRows', 'secureRows', 'projectRow', 'skipUniqueCheck', 'share', 'revokeShare']) {
  if (!dataOpsSrc.includes(needle)) errors.push(`S30 数据运营用例缺少：${needle}`);
}
const reportRulesSrc = read('D_domain/D01_service/src/report-rules.mjs');
for (const needle of ['renderDashboardHtml', 'renderPrintHtml', 'renderBatchPrintHtml', 'renderPieChartSvg', 'renderLineChartSvg', 'reportToCsv', 'timeBucketOf']) {
  if (!reportRulesSrc.includes(needle)) errors.push(`S30 报表/看板/打印缺少：${needle}`);
}
const dataOpsBridgeSrc = read('C_application/C05_composition_root/src/crud-data-ops.mjs');
for (const needle of ['QUOTA_EXCEEDED', 'RATE_LIMITED', 'createTenantQuotaManager', 'createRateLimiter', 'createEventCacheInvalidator', 'dryRun', 'IMPORT_VALIDATION_FAILED']) {
  if (!dataOpsBridgeSrc.includes(needle)) errors.push(`S30 数据运营装配缺少：${needle}`);
}
const jobSrc = read('C_application/C01_service/src/job-queue.mjs');
for (const needle of ['errorReportCsv', 'progress', 'maxAttempts', 'attempts']) {
  if (!jobSrc.includes(needle)) errors.push(`S30 异步任务缺少：${needle}`);
}
const adr15 = adrFiles.find((n) => /^ADR-0032-.*\.md$/.test(n));
if (!adr15) errors.push('缺少 ADR-0032（S30 数据运营实现决策）');
else {
  for (const key of ['状态', '日期', 'deciders', 'next_review_due', '背景', '决策', '考虑过的选项', '后果']) {
    if (!read(`J_governance/J02_docs/adr/${adr15}`).includes(key)) errors.push(`ADR-0032 缺少必填字段：${key}`);
  }
}
const wave3 = read('J_governance/J04_skills/流程/wave3-业务装配套全案.md');
if (!/S30 已完成/.test(wave3)) errors.push('wave3 全案进度未记录 S30 已完成');
if (!/S30/.test(read('projects/crud-kit/README.md', repoRoot)) || !/business-s30\.test\.mjs/.test(read('projects/crud-kit/README.md', repoRoot))) errors.push('projects/crud-kit/README.md 未记录 S30 数据运营');
const debt30 = JSON.parse(read('J_governance/J02_docs/技术债台账.json')).entries.find((e) => e.id === 'TD-0009');
if (!debt30 || debt30.source_adr !== 'ADR-0032') errors.push('技术债台账缺少 S30 边界条目 TD-0009');
const ledger30 = read('J_governance/J05_assets/资产台账.yaml');
if (!/decision_v5:.*ADR-0032/.test(ledger30) || !/S30 增/.test(ledger30)) errors.push('资产台账未登记 S30/ADR-0032');

if (errors.length) {
  console.error(`✗ 业务装配套门禁未通过（${errors.length} 项）：\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
console.log(`业务装配套门禁通过：结构 ${REQUIRED.length} 文件＋试点 ${EXAMPLE_FILES.length} 文件 / 六动作与 v2 派生一致 / 安全默认负例自检（缺策略缺端口·401·403·400·422·409·404·数据范围·字段脱敏·流程·软删恢复·审计）通过`);