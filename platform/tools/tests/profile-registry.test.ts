/**
 * Profile 数据完整性门禁：Profile 的唯一事实源是 platform/scaffold-profiles/<id>/profile.json。
 * 这里只验证"加载器能正确读、能明确拒绝坏数据"，内容基线由生成产物回归测试负责。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PROFILE_SCHEMA,
  ProfileError,
  loadProfileDefinitions,
  profileKinds,
  profileRegistry,
  resolveProfileByKind,
} from '../profile-registry.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const generatorSource = path.join(here, '..', 'create-product.ts');
const baselineFixture = JSON.parse(
  await readFile(path.join(here, 'fixtures', 'profile-baseline.json'), 'utf8'),
) as Record<string, unknown>;

const validDocument = (id: string): Record<string, unknown> => ({
  schema: PROFILE_SCHEMA,
  id,
  version: '1.0.0',
  templateId: id,
  templateVersion: '1.0.0',
  templateRoot: 'templates/profiles/static-site',
  kinds: [id],
  includeGate: true,
  projectKind: 'application',
});

interface BrokenCase {
  readonly name: string;
  readonly document: (id: string) => unknown;
  readonly expected: RegExp;
}

const BROKEN_CASES: readonly BrokenCase[] = [
  { name: 'schema 版本不认识', document: (id) => ({ ...validDocument(id), schema: 'kaiwu.profile/9' }), expected: /schema 必须是 kaiwu\.profile\/2/ },
  { name: '缺字段', document: (id) => { const doc = validDocument(id); delete doc.includeGate; return doc; }, expected: /缺少字段：includeGate/ },
  { name: '未定义字段', document: (id) => ({ ...validDocument(id), capabilities: [] }), expected: /存在未定义字段：capabilities/ },
  { name: '字段类型错误', document: (id) => ({ ...validDocument(id), includeGate: 'yes' }), expected: /includeGate 必须是布尔值/ },
  { name: 'kinds 空数组', document: (id) => ({ ...validDocument(id), kinds: [] }), expected: /kinds 必须是非空数组/ },
  { name: 'kinds 元素非法', document: (id) => ({ ...validDocument(id), kinds: ['Bad Kind'] }), expected: /kinds 元素必须是 kebab-case/ },
  { name: 'projectKind 非法', document: (id) => ({ ...validDocument(id), projectKind: 'platform' }), expected: /projectKind 必须是/ },
  { name: 'templateVersion 非 x.y.z', document: (id) => ({ ...validDocument(id), templateVersion: '1.0' }), expected: /templateVersion 必须是严格 SemVer/ },
  { name: 'version 缺失', document: (id) => { const doc = validDocument(id); delete doc.version; return doc; }, expected: /缺少字段：version/ },
  { name: 'version 非 SemVer', document: (id) => ({ ...validDocument(id), version: 'v1.0.0' }), expected: /version 必须是严格 SemVer/ },
  { name: 'templateRoot 指出仓库', document: (id) => ({ ...validDocument(id), templateRoot: '../outside' }), expected: /templateRoot 越出仓库根|模板目录不存在/ },
  { name: 'templateRoot 不存在', document: (id) => ({ ...validDocument(id), templateRoot: 'templates/profiles/no-such-profile' }), expected: /模板目录不存在/ },
];

async function withProfilesRoot(
  documents: Record<string, string>,
  fn: (root: string, repoRoot: string) => Promise<void>,
): Promise<void> {
  const sandbox = await mkdtemp(path.join(tmpdir(), 'kaiwu-profiles-'));
  const repoRoot = path.join(sandbox, 'repo');
  const profilesRoot = path.join(repoRoot, 'profiles');
  try {
    await mkdir(profilesRoot, { recursive: true });
    // 沙箱内提供 validDocument 引用的最小模板骨架，避免无关分支抢先报错。
    const templateDir = path.join(repoRoot, 'templates', 'profiles', 'static-site');
    await mkdir(templateDir, { recursive: true });
    await writeFile(path.join(templateDir, 'kaiwu.project.json.tpl'), '{}\n', 'utf8');
    for (const [dir, text] of Object.entries(documents)) {
      await mkdir(path.join(profilesRoot, dir), { recursive: true });
      await writeFile(path.join(profilesRoot, dir, 'profile.json'), text, 'utf8');
    }
    await fn(profilesRoot, repoRoot);
  } finally {
    await rm(sandbox, { recursive: true, force: true });
  }
}

test('默认注册表加载全部 Profile：id 与目录名一致、kind 唯一、模板引用真实存在', async () => {
  const definitions = loadProfileDefinitions();
  assert.ok(definitions.length >= 8, `期望至少 8 个 Profile，实际 ${definitions.length}`);
  assert.deepEqual(
    definitions.map((definition) => definition.id),
    [...definitions.map((definition) => definition.id)].sort(),
    'Profile 必须按 id 排序加载，保证顺序稳定',
  );
  const ids = new Set<string>();
  const kinds = new Set<string>();
  for (const definition of definitions) {
    assert.equal(ids.has(definition.id), false, `Profile id 重复：${definition.id}`);
    ids.add(definition.id);
    assert.equal(definition.kinds.length > 0, true);
    for (const kind of definition.kinds) {
      assert.equal(kinds.has(kind), false, `kind 重复声明：${kind}`);
      kinds.add(kind);
    }
    assert.equal(path.isAbsolute(definition.templateRoot), false, 'templateRoot 必须是仓库内相对路径');
  }
  // 注册表 kind 覆盖与验收基线一致：新增/删除 Profile 必须显式更新基线。
  assert.deepEqual([...kinds].sort(), Object.keys(baselineFixture).sort());
  assert.deepEqual(profileKinds(), Object.keys(baselineFixture).sort());
});

test('一个模板目录可以服务多个 Profile，身份由 profile.json 而非目录决定', () => {
  const registry = profileRegistry();
  const cli = resolveProfileByKind('cli');
  const library = resolveProfileByKind('library');
  assert.equal(cli.root, library.root, 'cli 与 library 共享同一模板目录');
  assert.notEqual(cli.templateId, library.templateId, '但模板身份与项目 kind 各自独立');
  assert.equal(registry.kindToProfile.cli, 'cli');
  assert.equal(registry.kindToProfile.library, 'library');
});

test('引用不存在的 Profile 时给出可定位错误', () => {
  assert.throws(() => resolveProfileByKind('no-such-kind'), (error: unknown) => {
    assert.ok(error instanceof ProfileError);
    assert.match(error.message, /未找到模板 profile：no-such-kind/);
    return true;
  });
});

for (const broken of BROKEN_CASES) {
  test(`拒绝无效 Profile 定义：${broken.name}`, async () => {
    await withProfilesRoot({ demo: JSON.stringify(broken.document('demo')) }, async (profilesRoot, repoRoot) => {
      assert.throws(
        () => loadProfileDefinitions({ profilesRoot, repoRoot }),
        (error: unknown) => {
          assert.ok(error instanceof ProfileError, `应抛出 ProfileError，实际 ${String(error)}`);
          assert.match(error.message, broken.expected);
          assert.match(error.message, /profile\.json/, '错误信息必须指出具体文件');
          return true;
        },
      );
    });
  });
}

test('拒绝 id 与目录名不一致、目录缺 profile.json、kind 跨 Profile 重复', async () => {
  await withProfilesRoot({ demo: JSON.stringify(validDocument('other-id')) }, async (profilesRoot, repoRoot) => {
    assert.throws(() => loadProfileDefinitions({ profilesRoot, repoRoot }), /必须与目录名/);
  });
  await withProfilesRoot({ demo: '' }, async (profilesRoot, repoRoot) => {
    // 空文件等价于"存在但不是 JSON"之外的另一种坏法：这里显式删除，验证缺文件分支
    await rm(path.join(profilesRoot, 'demo', 'profile.json'));
    assert.throws(() => loadProfileDefinitions({ profilesRoot, repoRoot }), /缺少 profile\.json/);
  });
  await withProfilesRoot(
    {
      first: JSON.stringify(validDocument('first')),
      second: JSON.stringify({ ...validDocument('second'), templateId: 'second', kinds: ['first'] }),
    },
    async (profilesRoot, repoRoot) => {
      assert.throws(() => loadProfileDefinitions({ profilesRoot, repoRoot }), /kind 重复声明：first/);
    },
  );
});

test('JSON 语法错误给出文件与原因，而不是静默跳过', async () => {
  await withProfilesRoot({ demo: '{ "schema": "kaiwu.profile/2", }' }, async (profilesRoot, repoRoot) => {
    assert.throws(
      () => loadProfileDefinitions({ profilesRoot, repoRoot }),
      (error: unknown) => {
        assert.ok(error instanceof ProfileError);
        assert.match(error.message, /JSON 语法错误/);
        assert.match(error.message, /demo[\\/]profile\.json/);
        return true;
      },
    );
  });
});

test('生成器源码不得回流内联 Profile 定义（唯一事实源是 JSON）', async () => {
  const source = await readFile(generatorSource, 'utf8');
  assert.doesNotMatch(source, /includeGate:\s*(true|false)/, 'create-product.ts 不得再次内联 includeGate 等 Profile 字段');
  assert.doesNotMatch(source, /templateVersion:\s*'/, 'create-product.ts 不得内联 templateVersion 字面量');
  assert.match(source, /from '\.\/profile-registry\.ts'/, 'create-product.ts 必须通过 profile-registry 读取 Profile');
});

test('模板 package.json 的 start 脚本必须指向真实存在的文件', async () => {
  const repoRoot = path.resolve(here, '../../..');
  const profilesRoot = path.join(repoRoot, 'platform/scaffold-profiles');
  const problems: string[] = [];
  for (const entry of await readdir(profilesRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const definition = JSON.parse(await readFile(path.join(profilesRoot, entry.name, 'profile.json'), 'utf8')) as {
      templateRoot?: string;
      sharedFiles?: string[];
    };
    const templateRoot = definition.templateRoot;
    if (!templateRoot) continue;
    const templatePackage = path.join(repoRoot, templateRoot, 'package.json.tpl');
    if (!existsSync(templatePackage)) continue;
    const match = /"start"\s*:\s*"node\s+([^"\s]+)"/.exec(await readFile(templatePackage, 'utf8'));
    if (!match) continue;
    const target = match[1] ?? '';
    const shared = definition.sharedFiles ?? [];
    const resolved = existsSync(path.join(repoRoot, templateRoot, target))
      || (shared.includes(target) && existsSync(path.join(repoRoot, 'templates/shared', target)));
    if (!resolved) {
      problems.push(`${entry.name}：start → ${target} 既不在 ${templateRoot} 也不在 templates/shared 声明中`);
    }
  }
  assert.deepEqual(problems, [], '模板 start 脚本指向幽灵文件时，生成的产品 npm start 会直接崩溃');
});

