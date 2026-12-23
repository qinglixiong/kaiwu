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

test('发布记录带环境配置引用；密钥/内联配置拒绝入库', () => {
  const log = new ReleaseLog({ file: makeFile(), now: () => 1 });
  const r = log.recordRelease({
    site: 'console', env: 'staging', commit: 'a1', digest: 'fp-1', segments: ['web', 'api'],
    envRef: { configRef: 'env/staging.config.json', environment: 'staging' }, artifactFingerprint: 'fp-1',
  });
  assert.equal(r.envRef.configRef, 'env/staging.config.json');
  assert.throws(() => log.recordRelease({ site: 's', env: 'p', commit: 'a', digest: 'd', envRef: { configRef: 'x', password: 'p' } }), (e) => e.code === 'RELEASE_SECRET_FORBIDDEN');
  assert.throws(() => log.recordRelease({ site: 's', env: 'p', commit: 'a', digest: 'd', envRef: { configRef: 'x', apiKey: 'k' } }), ReleaseLogError);
  assert.throws(() => log.recordRelease({ site: 's', env: 'p', commit: 'a', digest: 'd', envRef: { configRef: 'x', values: { DB: 'inline' } } }), (e) => e.code === 'RELEASE_ENV_INLINE');
});

test('晋升复用同一制品指纹与环境引用，不重打包、不换指纹', () => {
  const log = new ReleaseLog({ file: makeFile(), now: () => 7 });
  log.recordRelease({ site: 'console', env: 'staging', commit: 'c1', digest: 'fp-42', segments: [{ id: 'server', contentHash: 'h1' }], envRef: 'env/staging.json' });
  const promoted = log.promoteRelease({ site: 'console', digest: 'fp-42', fromEnv: 'staging', toEnv: 'prod', envRef: { configRef: 'env/prod.json', environment: 'prod' } });
  assert.equal(promoted.env, 'prod');
  assert.equal(promoted.artifactFingerprint, 'fp-42');
  assert.equal(promoted.digest, 'fp-42');
  assert.equal(promoted.commit, 'c1');
  assert.equal(promoted.envRef.configRef, 'env/prod.json');
  assert.equal(promoted.promotedFrom.env, 'staging');
  assert.deepEqual(promoted.segments, [{ id: 'server', contentHash: 'h1' }]);
  assert.throws(() => log.promoteRelease({ site: 'console', digest: 'fp-42', fromEnv: 'staging', toEnv: 'prod', envRef: { configRef: 'env/prod.json', token: 'x' } }), ReleaseLogError);
  assert.throws(() => log.promoteRelease({ site: 'console', digest: 'fp-ghost', fromEnv: 'staging', toEnv: 'prod', envRef: 'env/prod.json' }), (e) => e.code === 'RELEASE_NOT_FOUND');
  assert.throws(() => log.promoteRelease({ site: 'console', digest: 'fp-42', fromEnv: 'staging', toEnv: 'staging', envRef: 'env/prod.json' }), (e) => e.code === 'PROMOTE_SAME_ENV');
});

test('每环境当前生效指针：发布/晋升/回滚更新 (site,env)，历史仍只追加且环境互不影响', () => {
  const log = new ReleaseLog({ file: makeFile(), now: () => 42 });
  assert.equal(log.currentRelease('console', 'prod'), undefined);
  log.recordRelease({ site: 'console', env: 'prod', commit: 'c1', digest: 'fp-1' });
  assert.equal(log.currentRelease('console', 'prod').currentDigest, 'fp-1');

  log.recordRelease({ site: 'console', env: 'prod', commit: 'c2', digest: 'fp-2' });
  assert.equal(log.currentRelease('console', 'prod').currentDigest, 'fp-2');
  assert.equal(log.latestRelease('console').digest, 'fp-2');

  const rb = log.recordRollback({ site: 'console', reason: 'prod 异常', revertTo: 'fp-1', env: 'prod' });
  assert.equal(rb.env, 'prod');
  assert.equal(rb.fromDigest, 'fp-2');
  const prod = log.currentRelease('console', 'prod');
  assert.equal(prod.currentDigest, 'fp-1');
  assert.equal(prod.commit, 'c1');
  assert.equal(prod.rolledBackBy.revertTo, 'fp-1');

  // 独立环境 staging 发布只更新 staging 指针，不影响 prod；随后把 fp-3 晋升到 prod 覆盖回滚指针
  log.recordRelease({ site: 'console', env: 'staging', commit: 'c3', digest: 'fp-3', envRef: 'env/staging.json' });
  assert.equal(log.currentRelease('console', 'staging').currentDigest, 'fp-3');
  assert.equal(log.currentRelease('console', 'prod').currentDigest, 'fp-1');
  log.promoteRelease({ site: 'console', digest: 'fp-3', fromEnv: 'staging', toEnv: 'prod', envRef: 'env/prod.json' });
  assert.equal(log.currentRelease('console', 'prod').currentDigest, 'fp-3');
  assert.equal(log.currentRelease('console', 'prod').rolledBackBy, null);
  assert.equal(log.currentRelease('console', 'staging').currentDigest, 'fp-3');

  // 回滚不删除/不改写历史：release + rollback 条目全部保留
  const entries = log.entries();
  assert.equal(entries.filter((e) => e.kind === 'rollback').length, 1);
  assert.equal(entries.filter((e) => e.kind === 'release').length, 4);
  // 回滚目标必须在目标环境存在发布记录（fp-1 只在 prod 发布过，不能作为 staging 回滚目标）
  assert.throws(() => log.recordRollback({ site: 'console', reason: 'x', revertTo: 'fp-1', env: 'staging' }), (e) => e.code === 'RELEASE_LOG_UNKNOWN_REVERT');
});
