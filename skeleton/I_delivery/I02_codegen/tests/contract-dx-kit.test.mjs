import test from 'node:test';
import assert from 'node:assert/strict';
import { contractDxPlan } from '#i02';

test('S31 I02 契约 DX 一键流水线：表格→草案→lint→派生包→影响面→版本', () => {
  const plan = contractDxPlan({
    table: '| 字段 | 名称 | 类型 | 必填 | 查询 |\n| --- | --- | --- | --- | --- |\n| code | 单号 | 字符串 | 是 | eq |\n| amount | 金额 | 数字 | 是 | range |',
    options: { name: 'orders', title: '订单', today: '2026-12-21' },
    tests: ['orders_e2e.test.mjs'],
    change: { resource: 'orders', field: 'amount', kind: 'remove' },
    version: { version: '1.2.0' },
  });
  assert.equal(plan.lint.ok, true);
  assert.equal(plan.bundle.resource, 'orders');
  assert.ok(plan.bundle.openApi.paths['/api/orders/list']);
  assert.equal(plan.impact.breaking, true);
  assert.equal(plan.version.version, '1.2.0');
  assert.ok(plan.source.includes('defineResourceContract'));
});
