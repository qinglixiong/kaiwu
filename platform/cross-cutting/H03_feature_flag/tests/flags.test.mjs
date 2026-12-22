/** H03 特征开关单测：求值顺序/确定性灰度/边界/刷新保旧。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlagStore, bucketOf } from '../src/index.mjs';

test('unknown 开关兜底 false 且 reason=unknown', () => {
  const s = createFlagStore({});
  assert.deepEqual(s.evaluate('nope'), { value: false, reason: 'unknown' });
});

test('kill-switch 压过一切规则', () => {
  const s = createFlagStore({ f: { default: false, killSwitch: true, rules: [{ attr: 'tier', op: 'eq', value: 'vip' }], rollout: { percent: 100 } } });
  assert.deepEqual(s.evaluate('f', { attrs: { tier: 'vip' } }), { value: false, reason: 'kill' });
});

test('前置开关不满足则回落默认', () => {
  const s = createFlagStore({ base: { default: false }, f: { prereq: 'base', default: false, rollout: { percent: 100 } } });
  assert.equal(s.evaluate('f').reason, 'prereq');
  const s2 = createFlagStore({ base: { default: true }, f: { prereq: 'base', rollout: { percent: 100 } } });
  assert.equal(s2.evaluate('f').reason, 'rollout');
});

test('定向规则 eq/in 命中优先于灰度', () => {
  const s = createFlagStore({ f: { default: false, rules: [{ attr: 'tier', op: 'in', value: ['vip', 'beta'] }], rollout: { percent: 0 } } });
  assert.deepEqual(s.evaluate('f', { attrs: { tier: 'beta' } }), { value: true, reason: 'targeting' });
  assert.equal(s.evaluate('f', { attrs: { tier: 'free' } }).reason, 'rollout-out');
});

test('灰度同一 subject 恒定、percent 边界正确', () => {
  const s = createFlagStore({ f: { rollout: { percent: 30 } } });
  const a = s.evaluate('f', { subjectId: 'u1' });
  for (let i = 0; i < 50; i++) assert.deepEqual(s.evaluate('f', { subjectId: 'u1' }), a);
  const s0 = createFlagStore({ f: { rollout: { percent: 0 } } });
  const s100 = createFlagStore({ f: { rollout: { percent: 100 } } });
  assert.equal(s0.evaluate('f', { subjectId: 'x' }).reason, 'rollout-out');
  assert.equal(s100.evaluate('f', { subjectId: 'x' }).reason, 'rollout');
});

test('灰度分布落在 percent±5%（1 万 subject）', () => {
  const s = createFlagStore({ f: { rollout: { percent: 30 } } });
  let on = 0;
  for (let i = 0; i < 10000; i++) if (s.evaluate('f', { subjectId: `u${i}` }).value) on++;
  assert.ok(Math.abs(on / 10000 - 0.3) < 0.05, `on=${on}`);
});

test('bucketOf 值域 0..9999 且稳定', () => {
  const b = bucketOf('f', 'u9');
  assert.ok(b >= 0 && b < 10000);
  assert.equal(bucketOf('f', 'u9'), b);
});

test('refresh 成功原子换值并通知；失败保旧', async () => {
  let seen = null;
  const s = createFlagStore({ f: { default: false } }, { onChange: (v) => { seen = v; } });
  await s.refresh(async () => ({ f: { default: true } }));
  assert.equal(s.evaluate('f').value, true);
  assert.ok(seen);
  await s.refresh(async () => { throw new Error('net down'); });
  assert.equal(s.evaluate('f').value, true);
});