import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateResourceInput,
  validateFieldValue,
  assertGuardMap,
  runResourceGuards,
} from '../src/index.mjs';

const F = (name, type, extra = {}) => ({ name, label: name, type, required: false, readonly: false, ...extra });
const fields = [
  F('name', 'string', { required: true, maxLength: 8 }),
  F('sku', 'string', { pattern: '^[A-Z0-9-]+$' }),
  F('price', 'number', { min: 0, required: true }),
  F('qty', 'integer', { min: 1 }),
  F('active', 'boolean', { default: true }),
  F('status', 'enum', { enum: ['draft', 'on'], default: 'draft' }),
  F('onDate', 'date'),
  F('at', 'datetime'),
  F('meta', 'json'),
  F('createdAt', 'integer', { readonly: true }),
  F('note', 'text', { required: false }),
];

test('字段校验：类型强制转换、默认值、只读/未知字段拦截', () => {
  const r = validateResourceInput(fields, {
    name: '铜线', sku: 'SKU-1', price: '12.5', qty: '3', active: 'false',
    status: 'on', onDate: '2026-12-21', at: '2026-12-21T08:00:00Z', meta: { a: 1 },
  });
  assert.deepEqual(r.errors, {});
  assert.equal(r.values.name, '铜线');
  assert.equal(r.values.price, 12.5);
  assert.equal(r.values.qty, 3);
  assert.equal(r.values.active, false);
  assert.equal(r.values.status, 'on');
  assert.equal(r.values.onDate, '2026-12-21');
  assert.equal(r.values.at, '2026-12-21T08:00:00Z');
  assert.deepEqual(r.values.meta, { a: 1 });

  const defaults = validateResourceInput(fields, { name: '灯带', price: 0 });
  assert.deepEqual(defaults.errors, {});
  assert.equal(defaults.values.active, true);
  assert.equal(defaults.values.status, 'draft');

  const bad = validateResourceInput(fields, {
    name: '', price: -1, qty: 1.5, active: 'maybe', status: 'off', onDate: '2026-02-30',
    at: 'not-date', meta: 'x', unknown: 1, createdAt: 1, sku: 'bad sku', note: 123,
  }, { partial: false });
  assert.match(bad.errors.name, /必填/);
  assert.match(bad.errors.price, /不能小于|必须是/);
  assert.match(bad.errors.qty, /整数/);
  assert.match(bad.errors.active, /布尔/);
  assert.match(bad.errors.status, /选项/);
  assert.match(bad.errors.onDate, /日期/);
  assert.match(bad.errors.at, /日期时间/);
  assert.match(bad.errors.meta, /对象或数组/);
  assert.match(bad.errors.unknown, /不支持/);
  assert.match(bad.errors.createdAt, /不可修改/);
  assert.match(bad.errors.sku, /格式/);
  assert.match(bad.errors.note, /文本/);
});

test('字段校验：部分更新只校验传入字段，空值仅必填拦截', () => {
  const r = validateResourceInput(fields, { price: 9.9, note: '' }, { partial: true });
  assert.deepEqual(r.errors, {});
  assert.equal(r.values.price, 9.9);
  const miss = validateResourceInput(fields, { name: '' }, { partial: true });
  assert.match(miss.errors.name, /必填/);
  const untouched = validateResourceInput(fields, { sku: 'SKU-2' }, { partial: true });
  assert.deepEqual(untouched.errors, {});
  const notObj = validateResourceInput(fields, 'x');
  assert.deepEqual(notObj.errors, { _: '输入必须是对象' });
  assert.equal(validateFieldValue(F('x', 'string', { required: true }), ''), 'x必填');
  assert.equal(validateFieldValue(F('x', 'string', { minLength: 2, maxLength: 3 }), 'a'), 'x至少 2 个字符');
  assert.equal(validateFieldValue(F('x', 'string', { pattern: '[' }), 'a'), 'x的校验表达式配置无效');
});

test('守卫编排：同步纯函数首错返回；缺失实现装配期报错；Promise 返回判违规', () => {
  assert.equal(assertGuardMap({ a: () => null }, ['a']), true);
  assert.throws(() => assertGuardMap({}, ['missing']), /缺少守卫实现/);
  const guards = {
    ok: () => null,
    empty: () => '',
    fail: () => '价格不能高于 100',
    falsey: () => false,
    asyncGuard: async () => null,
  };
  const ctx = { action: 'add', input: { price: 200 }, current: null, user: { id: 'u1' } };
  assert.deepEqual(runResourceGuards(guards, ['ok', 'empty', 'ok'], ctx), { ok: true });
  assert.deepEqual(runResourceGuards(guards, ['ok', 'fail', 'falsey'], ctx), { ok: false, guard: 'fail', message: '价格不能高于 100' });
  assert.deepEqual(runResourceGuards(guards, ['falsey'], ctx), { ok: false, guard: 'falsey', message: '业务规则校验未通过' });
  assert.throws(() => runResourceGuards(guards, ['missing'], ctx), /缺少守卫实现/);
  assert.throws(() => runResourceGuards(guards, ['asyncGuard'], ctx), /同步纯函数/);
});
