// F07 Clock 契约测试（契约：contracts/D08_port/contracts/clock.md）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SystemClock, FakeClock } from '../src/index.mjs';

const impls = [
  ['SystemClock', () => new SystemClock()],
  ['FakeClock', () => new FakeClock(1_700_000_000_000)],
];

for (const [name, make] of impls) {
  test(`Clock 契约（${name}）：now() 返回 UTC 毫秒整数、无参数、只读`, () => {
    const clock = make();
    assert.equal(typeof clock.now, 'function');
    assert.equal(clock.now.length, 0);
    const t = clock.now();
    assert.equal(typeof t, 'number');
    assert.ok(Number.isInteger(t), 'now() 必须是整数毫秒');
    assert.ok(Number.isFinite(t));
    if (name === 'SystemClock') assert.ok(t > 1_600_000_000_000, '应为 UTC 毫秒时间戳');
  });
}

test('FakeClock：可拨动、可设值，测试完全确定', () => {
  const clock = new FakeClock(1000);
  assert.equal(clock.now(), 1000);
  assert.equal(clock.now(), 1000, '连续读取无副作用');
  assert.equal(clock.advance(500), 1500);
  assert.equal(clock.now(), 1500);
  assert.equal(clock.advance(-200), 1300);
  assert.equal(clock.set(42), 42);
  assert.equal(clock.now(), 42);
  assert.throws(() => clock.advance(1.5), TypeError);
  assert.throws(() => clock.set('1'), TypeError);
  assert.throws(() => new FakeClock(1.2), TypeError);
});

test('SystemClock：读数落在调用前后系统时间之间', () => {
  const clock = new SystemClock();
  const before = Date.now();
  const t = clock.now();
  const after = Date.now();
  assert.ok(t >= before && t <= after);
});