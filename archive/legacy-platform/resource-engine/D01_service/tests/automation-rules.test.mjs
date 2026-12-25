import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateCondition, assertCondition, renderTemplateString, renderTemplateValue,
  readPath, RuleExpressionError,
} from '../src/index.mjs';

test('S29 条件 AST：比较/组合/路径/只读求值', () => {
  const data = { amount: 1200, order: { status: 'paid', tags: ['vip', 'wire'] }, note: '铜线订单', none: null };
  assert.equal(evaluateCondition({ field: 'amount', op: 'gt', value: 1000 }, data), true);
  assert.equal(evaluateCondition({ field: 'amount', op: 'gte', value: 1200 }, data), true);
  assert.equal(evaluateCondition({ field: 'amount', op: 'lt', value: 1000 }, data), false);
  assert.equal(evaluateCondition({ field: 'order.status', op: 'eq', value: 'paid' }, data), true);
  assert.equal(evaluateCondition({ field: 'order.status', op: 'in', value: ['draft', 'paid'] }, data), true);
  assert.equal(evaluateCondition({ field: 'order.tags', op: 'contains', value: 'vip' }, data), true);
  assert.equal(evaluateCondition({ field: 'note', op: 'startsWith', value: '铜线' }, data), true);
  assert.equal(evaluateCondition({ field: 'note', op: 'endsWith', value: '订单' }, data), true);
  assert.equal(evaluateCondition({ field: 'none', op: 'exists' }, data), false);
  assert.equal(evaluateCondition({ field: 'none', op: 'exists', value: false }, data), true);
  assert.equal(evaluateCondition({ all: [{ field: 'amount', op: 'gte', value: 1000 }, { field: 'order.status', op: 'eq', value: 'paid' }] }, data), true);
  assert.equal(evaluateCondition({ any: [{ field: 'amount', op: 'lt', value: 1 }, { field: 'order.status', op: 'eq', value: 'paid' }] }, data), true);
  assert.equal(evaluateCondition({ not: { field: 'order.status', op: 'eq', value: 'cancelled' } }, data), true);
  assert.equal(evaluateCondition(null, data), true);
  assert.equal(readPath({ a: { b: 1 } }, 'a.b'), 1);
  assert.equal(readPath({ a: null }, 'a.b'), undefined);
  // 类型安全：数字比较不做字符串隐式转换
  assert.equal(evaluateCondition({ field: 'order.status', op: 'gt', value: 1 }, data), false);
});

test('S29 条件 AST：非法结构/操作符/字段路径拒绝', () => {
  assert.throws(() => assertCondition({ field: 'a;process.exit()', op: 'eq', value: 1 }), RuleExpressionError);
  assert.throws(() => assertCondition({ field: 'a', op: 'eval', value: 1 }), RuleExpressionError);
  assert.throws(() => assertCondition({ all: [], field: 'a', op: 'eq', value: 1 }), RuleExpressionError);
  assert.throws(() => assertCondition({ field: 'a', op: 'in', value: 'x' }), RuleExpressionError);
  assert.throws(() => evaluateCondition({ field: 'a', op: 'eq' }, {}), RuleExpressionError);
});

test('S29 模板：只做 {{path}} 插值并可选 HTML 转义，不执行表达式', () => {
  const data = { order: { id: 'o1', amount: 99 }, name: '<b>铜线</b>', code: '{{1+1}}' };
  assert.equal(renderTemplateString('订单 {{order.id}} 金额 {{order.amount}}', data), '订单 o1 金额 99');
  assert.equal(renderTemplateString('<p>{{name}}</p>', data, { escapeHtml: true }), '<p>&lt;b&gt;铜线&lt;/b&gt;</p>');
  assert.equal(renderTemplateString('{{name}}', data), '<b>铜线</b>');
  assert.equal(renderTemplateString('{{code}}', data), '{{1+1}}', '插值结果不二次求值');
  assert.equal(renderTemplateString('{{missing.path}}', data), '');
  assert.deepEqual(renderTemplateValue({ text: '{{order.id}}', n: 3, list: ['{{name}}'] }, data), { text: 'o1', n: 3, list: ['<b>铜线</b>'] });
  assert.throws(() => renderTemplateString(123, data), RuleExpressionError);
});
