import test from 'node:test';
import assert from 'node:assert/strict';
import { defineResourceContract } from '#b07';
import { parseNaturalLanguageFilter, explainFilter, NlFilterError, diffFields, fingerprintOf, planRollback } from '#d01';

const contract = defineResourceContract({
  name: 'orders', title: '订单',
  fields: [
    { name: 'amount', label: '金额', type: 'number', query: 'eq' },
    { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'paid', 'void'], query: 'eq' },
    { name: 'code', label: '单号', type: 'string', query: 'like' },
    { name: 'ownerId', label: '归属人', type: 'string', query: 'eq' },
    { name: 'urgent', label: '加急', type: 'boolean' },
  ],
});

test('S31 D01 自然语言筛选：AND/OR/比较/枚举/包含/列表/NOT，禁用 SQL', () => {
  const a = parseNaturalLanguageFilter('金额大于100且状态为paid或单号包含A', contract);
  assert.deepEqual(a, { any: [{ all: [{ field: 'amount', op: 'gt', value: 100 }, { field: 'status', op: 'eq', value: 'paid' }] }, { field: 'code', op: 'contains', value: 'A' }] });
  assert.ok(explainFilter(a, contract).includes('金额大于 100'));
  const b = parseNaturalLanguageFilter('状态属于draft、paid且金额小于等于500', contract);
  assert.equal(b.all[0].op, 'in');
  assert.deepEqual(b.all[0].value, ['draft', 'paid']);
  assert.equal(b.all[1].op, 'lte');
  assert.deepEqual(parseNaturalLanguageFilter('不是状态为void', contract), { not: { field: 'status', op: 'eq', value: 'void' } });
  assert.deepEqual(parseNaturalLanguageFilter('单号开头是SO', contract), { field: 'code', op: 'startsWith', value: 'SO' });
  assert.deepEqual(parseNaturalLanguageFilter('单号以SO结尾', contract), { field: 'code', op: 'endsWith', value: 'SO' });
  assert.deepEqual(parseNaturalLanguageFilter('加急是true', contract), { field: 'urgent', op: 'eq', value: true });
  assert.throws(() => parseNaturalLanguageFilter('金额>1; drop table orders', contract), (e) => e instanceof NlFilterError && e.code === 'NL_SQL_FORBIDDEN');
  assert.throws(() => parseNaturalLanguageFilter('不存在字段大于1', contract), (e) => e.code === 'NL_CLAUSE_INVALID' || e.code === 'NL_CLAUSE_INVALID');
  assert.throws(() => parseNaturalLanguageFilter('状态为unknown', contract), (e) => e.code === 'NL_ENUM_INVALID');
  assert.throws(() => parseNaturalLanguageFilter('金额大于abc', contract), (e) => e.code === 'NL_VALUE_INVALID');
  assert.throws(() => parseNaturalLanguageFilter('', contract), (e) => e.code === 'NL_EMPTY');
});

test('S31 D01 AI 审计规则：字段差异、稳定指纹、回滚/补偿决策', () => {
  const diff = diffFields({ id: '1', amount: 100, status: 'draft' }, { id: '1', amount: 120, status: 'draft', note: 'x' });
  assert.deepEqual(diff.map((d) => d.field), ['amount', 'note']);
  assert.equal(fingerprintOf({ a: 1, b: [1, 2] }), fingerprintOf({ b: [1, 2], a: 1 }));
  assert.notEqual(fingerprintOf({ a: 1 }), fingerprintOf({ a: 2 }));
  assert.equal(planRollback({ tool: 'orders_update', undoProvided: true }).mode, 'undo');
  assert.equal(planRollback({ tool: 'orders_update', inverseAction: 'orders.revert' }).mode, 'inverse');
  const comp = planRollback({ tool: 'orders_remove', resource: 'orders', recordId: 'o1' });
  assert.equal(comp.mode, 'compensation');
  assert.equal(comp.task.kind, 'compensation');
});
