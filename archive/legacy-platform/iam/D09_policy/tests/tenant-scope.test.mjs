/**
 * D09 数据范围 · PT-06 row-tenant 租户隔离单测。
 * 判据：跨租户读写被拒有测试；所有查询带租户条件；范围（部门/本人）与租户维度 AND 取交。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveDataScope, filterByScope,
  tenantScope, rowInTenant, filterByTenant, rowInScopeAndTenant, assertSameTenant,
  TenantIsolationError,
} from '../src/index.mjs';
import { DEPTS, ROLE_DEPTS, activeRolesOf, userById } from './scaffold-seed.mjs';

// 种子用户挂上租户键：1/2/3 属租户 'acme'；另造一条同部门、异租户的对照行
const rows = [
  { id: 1, deptId: 5, tenantId: 'acme' },
  { id: 2, deptId: 5, tenantId: 'acme' },
  { id: 3, deptId: 6, tenantId: 'acme' },
  { id: 9, deptId: 5, tenantId: 'other' },
];

const resolveFor = (userId) => resolveDataScope({
  user: userById(userId), roles: activeRolesOf(userId), depts: DEPTS, roleDepts: ROLE_DEPTS,
});

test('租户判据：空值归一为 null，非空归一为字符串且冻结', () => {
  assert.deepEqual(tenantScope(undefined), { tenantId: null });
  assert.deepEqual(tenantScope(''), { tenantId: null });
  const t = tenantScope(7);
  assert.deepEqual(t, { tenantId: '7' });
  assert.ok(Object.isFrozen(t));
});

test('行租户判定：同租户放行，异租户/缺租户键/空行拒绝', () => {
  assert.equal(rowInTenant(rows[0], 'acme'), true);
  assert.equal(rowInTenant(rows[3], 'acme'), false);
  assert.equal(rowInTenant({ id: 4, deptId: 5 }, 'acme'), false);
  assert.equal(rowInTenant(null, 'acme'), false);
  assert.equal(rowInTenant(rows[0], ''), false);
});

test('按租户过滤：只保留同租户行，异租户行剔除', () => {
  assert.deepEqual(filterByTenant(rows, 'acme').map((r) => r.id), [1, 2, 3]);
  assert.deepEqual(filterByTenant(rows, 'other').map((r) => r.id), [9]);
  assert.deepEqual(filterByTenant(rows, 'ghost'), []);
});

test('范围 AND 租户：chensy（DEPT_AND_CHILD dept5）在本租户见 1/2；异租户同部门行 9 被拒', () => {
  const scope = resolveFor(2);
  const inScope = filterByScope(rows, scope).map((r) => r.id);
  assert.deepEqual(inScope, [1, 2, 9], '部门范围本身不感知租户（隔离由租户维度兜底）');
  const combined = rows.filter((r) => rowInScopeAndTenant(r, scope, 'acme')).map((r) => r.id);
  assert.deepEqual(combined, [1, 2], '范围与租户取交后剔除异租户行');
});

test('写操作租户守卫：同租户放行，跨租户抛 TenantIsolationError', () => {
  assert.equal(assertSameTenant(rows[0], 'acme'), true);
  assert.throws(() => assertSameTenant(rows[3], 'acme'), TenantIsolationError);
  assert.throws(() => assertSameTenant({ id: 5, deptId: 5 }, 'acme'), /跨租户访问被拒绝/);
});

test('纯函数不改入参：行集合与判据不被改写', () => {
  const copy = rows.map((r) => ({ ...r }));
  filterByTenant(rows, 'acme');
  rows.filter((r) => rowInScopeAndTenant(r, resolveFor(1), 'acme'));
  assert.deepEqual(rows, copy);
});
