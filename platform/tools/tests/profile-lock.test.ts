/**
 * Profile Lock 门禁：Scaffold Profile 语义变化必须升级 version。
 *
 * 覆盖两道门：
 * - 快照门：真实仓库的 profile.lock.json 必须与 8 份 profile.json 一致；
 * - 版本门：--update（nextProfileLock）拒绝「语义变了但版本没升」「版本回退」，身份删除必须显式 --prune。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  PROFILE_LOCK_SCHEMA,
  ProfileLockError,
  checkProfileLock,
  compareSemver,
  computeSemanticDigest,
  nextProfileLock,
  parseProfileLock,
  pruneProfileLock,
  readProfileLock,
  serializeProfileLock,
  type ProfileLock,
} from '../profile-lock.ts';
import { PROFILE_SCHEMA, loadProfileDefinitions, type ProfileDefinition } from '../profile-registry.ts';

const TEMPLATE_ROOT = 'templates/demo';
const TEMPLATE_FILE = `${TEMPLATE_ROOT}/kaiwu.project.json.tpl`;

function documentFor(id: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema: PROFILE_SCHEMA,
    id,
    version: '1.0.0',
    templateId: id,
    templateVersion: '1.0.0',
    templateRoot: TEMPLATE_ROOT,
    kinds: [id],
    includeGate: true,
    projectKind: 'application',
    ...overrides,
  };
}

async function withRepo(
  documents: Record<string, Record<string, unknown>>,
  fn: (repoRoot: string) => Promise<void>,
): Promise<void> {
  const repoRoot = await mkdtemp(path.join(tmpdir(), 'kaiwu-profile-lock-'));
  try {
    await mkdir(path.join(repoRoot, TEMPLATE_ROOT), { recursive: true });
    await writeFile(path.join(repoRoot, TEMPLATE_FILE), '{}\n', 'utf8');
    const profilesRoot = path.join(repoRoot, 'platform', 'scaffold-profiles');
    for (const [id, doc] of Object.entries(documents)) {
      await mkdir(path.join(profilesRoot, id), { recursive: true });
      await writeFile(path.join(profilesRoot, id, 'profile.json'), `${JSON.stringify(doc, null, 2)}\n`, 'utf8');
    }
    await fn(repoRoot);
  } finally {
    await rm(repoRoot, { recursive: true, force: true });
  }
}

function definitionsOf(repoRoot: string): readonly ProfileDefinition[] {
  return loadProfileDefinitions({
    repoRoot,
    profilesRoot: path.join(repoRoot, 'platform', 'scaffold-profiles'),
  });
}

function lockFromLockFile(): ProfileLock {
  return readProfileLock();
}

/** noUncheckedIndexedAccess 下的显式取值：断言存在后返回，避免测试里散落非空断言。 */
function entryOf(lock: ProfileLock, id: string) {
  const entry = lock.profiles[id];
  assert.ok(entry !== undefined, `Lock 缺少条目：${id}`);
  return entry;
}

function single<T>(items: readonly T[], label: string): T {
  const first = items[0];
  assert.ok(first !== undefined && items.length === 1, `${label}：期望恰好 1 项，实际 ${items.length}`);
  return first;
}

test('真实仓库：8 份 Profile 的 Lock 与当前语义完全一致', () => {
  const definitions = loadProfileDefinitions();
  assert.equal(definitions.length, 8, 'Scaffold Profile 基线是 8 个');
  const lock = lockFromLockFile();
  assert.deepEqual(Object.keys(lock.profiles).sort(), definitions.map((definition) => definition.id).sort());
  assert.deepEqual(checkProfileLock(definitions, lock), [], '真实仓库不得出现任何 Lock 漂移');
  for (const definition of definitions) {
    assert.match(definition.version, /^\d+\.\d+\.\d+$/, `${definition.id} 必须有合法 SemVer version`);
    const entry = entryOf(lock, definition.id);
    assert.equal(entry.version, definition.version);
    assert.equal(entry.semanticDigest, computeSemanticDigest(definition));
  }
});

test('语义摘要稳定且只覆盖语义字段：改 templateVersion 不触发 Scaffold Profile 语义升级', async () => {
  // kinds 是集合语义：顺序不同不算变化
  await withRepo({ demo: documentFor('demo', { kinds: ['zzz', 'aaa'] }) }, async (repoOrderA) => {
    await withRepo({ demo: documentFor('demo', { kinds: ['aaa', 'zzz'] }) }, async (repoOrderB) => {
      assert.equal(
        computeSemanticDigest(single(definitionsOf(repoOrderA), 'A 定义')),
        computeSemanticDigest(single(definitionsOf(repoOrderB), 'B 定义')),
        'kinds 顺序不得影响语义摘要',
      );
    });
  });

  await withRepo({ demo: documentFor('demo') }, async (repoRoot) => {
    const base = single(definitionsOf(repoRoot), 'demo 定义');
    const baseDigest = computeSemanticDigest(base);
    const lock = nextProfileLock([base]);

    await writeFile(
      path.join(repoRoot, 'platform', 'scaffold-profiles', 'demo', 'profile.json'),
      `${JSON.stringify(documentFor('demo', { templateVersion: '2.3.4' }), null, 2)}\n`,
      'utf8',
    );
    const templateOnly = single(definitionsOf(repoRoot), 'demo 定义');
    assert.equal(templateOnly.templateVersion, '2.3.4');
    assert.equal(computeSemanticDigest(templateOnly), baseDigest, 'templateVersion 不参与 Scaffold Profile 语义摘要');
    assert.deepEqual(checkProfileLock([templateOnly], lock), [], '只改模板内容不触发版本门');
    assert.doesNotThrow(() => nextProfileLock([templateOnly], lock));
  });
});

test('语义变化但 version 不变：快照门报错，--update 必须拒绝', async () => {
  await withRepo({ demo: documentFor('demo') }, async (repoRoot) => {
    const base = definitionsOf(repoRoot);
    const lock = nextProfileLock(base);
    await writeFile(
      path.join(repoRoot, 'platform', 'scaffold-profiles', 'demo', 'profile.json'),
      `${JSON.stringify(documentFor('demo', { includeGate: false }), null, 2)}\n`,
      'utf8',
    );
    const changed = definitionsOf(repoRoot);
    const issue = single(checkProfileLock(changed, lock), '语义变化诊断');
    assert.match(issue.reason, /语义已变化但 version 未升级/);
    assert.throws(() => nextProfileLock(changed, lock), (error: unknown) => {
      assert.ok(error instanceof ProfileLockError);
      assert.match(error.message, /语义已变化但 version 未提升/);
      return true;
    });
  });
});

test('语义变化 + version 升级：--update 允许，摘要确实变化', async () => {
  await withRepo({ demo: documentFor('demo') }, async (repoRoot) => {
    const lock = nextProfileLock(definitionsOf(repoRoot));
    await writeFile(
      path.join(repoRoot, 'platform', 'scaffold-profiles', 'demo', 'profile.json'),
      `${JSON.stringify(documentFor('demo', { includeGate: false, version: '1.1.0' }), null, 2)}\n`,
      'utf8',
    );
    const changed = definitionsOf(repoRoot);
    const changedDefinition = single(changed, 'demo 定义');
    assert.notEqual(computeSemanticDigest(changedDefinition), entryOf(lock, 'demo').semanticDigest);
    assert.deepEqual(checkProfileLock(changed, lock), [
      { id: 'demo', reason: '语义已变化，version 已升级 1.0.0 → 1.1.0，Lock 未刷新（run --update）' },
    ]);
    const updated = nextProfileLock(changed, lock);
    const entry = entryOf(updated, 'demo');
    assert.equal(entry.version, '1.1.0');
    assert.equal(entry.semanticDigest, computeSemanticDigest(changedDefinition));
    assert.deepEqual(checkProfileLock(changed, updated), []);
  });
});

test('版本只允许前进：回退在快照门与版本门都失败', async () => {
  await withRepo({ demo: documentFor('demo', { version: '1.2.0' }) }, async (repoRoot) => {
    const lock = nextProfileLock(definitionsOf(repoRoot));
    await writeFile(
      path.join(repoRoot, 'platform', 'scaffold-profiles', 'demo', 'profile.json'),
      `${JSON.stringify(documentFor('demo', { version: '1.1.0' }), null, 2)}\n`,
      'utf8',
    );
    const regressed = definitionsOf(repoRoot);
    assert.match(single(checkProfileLock(regressed, lock), '回退诊断').reason, /版本回退/);
    assert.throws(() => nextProfileLock(regressed, lock), /版本回退/);
  });
});

test('身份删除必须显式 --prune：--update 不得静默丢弃旧条目', async () => {
  await withRepo({ old: documentFor('old') }, async (repoRoot) => {
    const original = definitionsOf(repoRoot);
    const previous = nextProfileLock(original);
    // 身份迁移：目录改名 old → next
    await rm(path.join(repoRoot, 'platform', 'scaffold-profiles', 'old'), { recursive: true });
    await mkdir(path.join(repoRoot, 'platform', 'scaffold-profiles', 'next'), { recursive: true });
    await writeFile(
      path.join(repoRoot, 'platform', 'scaffold-profiles', 'next', 'profile.json'),
      `${JSON.stringify(documentFor('next'), null, 2)}\n`,
      'utf8',
    );
    const migrated = definitionsOf(repoRoot);
    assert.throws(() => nextProfileLock(migrated, previous), /身份删除\/迁移须显式 run --prune old/);

    assert.throws(() => pruneProfileLock(original, previous, ['old']), /仍是有效 Profile/);
    assert.throws(() => pruneProfileLock(migrated, previous, ['next']), /不在 Lock 中/);
    const { lock: pruned, removed } = pruneProfileLock(migrated, previous, ['old']);
    assert.deepEqual(removed, ['old']);
    assert.deepEqual(Object.keys(pruned.profiles), []);
    const rebuilt = nextProfileLock(migrated, pruned);
    assert.deepEqual(Object.keys(rebuilt.profiles), ['next']);
  });
});

test('新增 Profile 未锁定：快照门报错，--update 允许新增', async () => {
  await withRepo({ alpha: documentFor('alpha') }, async (repoRoot) => {
    const lock = nextProfileLock(definitionsOf(repoRoot));
    await mkdir(path.join(repoRoot, 'platform', 'scaffold-profiles', 'beta'), { recursive: true });
    await writeFile(
      path.join(repoRoot, 'platform', 'scaffold-profiles', 'beta', 'profile.json'),
      `${JSON.stringify(documentFor('beta'), null, 2)}\n`,
      'utf8',
    );
    const grown = definitionsOf(repoRoot);
    const issue = single(checkProfileLock(grown, lock), '新增诊断');
    assert.match(issue.reason, /新增 Profile 未纳入 Lock/);
    const updated = nextProfileLock(grown, lock);
    assert.deepEqual(Object.keys(updated.profiles), ['alpha', 'beta']);
  });
});

test('Lock 文档格式封闭：未知字段、非 SemVer、非法摘要一律拒绝', () => {
  const good = JSON.stringify({ schema: PROFILE_LOCK_SCHEMA, profiles: {} });
  assert.equal(parseProfileLock(good, 'lock').schema, PROFILE_LOCK_SCHEMA);
  const cases: readonly [string, RegExp][] = [
    [JSON.stringify({ schema: 'kaiwu.profile-lock/2', profiles: {} }), /schema 必须是 kaiwu\.profile-lock\/1/],
    [JSON.stringify({ schema: PROFILE_LOCK_SCHEMA, profiles: {}, extra: 1 }), /未定义字段：extra/],
    [
      JSON.stringify({ schema: PROFILE_LOCK_SCHEMA, profiles: { demo: { version: '1.0', semanticDigest: 'a'.repeat(64) } } }),
      /version 必须是严格 SemVer/,
    ],
    [
      JSON.stringify({ schema: PROFILE_LOCK_SCHEMA, profiles: { demo: { version: '1.0.0', semanticDigest: 'ABC' } } }),
      /semanticDigest 必须是 64 位小写十六进制/,
    ],
    [
      JSON.stringify({ schema: PROFILE_LOCK_SCHEMA, profiles: { 'Bad Id': { version: '1.0.0', semanticDigest: 'a'.repeat(64) } } }),
      /非法 Profile id/,
    ],
  ];
  for (const [text, expected] of cases) {
    assert.throws(() => parseProfileLock(text, 'lock'), expected);
  }
});

test('序列化稳定：profiles 按 id 排序，格式可重复生成', async () => {
  await withRepo({ zeta: documentFor('zeta'), alpha: documentFor('alpha') }, async (repoRoot) => {
    const lock = nextProfileLock(definitionsOf(repoRoot));
    const text = serializeProfileLock(lock);
    assert.deepEqual(Object.keys(JSON.parse(text).profiles), ['alpha', 'zeta']);
    assert.equal(serializeProfileLock(parseProfileLock(text, 'lock')), text);
    assert.match(text, /\n$/, 'Lock 文件以单个换行结尾');
  });
});

test('SemVer 比较按数值而非字典序', () => {
  assert.equal(compareSemver('1.10.0', '1.9.0'), 1);
  assert.equal(compareSemver('1.0.0', '1.0.0'), 0);
  assert.equal(compareSemver('0.9.9', '1.0.0'), -1);
});
