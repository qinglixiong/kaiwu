/** 写入一致性纯规则：版本号比较写（乐观锁）与 409 冲突错误形状。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ConflictError,
  VERSION_FIELD,
  assertVersion,
  initialVersion,
  isConflict,
  nextVersion,
  versionMatches,
} from '../src/index.mjs';

test('版本规则纯函数', () => {
  assert.equal(VERSION_FIELD, 'version');
  assert.equal(initialVersion(), 1);
  assert.equal(nextVersion(1), 2);
  assert.equal(nextVersion(undefined), 1);
  assert.equal(nextVersion(4.9), 5);
  assert.equal(versionMatches(undefined, 1), true, '未声明版本的行按 1 处理');
  assert.equal(versionMatches(3, 3), true);
  assert.equal(versionMatches(3, 2), false);
  assert.doesNotThrow(() => assertVersion(3, 3));
  assert.throws(() => assertVersion(3, 2), (error) => {
    assert.ok(error instanceof ConflictError);
    assert.equal(error.status, 409);
    assert.equal(error.expected, 2);
    assert.equal(error.actual, 3);
    assert.ok(isConflict(error));
    return true;
  });
  assert.equal(isConflict(new Error('other')), false);
});
