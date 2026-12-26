#!/usr/bin/env node
// 定义式准入门禁单测（零依赖 node:test）
// 运行：node --test platform/tools/admission/tests/检查准入定义.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  loadDefinition,
  loadManifest,
  derived,
  validateDefinition,
  checkAssetAdmission,
  checkProjectDir,
  checkPlatformBucket,
} from '../检查准入定义.ts';
import {
  checkDepthFromRepoRoot,
  checkPackageLimits,
  checkPackageShape,
  checkProjectContracts,
  checkProjectSurface,
} from '../lib/结构判定.ts';

import { createProduct } from '../../create-product.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const def = loadDefinition();
const manifest = loadManifest();
const v = derived(def);
const writeJson = (file: string, obj: unknown) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n');
};

test('封闭定义自洽：规则数=目录数恒定，无事件触发器措辞', () => {
  const r = validateDefinition(def);
  assert.equal(r.ok, true, r.errors.join('；'));
  assert.equal(def.definitions.length, def.invariants.directoryCount);
  assert.deepEqual(v.bucketNames, ['frontend', 'backend', 'public']);
  assert.equal(v.kindsOf('frontend').length, 6);
  assert.equal(v.kindsOf('backend').length, 1);
  assert.equal(v.kindsOf('public').length, 3);
  assert.match(def.project.topLevelDirs.is, /^项目顶层目录集合恒为/);
  assert.match(def.asset.admission.is, /^平台资产准入是/);
});

test('独立生成的 standalone 产品通过，按清单补齐登记版本', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-admission-standalone-'));
  const fixture = path.join(tmp, 'standalone-fixture');
  try {
    await createProduct({ id: 'standalone-fixture', title: '准入样例', out: fixture });
    const expectedVersion = manifest.entries.find((entry) => entry.asset === 'project-gate')!.version;
    const r = checkProjectDir(fixture, manifest, { def });
    assert.equal(r.ok, true, r.errors.join('；'));
    assert.equal(r.assets.length, 1);
    assert.equal(r.assets[0]!.resolvedVersion, expectedVersion);
    assert.deepEqual(r.assets[0]!.conditions, { versioned: true, contractSurface: true, removable: true });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('资产准入：无凭证与未登记清单判红', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-admission-test-'));
  try {
    const noProv = path.join(tmp, 'assets', 'rogue');
    fs.mkdirSync(noProv, { recursive: true });
    const r1 = checkAssetAdmission(noProv, manifest, { def });
    assert.equal(r1.ok, false);
    assert.match(r1.errors.join('；'), /缺少 \.provenance\.json/);

    const unregistered = path.join(tmp, 'assets', 'ghost');
    fs.mkdirSync(unregistered, { recursive: true });
    fs.writeFileSync(path.join(unregistered, 'README.md'), '# ghost\n');
    writeJson(path.join(unregistered, v.provenanceFile), {
      provenanceFormat: v.provenanceFormat,
      asset: 'ghost',
      version: v.unknownVersion,
      date: '2026-12-24',
      source: 'platform/frontend/components/ghost',
      sha256: 'a'.repeat(64),
      side: 'frontend',
      admission: { versioned: false, contractSurface: true, removable: true },
    });
    const r2 = checkAssetAdmission(unregistered, manifest, { def });
    assert.equal(r2.ok, false);
    assert.equal(r2.conditions.versioned, false);
    assert.match(r2.errors.join('；'), /未登记资产版本清单/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('项目准入：缺必需目录、禁目录、跨侧误装均判红', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-admission-test-'));
  try {
    const p = path.join(tmp, 'proj');
    for (const d of v.requiredDirs) fs.mkdirSync(path.join(p, d), { recursive: true });
    fs.mkdirSync(path.join(p, 'assets'), { recursive: true });
    fs.mkdirSync(path.join(p, 'shared'), { recursive: true });
    fs.mkdirSync(path.join(p, 'modules'), { recursive: true });
    writeJson(path.join(p, 'project.json'), { id: 'proj', assetSide: 'frontend' });

    const beAsset = path.join(p, 'assets', 'cross-be');
    fs.mkdirSync(beAsset, { recursive: true });
    fs.writeFileSync(path.join(beAsset, 'README.md'), '# cross-be\n');
    writeJson(path.join(beAsset, v.provenanceFile), {
      provenanceFormat: v.provenanceFormat,
      asset: 'cross-be',
      version: '1.0.0',
      date: '2026-12-24',
      source: 'platform/backend/adapters/cross-be',
      sha256: 'b'.repeat(64),
      side: 'backend',
      admission: { versioned: true, contractSurface: true, removable: true },
    });
    const crossManifest = {
      ...manifest,
      entries: [...manifest.entries, {
        asset: 'cross-be', version: '1.0.0', semver: '1.0.0', date: '2026-12-24',
        source: 'platform/backend/adapters/cross-be', side: 'backend', contractSurface: true, removable: true,
      }],
    };
    const r = checkProjectDir(p, crossManifest, { def });
    assert.equal(r.ok, false);
    const all = r.errors.join('；');
    assert.match(all, /禁止顶层目录：shared\//);
    assert.match(all, /禁止顶层目录：modules\//);
    assert.match(all, /跨消费侧误装/);
    fs.rmSync(path.join(p, v.requiredDirs[0]!), { recursive: true, force: true });
    const r2 = checkProjectDir(p, crossManifest, { def });
    assert.match(r2.errors.join('；'), /缺少必需顶层目录/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('平台能力桶允许根级 README 文档入口，但不把它识别为能力种类', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-admission-doc-index-'));
  try {
    const bucket = path.join(tmp, 'frontend');
    fs.mkdirSync(bucket, { recursive: true });
    fs.writeFileSync(path.join(bucket, 'README.md'), '# Frontend assets\\n');
    const result = checkPlatformBucket(bucket, manifest, { def });
    assert.equal(result.ok, true, result.errors.join('；'));
    assert.deepEqual(result.kinds, []);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('平台桶：未登记种类与工程治理入桶判红', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-admission-test-'));
  try {
    const bucket = path.join(tmp, 'frontend');
    fs.mkdirSync(path.join(bucket, 'widgets'), { recursive: true });
    const r = checkPlatformBucket(bucket, manifest, { def });
    assert.equal(r.ok, false);
    assert.match(r.errors.join('；'), /未登记种类/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const gov = checkPlatformBucket(path.resolve(HERE, '../../../governance'), manifest, { def });
  assert.equal(gov.ok, false);
  assert.match(gov.errors.join('；'), /工程治理不入资产桶/);
});

test('结构定义自洽：structure 三段判定式与词表齐备', () => {
  const r = validateDefinition(def);
  assert.equal(r.ok, true, r.errors.join('；'));
  for (const key of ['packageShape', 'projectSurface', 'depth'] as const) {
    assert.equal(typeof def.structure[key].is, 'string', `structure.${key}.is 缺失`);
  }
  const shape = def.structure.packageShape;
  for (const f of shape.requiredFiles) assert.ok(f, '固定文件名不得为空');
  assert.ok(shape.requiredFiles.includes('contract.d.ts'));
  assert.deepEqual(shape.requiredRoleDirs, ['src', 'tests']);
  assert.ok(!shape.allowedRoleDirs.includes('utils'));
  assert.equal(def.structure.projectSurface.maxDirDepth, 4);
});

test('结构判定：真实平台能力包全部合规', () => {
  for (const bucket of v.bucketNames) {
    for (const kind of v.kindsOf(bucket)) {
      const kindDir = path.join(HERE, '..', '..', '..', '..', bucket, kind);
      if (!fs.existsSync(kindDir)) continue;
      for (const e of fs.readdirSync(kindDir, { withFileTypes: true })) {
        if (!e.isDirectory()) continue;
        const errs = checkPackageShape(path.join(kindDir, e.name), def);
        assert.deepEqual(errs, [], `${bucket}/${kind}/${e.name}：${errs.join('；')}`);
      }
    }
  }
});

test('结构判定：项目面禁止技术类型目录、超过深度封顶判红', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-structure-test-'));
  const write = (rel: string, content = '') => {
    const abs = path.join(tmp, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  };
  try {
    write('proj/frontend/catalog/pages/index.ts');
    write('proj/backend/orders/main.ts');
    assert.deepEqual(checkProjectSurface(path.join(tmp, 'proj'), def), []);

    write('proj/frontend/utils/x.ts');
    assert.ok(checkProjectSurface(path.join(tmp, 'proj'), def).some((e) => e.includes('面内禁止目录名') && e.includes('utils')));

    write('proj/frontend/catalog/pages/home/deep/x.ts');
    assert.ok(checkProjectSurface(path.join(tmp, 'proj'), def).some((e) => e.includes('超过深度封顶')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('结构判定：能力包缺固定文件、角色目录出封闭词表、包内过深判红', () => {
  const shape = def.structure.packageShape;
  const makePkg = (name: string) => {
    const dir = path.join(defTmp, 'pkg', name);
    for (const f of shape.requiredFiles) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, f), f.endsWith('.json') ? '{}\n' : `// ${f}\n`);
    }
    for (const d of shape.requiredRoleDirs) fs.mkdirSync(path.join(dir, d), { recursive: true });
    return dir;
  };
  const defTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-structure-pkg-'));
  try {
    assert.deepEqual(checkPackageShape(makePkg('ok-pack'), def), []);
    const noFile = makePkg('no-version');
    fs.rmSync(path.join(noFile, 'version.json'));
    assert.ok(checkPackageShape(noFile, def).some((e) => e.includes('缺固定文件')));
    const badRole = makePkg('bad-role');
    fs.mkdirSync(path.join(badRole, 'common'), { recursive: true });
    assert.ok(checkPackageShape(badRole, def).some((e) => e.includes('封闭角色词表')));
    const deep = makePkg('deep-pack');
    fs.mkdirSync(path.join(deep, 'data', 'a', 'b'), { recursive: true });
    assert.ok(checkPackageShape(deep, def).some((e) => e.includes('超过深度封顶')));
  } finally {
    fs.rmSync(defTmp, { recursive: true, force: true });
  }
});

test('定义升级：D1–D16 全齐、AI 第一因与深度派生自洽', () => {
  const ids = def.definitions.map((d) => d.id);
  assert.equal(def.invariants.directoryCount, 16);
  assert.equal(ids.length, 16);
  assert.equal(ids[0], 'D1.project-root');
  assert.equal(ids[15], 'D16.change-equals-verification');
  assert.deepEqual(def.project.topLevelDirs.allowed, ['frontend', 'backend', 'contracts', 'assets', 'tests', 'data', 'generated']);
  assert.ok(def.project.topLevelDirs.allowedEntryFiles.includes('project.config.json'));
  assert.deepEqual(def.project.contracts.fixedNames, ['types.d.ts', 'constants.json', 'error-codes.json', 'telemetry.json']);
  assert.ok(def.project.contracts.patternNames.includes('*.schema.json'));
  assert.equal(def.structure.limits.maxFilesPerPackage, 15);
  assert.equal(def.structure.limits.maxSourceFilesPerPackage, 5);
  assert.equal(def.structure.limits.maxSourceLines, 400);
  assert.equal(def.structure.limits.maxContractLines, 200);
  assert.equal(def.structure.depth.maxDirDepthFromRepoRoot, 6);
  assert.equal(def.structure.depth.maxPathSegmentsFromRepoRoot, 7);
  assert.equal(def.structure.depth.derivation.pathSegmentsIsDirDepthPlusOne, true);
  assert.deepEqual(def.aiFirst.minimalUnit.scopes, ['read', 'change', 'verify', 'rollback', 'claim']);
  assert.deepEqual(def.aiFirst.guardrails.items, ['契约前置', '门禁前移', '单一事实源', '失败模式防御']);
  assert.equal(validateDefinition(def).ok, true);
});

test('项目新分区：data/generated、project.config.json 与固定声明集合法', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-admission-upgrade-'));
  try {
    const p = path.join(tmp, 'proj');
    for (const d of [...v.requiredDirs, 'assets', 'data', 'generated', 'tests']) fs.mkdirSync(path.join(p, d), { recursive: true });
    writeJson(path.join(p, 'project.json'), { id: 'proj', assetSide: 'frontend' });
    writeJson(path.join(p, 'project.config.json'), { schemaVersion: 1 });
    writeJson(path.join(p, 'contracts', 'telemetry.json'), { events: ['ready'] });
    writeJson(path.join(p, 'contracts', 'order.schema.json'), { type: 'object' });
    const r = checkProjectDir(p, manifest, { def });
    assert.equal(r.ok, true, r.errors.join('；'));
    assert.deepEqual(checkProjectContracts(p, def), []);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('项目声明集：非声明集文件与运行时逻辑判红', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-admission-upgrade-'));
  try {
    const p = path.join(tmp, 'proj');
    for (const d of [...v.requiredDirs, 'assets']) fs.mkdirSync(path.join(p, d), { recursive: true });
    fs.writeFileSync(path.join(p, 'contracts', 'service.mjs'), 'export const x = 1;\n');
    fs.writeFileSync(path.join(p, 'contracts', 'types.d.ts'), 'export const runtime = 1;\n');
    const errs = checkProjectContracts(p, def);
    assert.ok(errs.some((e) => e.includes('项目声明集外文件')));
    assert.ok(errs.some((e) => e.includes('项目声明集含运行时逻辑')));
    const r = checkProjectDir(p, manifest, { def });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('项目声明集外文件')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('仓库根深度封顶：第 6 级目录/7 段路径边界通过，超第 6 级判红', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-admission-upgrade-'));
  const write = (rel: string) => {
    const abs = path.join(tmp, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, '');
  };
  try {
    write('projects/boundary/frontend/m/role/group/x.ts');
    assert.equal(checkDepthFromRepoRoot(path.join(tmp, 'projects', 'boundary'), tmp, def).length, 0);
    write('projects/boundary/frontend/m/role/group/leaf/x.ts');
    const errs = checkDepthFromRepoRoot(path.join(tmp, 'projects', 'boundary'), tmp, def);
    assert.ok(errs.some((e) => e.includes('超过仓库根深度封顶') && e.includes('路径 ≤7 段') && e.includes('leaf/x.ts')));
    const r = checkProjectSurface(path.join(tmp, 'projects', 'boundary'), def, { scopeRoot: tmp });
    assert.ok(r.some((e) => e.includes('超过仓库根深度封顶')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('能力包粒度上限：文件数、源码数、源码行数与契约行数超限判红', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-admission-upgrade-'));
  const shape = def.structure.packageShape;
  const makePkg = (name: string) => {
    const dir = path.join(tmp, name);
    fs.mkdirSync(dir, { recursive: true });
    for (const f of shape.requiredFiles) fs.writeFileSync(path.join(dir, f), '//\n');
    for (const d of shape.requiredRoleDirs) fs.mkdirSync(path.join(dir, d), { recursive: true });
    return dir;
  };
  try {
    const ok = makePkg('ok');
    assert.deepEqual(checkPackageLimits(ok, def), []);
    const manyFiles = makePkg('many-files');
    for (let i = 0; i <= def.structure.limits.maxFilesPerPackage; i++) {
      fs.writeFileSync(path.join(manyFiles, `extra-${i}.md`), '#\n');
    }
    assert.ok(checkPackageLimits(manyFiles, def).some((e) => e.includes('结构文件超过粒度上限')));
    const manySources = makePkg('many-src');
    for (let i = 0; i <= def.structure.limits.maxSourceFilesPerPackage; i++) {
      fs.writeFileSync(path.join(manySources, 'src', `m${i}.ts`), 'export {};\n');
    }
    assert.ok(checkPackageLimits(manySources, def).some((e) => e.includes('源码文件超过粒度上限')));
    const longSource = makePkg('long-src');
    fs.writeFileSync(path.join(longSource, 'src', 'big.ts'), 'x\n'.repeat(def.structure.limits.maxSourceLines + 1));
    assert.ok(checkPackageLimits(longSource, def).some((e) => e.includes('单源码文件超过行数上限')));
    const longContract = makePkg('long-contract');
    fs.writeFileSync(path.join(longContract, 'contract.d.ts'), '//\n'.repeat(def.structure.limits.maxContractLines + 1));
    assert.ok(checkPackageLimits(longContract, def).some((e) => e.includes('单契约文件超过行数上限')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('隔离槽位：experimental/inbox 合法且不得入正式桶与项目顶层', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-admission-upgrade-'));
  try {
    for (const slot of ['experimental', 'inbox']) {
      const slotDir = path.join(tmp, 'platform', slot);
      fs.mkdirSync(path.join(slotDir, 'draft'), { recursive: true });
      fs.writeFileSync(path.join(slotDir, 'draft', 'README.md'), `# ${slot}\n`);
      const rSlot = checkPlatformBucket(slotDir, manifest, { def });
      assert.equal(rSlot.ok, true, `${slot}：${rSlot.errors.join('；')}`);
      assert.equal(rSlot.bucket, null);
      assert.ok(!v.bucketNames.includes(slot));
      const bucketDir = path.join(tmp, 'platform', 'frontend');
      fs.mkdirSync(path.join(bucketDir, slot), { recursive: true });
      const rBucket = checkPlatformBucket(bucketDir, manifest, { def });
      assert.ok(rBucket.errors.some((e) => e.includes('隔离槽不得入正式桶')));
      fs.rmSync(bucketDir, { recursive: true, force: true });
      const p = path.join(tmp, 'proj');
      for (const d of [...v.requiredDirs, 'assets']) fs.mkdirSync(path.join(p, d), { recursive: true });
      fs.mkdirSync(path.join(p, slot), { recursive: true });
      const rProj = checkProjectDir(p, manifest, { def });
      assert.ok(rProj.errors.some((e) => e.includes('隔离槽不得入项目顶层')));
      fs.rmSync(p, { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
