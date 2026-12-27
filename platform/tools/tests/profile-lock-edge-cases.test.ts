/**
 * Profile Lock 边界补充：严格 SemVer 与「版本变化 / 语义变化 / 身份变化」的完整组合。
 *
 * 这些场景在原 PR1 的纯函数测试里没有单列，但它们决定了 Lock 在后续 PR2/PR3
 * 引入更多版本与资源契约后是否还守得住。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  PROFILE_LOCK_SCHEMA,
  ProfileLockError,
  checkProfileLock,
  compareSemver,
  computeSemanticDigest,
  nextProfileLock,
  parseProfileLock,
} from '../profile-lock.ts';
import { SEMVER_PATTERN, ProfileError, loadProfileDefinitions, type ProfileDefinition } from '../profile-registry.ts';
import { createSandbox, profileDocument, removeProfile, writeProfile } from './profile-lock-sandbox.ts';

function definitionsOf(sandbox: { root: string; profilesRoot: string }): readonly ProfileDefinition[] {
  return loadProfileDefinitions({ repoRoot: sandbox.root, profilesRoot: sandbox.profilesRoot });
}

function only(documents: readonly ProfileDefinition[]): ProfileDefinition {
  const first = documents[0];
  assert.ok(first !== undefined && documents.length === 1, `期望恰好 1 个 Profile，实际 ${documents.length}`);
  return first;
}

const NON_STRICT_VERSIONS = ['01.0.0', '1.01.0', '1.0.01'] as const;

test('严格 SemVer：前导零版本一律非法（正则与注册表一致）', () => {
  for (const version of NON_STRICT_VERSIONS) {
    assert.equal(SEMVER_PATTERN.test(version), false, `${version} 不应通过严格 SemVer 校验`);
    assert.equal(SEMVER_PATTERN.test(version.replace(/0(?=\d)/, '')), true, '去掉前导零后应合法');
  }
  assert.equal(SEMVER_PATTERN.test('0.0.0'), true, '0.0.0 是合法版本');
  assert.equal(SEMVER_PATTERN.test('10.20.30'), true, '多位数段合法');
  assert.equal(SEMVER_PATTERN.test('1.0.0-beta'), false, '预发布段不在本契约范围');
});

test('注册表拒绝前导零 version 与 templateVersion，错误信息指出具体文件', () => {
  for (const version of NON_STRICT_VERSIONS) {
    const sandbox = createSandbox({ demo: { version } });
    try {
      assert.throws(
        () => definitionsOf(sandbox),
        (error: unknown) => {
          assert.ok(error instanceof ProfileError);
          assert.match(error.message, /version 必须是严格 SemVer/);
          assert.match(error.message, /profile\.json/);
          return true;
        },
      );
    } finally {
      sandbox.dispose();
    }
  }
  const templateSandbox = createSandbox({ demo: { templateVersion: '1.01.0' } });
  try {
    assert.throws(() => definitionsOf(templateSandbox), /templateVersion 必须是严格 SemVer/);
  } finally {
    templateSandbox.dispose();
  }
});

test('Lock 文档拒绝前导零版本', () => {
  for (const version of NON_STRICT_VERSIONS) {
    const text = JSON.stringify({
      schema: PROFILE_LOCK_SCHEMA,
      profiles: { demo: { version, semanticDigest: 'a'.repeat(64) } },
    });
    assert.throws(() => parseProfileLock(text, 'lock'), /必须是严格 SemVer/);
  }
});

test('compareSemver 只接受已通过严格校验的版本，非法输入抛错而不是当成 0', () => {
  for (const bad of [...NON_STRICT_VERSIONS, '1.0', 'v1.0.0', '1.0.0.0']) {
    assert.throws(() => compareSemver(bad, '1.0.0'), (error: unknown) => {
      assert.ok(error instanceof ProfileLockError);
      assert.match(error.message, /非法 SemVer/);
      return true;
    });
  }
  assert.equal(compareSemver('0.0.0', '0.0.1'), -1);
  assert.equal(compareSemver('10.0.0', '9.99.99'), 1);
});

test('SemVer 段用 BigInt 精确比较：超过 2^53 的版本号不会被 Number 折叠成相等', () => {
  // 9007199254740992 = 2^53；与 9007199254740993 在 Number 下相等，是精度陷阱的最小样本
  assert.equal(compareSemver('9007199254740993.0.0', '9007199254740992.0.0'), 1, '更大的一段必须判为更大');
  assert.equal(compareSemver('9007199254740992.0.0', '9007199254740993.0.0'), -1, '回退必须被识别');
  assert.notEqual(compareSemver('9007199254740992.0.0', '9007199254740993.0.0'), 0, '绝不能判成相等');
  assert.equal(compareSemver('9007199254740993.0.0', '9007199254740993.0.0'), 0, '同版本必须判为相等');
  // 反向比较符号必须相反
  assert.equal(
    Math.sign(compareSemver('9007199254740993.0.0', '9007199254740992.0.0')),
    -Math.sign(compareSemver('9007199254740992.0.0', '9007199254740993.0.0')),
  );
  // 次版本段、补丁段同样精确
  assert.equal(compareSemver('1.9007199254740993.0', '1.9007199254740992.0'), 1);
  assert.equal(compareSemver('1.0.9007199254740992', '1.0.9007199254740993'), -1);
  // BigInt 无上限：远超 2^64 的段也能正确比较
  assert.equal(compareSemver('123456789012345678901234567890.0.0', '123456789012345678901234567889.0.0'), 1);
});

test('版本门禁在超大版本号上仍拒绝回退（端到端，防 Number 精度绕过）', () => {
  const sandbox = createSandbox({ demo: { version: '9007199254740993.0.0' } });
  try {
    const lock = nextProfileLock(definitionsOf(sandbox));
    // 这两个版本在 Number 下相等；BigInt 下才是回退
    writeProfile(sandbox, 'demo', { version: '9007199254740992.0.0' });
    const issues = checkProfileLock(definitionsOf(sandbox), lock);
    assert.equal(issues.length, 1, '必须报出版本回退，而不是「无变化」');
    assert.match(issues[0]?.reason ?? '', /版本回退：9007199254740993\.0\.0 → 9007199254740992\.0\.0/);
    assert.throws(() => nextProfileLock(definitionsOf(sandbox), lock), /版本回退/);
  } finally {
    sandbox.dispose();
  }
});

test('语义不变但版本升级：Lock 必须要求刷新，--update 允许记录新版本', () => {
  const sandbox = createSandbox({ demo: {} });
  try {
    const lock = nextProfileLock(definitionsOf(sandbox));
    const oldDigest = computeSemanticDigest(only(definitionsOf(sandbox)));

    writeProfile(sandbox, 'demo', { version: '1.0.1' }); // 只动版本，不动语义
    const [issue, ...rest] = checkProfileLock(definitionsOf(sandbox), lock);
    assert.equal(rest.length, 0);
    assert.ok(issue !== undefined);
    assert.match(issue.reason, /版本已提升 1\.0\.0 → 1\.0\.1，Lock 未刷新/);

    const updated = nextProfileLock(definitionsOf(sandbox), lock);
    const entry = updated.profiles.demo;
    assert.ok(entry !== undefined);
    assert.equal(entry.version, '1.0.1');
    assert.equal(entry.semanticDigest, oldDigest, '语义未变，摘要必须保持不变');
    assert.deepEqual(checkProfileLock(definitionsOf(sandbox), updated), []);
  } finally {
    sandbox.dispose();
  }
});

test('Profile ID 改名但旧 ID 未 prune：check 同时报孤儿与新增，--update 拒绝', () => {
  const sandbox = createSandbox({ alpha: {} });
  try {
    const lock = nextProfileLock(definitionsOf(sandbox));
    removeProfile(sandbox, 'alpha');
    writeProfile(sandbox, 'beta');

    const issues = checkProfileLock(definitionsOf(sandbox), lock);
    assert.equal(issues.length, 2, '孤儿与新增必须各自成条，不能合并成一条');
    assert.match(issues.map((issue) => `${issue.id}:${issue.reason}`).join('\n'), /alpha:锁定的 Profile 已不存在/);
    assert.match(issues.map((issue) => `${issue.id}:${issue.reason}`).join('\n'), /beta:新增 Profile 未纳入 Lock/);

    assert.throws(() => nextProfileLock(definitionsOf(sandbox), lock), /身份删除\/迁移须显式 run --prune alpha/);
  } finally {
    sandbox.dispose();
  }
});

test('Lock 文件中出现未定义字段的 Profile 条目：解析拒绝，不静默忽略', () => {
  const sandbox = createSandbox({ demo: {} });
  try {
    nextProfileLock(definitionsOf(sandbox)); // 确认定义可加载
    const text = JSON.stringify({
      schema: PROFILE_LOCK_SCHEMA,
      profiles: { demo: { version: '1.0.0', semanticDigest: 'a'.repeat(64), extra: true } },
    });
    assert.throws(() => parseProfileLock(text, 'lock'), /profiles\.demo 存在未定义字段：extra/);
  } finally {
    sandbox.dispose();
  }
});

test('Lock 摘要必须与 Profile 实际语义对齐：手工改摘要会被 --check 判为漂移', () => {
  const sandbox = createSandbox({ demo: {} });
  try {
    const lock = nextProfileLock(definitionsOf(sandbox));
    const tampered = {
      schema: PROFILE_LOCK_SCHEMA,
      profiles: { demo: { version: '1.0.0', semanticDigest: 'b'.repeat(64) } },
    };
    writeFileSync(path.join(sandbox.profilesRoot, 'profile.lock.json'), JSON.stringify(tampered), 'utf8');
    const issues = checkProfileLock(definitionsOf(sandbox), parseProfileLock(JSON.stringify(tampered), 'lock'));
    assert.equal(issues.length, 1);
    assert.match(issues[0]?.reason ?? '', /语义已变化但 version 未升级/);
    assert.notEqual(lock.profiles.demo?.semanticDigest, 'b'.repeat(64), '真实摘要不应等于伪造值');
  } finally {
    sandbox.dispose();
  }
});

test('profileDocument 辅助函数与真实 Schema 一致（沙箱不会伪造出注册表不认的定义）', () => {
  const sandbox = createSandbox({ demo: profileDocument('demo') });
  try {
    const [definition] = definitionsOf(sandbox);
    assert.equal(definition?.id, 'demo');
    assert.equal(definition?.version, '1.0.0');
    assert.equal(definition?.templateRoot, 'templates/demo');
  } finally {
    sandbox.dispose();
  }
});
