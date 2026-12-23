/**
 * I07 发布/回滚台账测试：记录登记、验证标记、回滚来源校验、持久化往返。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ReleaseLog, ReleaseLogError } from '../src/release-log.mjs';

function makeFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 's66-releaselog-'));
  return path.join(dir, 'release-log.json');
}

test('登记发布 → 标记验证 → 回滚到上一版，条目追加且不可变', () => {
  const file = makeFile();
  let tick = 0;
  const log = new ReleaseLog({ file, now: () => 1000 + tick++ });

  const v1 = log.recordRelease({ site: 'console', env: 'prod', commit: 'a1', digest: 'digest-1', segments: ['web'] });
  assert.equal(v1.verify, 'unverified');
  log.verifyRelease('console', 'digest-1');
  const v2 = log.recordRelease({ site: 'console', env: 'prod', commit: 'b2', digest: 'digest-2', segments: ['web'] });

  const rollback = log.recordRollback({ site: 'console', reason: 'v2 上线后接口异常', revertTo: 'digest-1' });
  assert.equal(rollback.kind, 'rollback');
  assert.equal(rollback.revertToCommit, 'a1');

  const releases = log.listReleases('console');
  assert.equal(releases.length, 2);
  assert.equal(releases[0].verify, 'verified');
  assert.equal(releases[1].verify, 'unverified');
  assert.equal(log.latestRelease('console').digest, 'digest-2');

  const entries = log.entries();
  assert.equal(entries.length, 3);
  assert.equal(entries.filter((e) => e.kind === 'release').length, 2);
  assert.equal(entries.filter((e) => e.kind === 'rollback').length, 1);
});

test('空台账回滚 / 回滚到未知指纹拒绝', () => {
  const log = new ReleaseLog({ file: makeFile(), now: () => 1 });
  assert.throws(() => log.recordRollback({ site: 'console', reason: 'x', revertTo: 'none' }), ReleaseLogError);

  log.recordRelease({ site: 'console', env: 'prod', commit: 'a1', digest: 'd1' });
  assert.throws(() => log.recordRollback({ site: 'console', reason: 'x', revertTo: 'd-ghost' }), /不在站点/);
});

test('台账落盘后重新打开，记录与验证状态保留', () => {
  const file = makeFile();
  const log = new ReleaseLog({ file, now: () => 5 });
  log.recordRelease({ site: 'console', env: 'prod', commit: 'a1', digest: 'd1' });
  log.verifyRelease('console', 'd1');
  log.recordRollback({ site: 'console', reason: 'hotfix', revertTo: 'd1' });

  const reopened = new ReleaseLog({ file, now: () => 9 });
  assert.equal(reopened.listReleases('console').length, 1);
  assert.equal(reopened.latestRelease('console').verify, 'verified');
  assert.equal(reopened.entries().filter((e) => e.kind === 'rollback').length, 1);
});

test('校验状态非法 / 缺字段拒绝', () => {
  const log = new ReleaseLog({ file: makeFile(), now: () => 1 });
  assert.throws(() => log.recordRelease({ site: 'x', env: 'p', commit: 'a', digest: 'd', verify: 'fresh' }), (e) => e.code === 'RELEASE_VERIFY');
  assert.throws(() => log.recordRelease({ site: '', env: 'p', commit: 'a', digest: 'd' }), (e) => e.code === 'RELEASE_REQUIRED');
});
