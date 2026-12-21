import test from 'node:test';
import assert from 'node:assert/strict';
import { defineResourceContract, useCaseOf, automationsOf, approvalOf, ContractError } from '../src/index.mjs';

function base(extra = {}) {
  return {
    name: 'orders', title: '订单',
    fields: [
      { name: 'amount', label: '金额', type: 'number', required: true },
      { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'submitted', 'paid'], default: 'draft' },
    ],
    ...extra,
  };
}

test('S29 契约：用例/自动化/审批默认关闭且声明归一化', () => {
  const plain = defineResourceContract(base());
  assert.deepEqual(plain.useCases, []);
  assert.deepEqual(plain.automations, []);
  assert.deepEqual(plain.approvals, []);

  const contract = defineResourceContract(base({
    useCases: [{ name: 'create-order', title: '创建订单', guards: ['stock'], permission: 'orders:createOrder' }],
    automations: [{
      name: 'paid-notify', event: 'orders.paid',
      when: { field: 'amount', op: 'gt', value: 100 },
      actions: [
        { type: 'notify', channel: 'email', template: 'paid', to: '{{order.ownerEmail}}' },
        { type: 'inbox', to: 'u-admin', title: '已收款 {{after.id}}' },
        { type: 'webhook', connector: 'erp', payload: { id: '{{after.id}}' } },
        { type: 'useCase', useCase: 'sync-erp', payload: { orderId: '{{after.id}}' } },
      ],
      maxAttempts: 3, backoffMs: 100,
    }],
    approvals: [{
      name: 'large-order', title: '大额订单审批',
      levels: [
        { name: '主管', mode: 'any', roles: ['sales_manager'] },
        { name: '财务', mode: 'all', roles: ['finance'], timeoutMs: 86400000, timeoutAction: 'autoReject' },
      ],
    }],
  }));
  assert.equal(useCaseOf(contract, 'create-order').idempotent, true);
  assert.equal(useCaseOf(contract, 'create-order').permission, 'orders:createOrder');
  assert.deepEqual(contract.useCases[0].guards, ['stock']);
  assert.equal(automationsOf(contract)[0].actions.length, 4);
  assert.equal(automationsOf(contract)[0].actions[0].type, 'notify');
  assert.equal(automationsOf(contract)[0].actions[2].connector, 'erp');
  const approval = approvalOf(contract, 'large-order');
  assert.equal(approval.levels.length, 2);
  assert.equal(approval.levels[0].mode, 'any');
  assert.equal(approval.levels[1].mode, 'all');
  assert.equal(approval.levels[1].timeoutAction, 'autoReject');
  assert.equal(approval.permission, 'orders:approval:large-order');
});

test('S29 契约：非法用例/自动化/审批在声明期拒绝', () => {
  const bad = [
    [{ useCases: [{ name: 'Bad Name' }] }, '非法用例名'],
    [{ useCases: [{ name: 'u1' }, { name: 'u1' }] }, '重复用例'],
    [{ automations: [{ name: 'a1', event: 'orders.paid', actions: [{ type: 'shell', cmd: 'x' }] }] }, '不支持的动作类型'],
    [{ automations: [{ name: 'a1', event: 'orders paid', actions: [{ type: 'notify', template: 't', to: 'x' }] }] }, '非法事件名'],
    [{ automations: [{ name: 'a1', event: 'orders.paid', maxAttempts: 99, actions: [{ type: 'inbox', to: 'u', title: 't' }] }] }, '重试上限'],
    [{ automations: [{ name: 'a1', event: 'orders.paid', actions: [{ type: 'webhook' }] }] }, 'webhook 缺 connector'],
    [{ approvals: [{ name: 'f1', levels: [] }] }, '审批无级别'],
    [{ approvals: [{ name: 'f1', levels: [{ mode: 'any' }] }] }, '审批级别无审批人'],
    [{ approvals: [{ name: 'f1', levels: [{ mode: 'all', roles: ['r'], timeoutAction: 'skip' }] }] }, '非法超时动作'],
  ];
  for (const [extra, label] of bad) {
    assert.throws(() => defineResourceContract(base(extra)), ContractError, label);
  }
});
