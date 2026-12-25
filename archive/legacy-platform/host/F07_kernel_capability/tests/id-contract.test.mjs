// F07 Id 契约测试（契约：contracts/D08_port/contracts/id.md）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UuidGenerator, UlidGenerator, FakeIdGenerator, FakeClock, FakeRandom, SecureRandom } from '../src/index.mjs';

const generators = [
  ['UuidGenerator', () => new UuidGenerator()],
  ['UlidGenerator', () => new UlidGenerator({ clock: new FakeClock(1_700_000_000_000), random: new SecureRandom() })],
  ['FakeIdGenerator', () => new FakeIdGenerator()],
];

for (const [name, make] of generators) {
  test(`Id 契约（${name}）：newId() 返回非空字符串且批量不重复`, () => {
    const gen = make();
    assert.equal(typeof gen.newId, 'function');
    assert.equal(gen.newId.length, 0);
    const seen = new Set();
    for (let i = 0; i < 2000; i++) {
      const id = gen.newId();
      assert.equal(typeof id, 'string');
      assert.ok(id.length > 0);
      assert.ok(!seen.has(id), `${name} 出现重复 ID`);
      seen.add(id);
    }
  });
}

test('UuidGenerator：符合 UUID v4 形状', () => {
  const gen = new UuidGenerator();
  const re = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  for (let i = 0; i < 50; i++) assert.match(gen.newId(), re);
});

test('UlidGenerator：26 字符 Crockford Base32、时间有序、同毫秒单调', () => {
  const clock = new FakeClock(1_700_000_000_000);
  const gen = new UlidGenerator({ clock, random: new SecureRandom() });
  const re = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
  const a = gen.newId();
  assert.match(a, re);
  assert.equal(a.length, 26);
  const ids = [a];
  for (let i = 0; i < 20; i++) ids.push(gen.newId()); // 同毫秒单调
  for (let i = 1; i < ids.length; i++) assert.ok(ids[i] > ids[i - 1], '同毫秒 ULID 必须严格递增');
  clock.advance(1000);
  const later = gen.newId();
  assert.ok(later > ids[ids.length - 1], '时间前进后 ULID 必须更大');
  clock.set(0);
  assert.match(gen.newId(), re);
});

test('UlidGenerator：可注入假随机，输出确定', () => {
  const opts = { clock: new FakeClock(1_700_000_000_000), random: new FakeRandom(7) };
  assert.equal(new UlidGenerator(opts).newId(), new UlidGenerator({ clock: new FakeClock(1_700_000_000_000), random: new FakeRandom(7) }).newId());
  assert.throws(() => new UlidGenerator({ clock: { now: () => -1 } }).newId(), /48bit/);
});