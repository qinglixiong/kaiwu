import test from 'node:test';
import assert from 'node:assert/strict';
import {
  tableFromContract, menuSeedFromContract, openApiFromContract,
  openApiForContracts, contractSuitePlan,
} from '../src/index.mjs';
import { systemAdminContracts, systemAdminContractsByName } from '#b07';

test('S28 I02：虚拟字段不建列、只读契约仅生成查询菜单与查询路径', () => {
  const users = systemAdminContractsByName.users;
  const table = tableFromContract(users);
  const cols = table.schema.columns.map((c) => c.field);
  assert.equal(cols.includes('password'), false);
  assert.ok(cols.includes('account'));
  const audit = systemAdminContractsByName['audit-logs'];
  const auditTable = tableFromContract(audit);
  assert.deepEqual(menuSeedFromContract(audit).map((m) => m.code), ['audit-logs:list']);
  const api = openApiFromContract(audit);
  const paths = Object.keys(api.paths).sort();
  assert.ok(paths.includes('/api/audit-logs/page'));
  assert.ok(paths.includes('/api/audit-logs/list'));
  assert.ok(paths.includes('/api/audit-logs/info'));
  assert.equal(paths.some((p) => /\/(add|update|remove|batchUpdate|batchRemove|import)$/.test(p)), false);
  assert.equal(api.components.schemas.Entity.properties.password, undefined);
});

test('S28 I02：多契约 OpenAPI 合并与套件计划（系统域 9 类）', () => {
  const merged = openApiForContracts(systemAdminContracts);
  assert.ok(merged.paths['/api/users/page']);
  assert.ok(merged.paths['/api/users/add']);
  assert.equal(merged.paths['/api/audit-logs/add'], undefined);
  assert.ok(merged.components.schemas.users_Entity);
  assert.ok(merged.components.schemas['audit-logs_Entity']);
  assert.equal(merged.components.schemas.users_Entity.properties.password, undefined);
  const plan = contractSuitePlan(systemAdminContracts);
  assert.equal(plan.length, 9);
  const auditPlan = plan.find((p) => p.resource === 'audit-logs');
  assert.equal(auditPlan.readOnly, true);
  assert.equal(auditPlan.menuSeed.length, 1);
  assert.equal(auditPlan.aiTools.some((t) => t.verb === 'add'), false);
  const usersPlan = plan.find((p) => p.resource === 'users');
  assert.equal(usersPlan.readOnly, false);
  assert.ok(usersPlan.actions.includes('api/users/add'));
});
