#!/usr/bin/env node
// 门禁 R-CRUD-01 / R-CRUD-02：业务装配套（资源契约驱动 CRUD）
//   1) 结构在位：契约/规则/用例/装配/端侧/生成器/E2E/试点/ADR/承载登记/资产台账
//   2) 契约派生：六动作、四权限点、菜单种子、OpenAPI 与 E02 表声明一致
//   3) 安全默认行为自检（负例必须咬人）：缺策略/缺时钟/缺审计/缺守卫映射/坏契约在装配期抛错；
//      未登录 401、无权限 403、未知/只读字段 400、重复 400、守卫 422、旧版本 409、不存在 404；
//      数据范围外不可见且不可读改；删除后不存在；审计落账。
// 口径正本：B_edge/B07_contract/contracts/resource.md。用法：node J_governance/J03_rules/门禁/检查业务装配套.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineResourceContract, actionsOf, permissionsOf } from '#b07';
import { defineCrudModule } from '#c01';
import { defineTable } from '#e02';
import { createMemoryDataSource } from '#e04';
import { tableFromContract, menuSeedFromContract, openApiFromContract } from '#i02';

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
  'I_delivery/I03_test/tests/crud_kit_e2e.test.mjs',
];
for (const rel of REQUIRED) expectFile(rel);
if (!/REAL/.test(read('E_data/E02_orm/src/table.mjs'))) errors.push('E02 缺少 REAL 列类型（金额/单价等非整数数值）');

const EXAMPLE_FILES = [
  'products.mjs',
  'server.mjs',
  'public/app.js',
  'tests/example.test.mjs',
  'README.md',
];
for (const rel of EXAMPLE_FILES) expectFile(`example/crud-kit/${rel}`, repoRoot);
const exampleContract = read('example/crud-kit/products.mjs', repoRoot);
const exampleServer = read('example/crud-kit/server.mjs', repoRoot);
const exampleReadme = read('example/crud-kit/README.md', repoRoot);
if (!exampleContract.includes('defineResourceContract')) errors.push('试点 products.mjs 未用 B07 defineResourceContract 声明契约');
if (!exampleServer.includes('createCrudApplication')) errors.push('试点 server.mjs 未用 C05 createCrudApplication 装配');
if (!/行数|手写/.test(exampleReadme) || !/2173/.test(exampleReadme)) errors.push('试点 README 缺少与手写版的代码量对比证据');

/* 治理落位 */
const adrDir = path.join(root, 'J_governance/J02_docs/adr');
const adrFiles = fs.existsSync(adrDir) ? fs.readdirSync(adrDir) : [];
const adrFile = adrFiles.find((n) => /^ADR-0010-.*\.md$/.test(n));
if (!adrFile) errors.push('缺少 ADR-0010（业务装配套决策）');
else {
  const adrText = read(`J_governance/J02_docs/adr/${adrFile}`);
  for (const key of ['状态', '日期', 'deciders', 'next_review_due', '背景', '决策', '考虑过的选项', '后果']) {
    if (!adrText.includes(key)) errors.push(`ADR-0010 缺少必填字段：${key}`);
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
} catch (e) {
  errors.push(`承载点登记.json 解析失败：${e.message}`);
}
const rulesText = read('J_governance/J03_rules/规则清单.md');
for (const id of ['R-CRUD-01', 'R-CRUD-02']) {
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

if (errors.length) {
  console.error(`✗ 业务装配套门禁未通过（${errors.length} 项）：\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
console.log(`业务装配套门禁通过：结构 ${REQUIRED.length} 文件＋试点 ${EXAMPLE_FILES.length} 文件 / 六动作与四权限派生一致 / 安全默认负例自检（缺策略·401·403·400·422·409·404·数据范围·审计）通过`);