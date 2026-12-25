/** H08 隐私单测：四策略/通配/同意门/最小化/审计。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { redact, createConsentGate, minimize, maskMiddle } from '../src/index.mjs';

test('mask：手机中段掩码、邮箱保留首字符与域', () => {
  const out = redact({ phone: '13812345678', email: 'alice@example.com' }, [
    { path: 'phone', strategy: 'mask' },
    { path: 'email', strategy: 'mask' },
  ]);
  assert.equal(out.phone, '138****5678');
  assert.equal(out.email, 'a***@example.com');
});

test('hash 稳定且不可反推；drop 删除；tokenize 同值同令牌', () => {
  const src = { a: 'secret', b: 'secret', c: 'other', d: 'x' };
  const out = redact(src, [
    { path: 'a', strategy: 'hash' },
    { path: 'b', strategy: 'hash' },
    { path: 'c', strategy: 'tokenize' },
    { path: 'd', strategy: 'drop' },
  ]);
  assert.equal(out.a, out.b);
  assert.equal(out.a.length, 16);
  assert.ok(!('d' in out));
  const out2 = redact({ c: 'other' }, [{ path: 'c', strategy: 'tokenize' }]);
  assert.equal(out2.c, out.c);
  assert.equal(src.a, 'secret', '原对象不被修改');
});

test('通配路径命中数组所有元素', () => {
  const out = redact({ users: [{ id: 'u1', phone: '13812345678' }, { id: 'u2', phone: '13987654321' }] }, [
    { path: 'users[*].phone', strategy: 'mask' },
  ]);
  assert.equal(out.users[0].phone, '138****5678');
  assert.equal(out.users[1].phone, '139****4321');
  assert.equal(out.users[0].id, 'u1');
});

test('短串全掩、空值跳过、缺路径不抛错', () => {
  assert.equal(maskMiddle('ab', 3, 4), '**');
  const out = redact({ a: null, b: 'x' }, [{ path: 'a', strategy: 'mask' }, { path: 'nope.deep', strategy: 'mask' }]);
  assert.equal(out.a, null);
  assert.equal(out.b, 'x');
});

test('目的同意门：未同意抛错点名，同意记审计', () => {
  const gate = createConsentGate({ consents: { analytics: true } });
  assert.throws(() => gate.allow('ads', ['phone']), /purpose denied: ads/);
  assert.ok(gate.allow('analytics', ['city']));
  assert.equal(gate.audit.length, 1);
  assert.deepEqual(gate.audit[0].fields, ['city']);
});

test('最小化只保留允许字段', () => {
  const out = minimize({ id: 'u1', phone: '138', city: '遵义' }, ['id', 'city']);
  assert.deepEqual(out, { id: 'u1', city: '遵义' });
});