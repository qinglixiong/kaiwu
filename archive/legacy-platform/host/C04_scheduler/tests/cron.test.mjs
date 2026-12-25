import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCron, matchesCron } from '../src/cron.mjs';

const TEN_THIRTY = Date.UTC(2026, 11, 23, 10, 30, 0); // 周三 10:30:00 UTC

test('`* * * * *` 任意时刻命中', () => {
  assert.equal(matchesCron('* * * * *', TEN_THIRTY), true);
});

test('指定分钟：只在第 30 分命中', () => {
  assert.equal(matchesCron('30 * * * *', TEN_THIRTY), true);
  assert.equal(matchesCron('15 * * * *', TEN_THIRTY), false);
});

test('小时区间与逗号列表', () => {
  assert.equal(matchesCron('30 9-11 * * *', TEN_THIRTY), true);
  assert.equal(matchesCron('30 8,12 * * *', TEN_THIRTY), false);
  assert.equal(matchesCron('*/15 * * * *', Date.UTC(2026, 11, 23, 10, 45, 0)), true);
});

test('月与周字段命中校验', () => {
  assert.equal(matchesCron('30 10 23 12 *', TEN_THIRTY), true);
  assert.equal(matchesCron('30 10 22 12 *', TEN_THIRTY), false);
  assert.equal(matchesCron('30 10 * * 3', TEN_THIRTY), true); // 2026-12-23 为周三
});

test('非法表达式报错：字段数 / 步长 / 区间 / 越界', () => {
  assert.throws(() => parseCron('* * * *'), /五字段/);
  assert.throws(() => parseCron('*/0 * * * *'), /步长/);
  assert.throws(() => parseCron('30-10 * * * *'), /区间/);
  assert.throws(() => parseCron('60 * * * *'), /越界/);
  assert.throws(() => parseCron('abc * * * *'), /非法/);
});
