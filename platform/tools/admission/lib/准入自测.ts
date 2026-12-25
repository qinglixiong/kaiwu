#!/usr/bin/env node
/**
 * 定义式准入门禁自测（正负例；从 检查准入定义.ts 抽出以守住治理域体量预算）。
 * API 由主脚本注入，本文件不含判定逻辑。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  AdmissionDefinition,
  AdmissionSelfTestApi,
  AssetManifest,
  ManifestEntry,
} from './准入类型.ts';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function admissionSelfTest(def: AdmissionDefinition, manifest: AssetManifest, api: AdmissionSelfTestApi) {
  const { derived, validateDefinition, checkProjectDir, checkAssetAdmission, checkPlatformBucket } = api;
  const v = derived(def);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-admission-selftest-'));
  const results: Array<{ name: string; ok: boolean; error?: string }> = [];
  const check = (name: string, fn: () => void): void => {
    try {
      fn();
      results.push({ name, ok: true });
      console.log(`  PASS  ${name}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      results.push({ name, ok: false, error: message });
      console.log(`  FAIL  ${name}: ${message}`);
    }
  };
  const assert = (cond: unknown, msg: string): void => {
    if (!cond) throw new Error(msg);
  };
  const writeJson = (file: string, obj: unknown): void => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n');
  };
  const makeProvenance = (dir: string, { asset, version, source, side }: { asset: string; version: string; source: string; side: string }) => {
    const prov = {
      provenanceFormat: v.provenanceFormat,
      asset,
      version,
      date: '2026-12-24',
      source,
      sha256: '1'.repeat(64),
      side,
      admission: { versioned: version !== v.unknownVersion, contractSurface: true, removable: true },
    };
    writeJson(path.join(dir, v.provenanceFile), prov);
    return prov;
  };
  const shapeFiles: string[] = def.structure?.packageShape?.requiredFiles ?? [];
  const shapeRoles: string[] = def.structure?.packageShape?.requiredRoleDirs ?? [];
  const makeAsset = (base: string, name: string, opts: { bucket: string; kind: string; side: string; version?: string | undefined }): string => {
    const dir = path.join(base, 'assets', name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'README.md'), `# ${name}\n`);
    fs.writeFileSync(path.join(dir, 'index.mjs'), `export const name = '${name}';\n`);
    for (const f of shapeFiles) {
      if (f === 'README.md' || fs.existsSync(path.join(dir, f))) continue;
      fs.writeFileSync(path.join(dir, f), f.endsWith('.json') ? '{}\n' : `// ${name} ${f}\n`);
    }
    for (const d of shapeRoles) fs.mkdirSync(path.join(dir, d), { recursive: true });
    makeProvenance(dir, {
      asset: name,
      version: opts.version ?? '1.0.0',
      source: `platform/${opts.bucket}/${opts.kind}/${name}`,
      side: opts.side,
    });
    return dir;
  };
  const makeProject = (name: string, side?: string | undefined): string => {
    const dir = path.join(tmp, name);
    for (const d of v.requiredDirs) fs.mkdirSync(path.join(dir, d), { recursive: true });
    fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
    for (const f of v.allowedEntryFiles.slice(0, 2)) fs.writeFileSync(path.join(dir, f), '{}\n');
    if (side) writeJson(path.join(dir, 'project.json'), { id: name, assetSide: side });
    else fs.writeFileSync(path.join(dir, v.allowedEntryFiles[0] ?? 'package.json'), '{}\n');
    return dir;
  };
  const frontendBucket = v.bucketNames.find((b) => v.canonicalBucket(b) === 'frontend') ?? v.bucketNames[0] ?? '';
  const backendBucket = v.bucketNames.find((b) => v.canonicalBucket(b) === 'backend') ?? v.bucketNames[1] ?? '';
  const publicBucket = v.bucketNames.find((b) => def.platform.buckets[b]?.side === 'public') ?? v.bucketNames[2] ?? '';
  const feKind = v.kindsOf(frontendBucket)[0] ?? '';
  const beKind = v.kindsOf(backendBucket)[0] ?? '';
  const pubKind = v.kindsOf(publicBucket)[0] ?? '';
  const feSide = def.platform.buckets[frontendBucket]?.side ?? '';
  const beSide = def.platform.buckets[backendBucket]?.side ?? '';
  const pubSide = def.platform.buckets[publicBucket]?.side ?? '';
  const feOpts = { bucket: frontendBucket, kind: feKind, side: feSide };
  const beOpts = { bucket: backendBucket, kind: beKind, side: beSide };
  const pubOpts = { bucket: publicBucket, kind: pubKind, side: pubSide };
  const testManifest: AssetManifest = {
    ...manifest,
    entries: [
      ...manifest.entries,
      { asset: 'good-fe', version: '1.0.0', semver: '1.0.0', date: '2026-12-24', source: `platform/${frontendBucket}/${feKind}/good-fe`, side: feSide, contractSurface: true, removable: true },
      { asset: 'good-be', version: '1.0.0', semver: '1.0.0', date: '2026-12-24', source: `platform/${backendBucket}/${beKind}/good-be`, side: beSide, contractSurface: true, removable: true },
      { asset: 'good-pub', version: '1.0.0', semver: '1.0.0', date: '2026-12-24', source: `platform/${publicBucket}/${pubKind}/good-pub`, side: pubSide, contractSurface: true, removable: true },
      { asset: 'bad-surface', version: '1.0.0', semver: '1.0.0', date: '2026-12-24', source: `platform/${frontendBucket}/${feKind}/bad-surface`, side: feSide, contractSurface: false, removable: true },
      { asset: 'bad-removable', version: '1.0.0', semver: '1.0.0', date: '2026-12-24', source: `platform/${frontendBucket}/${feKind}/bad-removable`, side: feSide, contractSurface: true, removable: false },
      { asset: 'demo-shell', version: '0.2.0', semver: '0.2.0', date: '2026-12-24', source: `platform/${frontendBucket}/${feKind}/demo-shell`, side: feSide, contractSurface: true, removable: true },
    ] satisfies ManifestEntry[],
  };

  try {
    const d = validateDefinition(def);
    check('正例：封闭定义自身一致（规则数=目录数、无事件触发器措辞）', () => {
      assert(d.ok, d.errors.join('；'));
      assert(def.definitions.length === def.invariants.directoryCount, '规则数不等于目录数');
    });

    const projOk = makeProject('proj-ok', feSide);
    makeAsset(projOk, 'good-fe', feOpts);
    check('正例：合法项目顶层+凭证资产通过', () => {
      const r = checkProjectDir(projOk, testManifest, { def });
      assert(r.ok, r.errors.join('；'));
    });

    check('正例：凭证 version=unknown 按清单补齐', () => {
      const pUnknown = makeProject('proj-unknown-version', feSide);
      const dUnknown = makeAsset(pUnknown, 'unknown-version-pack', { ...feOpts, version: v.unknownVersion });
      const withUnknown = {
        ...testManifest,
        entries: [...testManifest.entries, { asset: 'unknown-version-pack', version: '0.3.0', semver: '0.3.0', date: '2026-12-24', source: `platform/${frontendBucket}/${feKind}/unknown-version-pack`, side: feSide, contractSurface: true, removable: true }],
      };
      const real = checkAssetAdmission(dUnknown, withUnknown, { def });
      assert(real.ok, real.errors.join('；'));
      assert(real.note.includes(v.unknownVersionNote), '未标注按清单补齐');
      assert(real.resolvedVersion === '0.3.0', '版本未按清单解析为 0.3.0');
    });

    check('正例：公共资产在前端/后端项目均合法', () => {
      const pFe = makeProject('proj-public-fe', feSide);
      makeAsset(pFe, 'good-pub', pubOpts);
      const rFe = checkProjectDir(pFe, testManifest, { def });
      assert(rFe.ok, `前端项目拒公共资产：${rFe.errors.join('；')}`);
      const pBe = makeProject('proj-public-be', beSide);
      makeAsset(pBe, 'good-pub', pubOpts);
      makeAsset(pBe, 'good-be', beOpts);
      const rBe = checkProjectDir(pBe, testManifest, { def });
      assert(rBe.ok, `后端项目拒合法资产：${rBe.errors.join('；')}`);
    });

    check('反例：缺少必需顶层目录判红', () => {
      const p = makeProject('proj-missing', feSide);
      fs.rmSync(path.join(p, v.requiredDirs[0]!), { recursive: true, force: true });
      const r = checkProjectDir(p, testManifest, { def });
      assert(!r.ok && r.errors.some((e) => e.includes('缺少必需顶层目录')), '未检出缺失目录');
    });

    check('反例：shared/modules 顶层目录判红', () => {
      const p = makeProject('proj-forbidden', feSide);
      for (const f of v.forbiddenDirs) fs.mkdirSync(path.join(p, f), { recursive: true });
      const r = checkProjectDir(p, testManifest, { def });
      assert(!r.ok && v.forbiddenDirs.every((f) => r.errors.some((e) => e.includes(`禁止顶层目录：${f}/`))), '未检出禁目录');
    });

    check('反例：无凭证资产包判红并逐出资产区', () => {
      const p = makeProject('proj-noprov', feSide);
      const rogue = path.join(p, 'assets', 'rogue');
      fs.mkdirSync(rogue, { recursive: true });
      fs.writeFileSync(path.join(rogue, 'index.mjs'), 'export {};\n');
      const r = checkProjectDir(p, testManifest, { def });
      assert(!r.ok && r.errors.some((e) => e.includes(v.provenanceFile) && e.includes('逐出资产区')), '未检出无凭证');
    });

    check('反例：跨消费侧误装判红', () => {
      const p = makeProject('proj-cross', feSide);
      makeAsset(p, 'good-be', beOpts);
      const r = checkProjectDir(p, testManifest, { def });
      assert(!r.ok && r.errors.some((e) => e.includes('跨消费侧误装')), '未检出跨侧误装');
    });

    check('反例：未登记种类判红', () => {
      const bDir = path.join(tmp, 'platform', frontendBucket);
      const rogueKind = path.join(bDir, 'widgets');
      fs.mkdirSync(rogueKind, { recursive: true });
      try {
        const r = checkPlatformBucket(bDir, testManifest, { def });
        assert(!r.ok && r.errors.some((e) => e.includes('未登记种类')), '未检出未登记种类');
      } finally {
        fs.rmSync(rogueKind, { recursive: true, force: true });
      }
    });

    check('反例：工程治理入桶判红', () => {
      const r = checkPlatformBucket(path.resolve(HERE, '../../governance'), testManifest, { def });
      assert(!r.ok && r.errors.some((e) => e.includes('工程治理不入资产桶')), '未检出治理目录');
    });

    check('反例：准入三条件任一未过即逐出资产区', () => {
      const r1 = checkAssetAdmission(makeAsset(makeProject('proj-u', feSide), 'unregistered-pack', { ...feOpts, version: v.unknownVersion }), testManifest, { def });
      assert(!r1.ok && !r1.conditions.versioned, '未检出版本化失败');
      const p2 = makeProject('proj-s', feSide);
      const d2 = makeAsset(p2, 'bad-surface', feOpts);
      fs.rmSync(path.join(d2, 'README.md'));
      fs.rmSync(path.join(d2, 'index.mjs'));
      const r2 = checkAssetAdmission(d2, testManifest, { def });
      assert(!r2.ok && !r2.conditions.contractSurface, '未检出契约面失败');
      const r3 = checkAssetAdmission(makeAsset(makeProject('proj-r', feSide), 'bad-removable', feOpts), testManifest, { def });
      assert(!r3.ok && !r3.conditions.removable, '未检出可退出失败');
    });

    const bucketDir = path.join(tmp, 'platform', frontendBucket);
    const capDir = path.join(bucketDir, feKind, 'demo-shell');
    fs.mkdirSync(capDir, { recursive: true });
    fs.writeFileSync(path.join(capDir, 'README.md'), '# demo-shell\n');
    for (const f of shapeFiles) {
      if (f === 'README.md' || fs.existsSync(path.join(capDir, f))) continue;
      fs.writeFileSync(path.join(capDir, f), f.endsWith('.json') ? '{}\n' : `// demo-shell ${f}\n`);
    }
    for (const d of shapeRoles) fs.mkdirSync(path.join(capDir, d), { recursive: true });
    writeJson(path.join(capDir, v.descriptorFile), {
      version: '0.2.0',
      source: `platform/${frontendBucket}/${feKind}/demo-shell`,
      contractSurface: true,
      removable: true,
    });
    check('正例：桶→种类→能力包三级封顶通过', () => {
      const r = checkPlatformBucket(bucketDir, testManifest, { def });
      assert(r.ok, r.errors.join('；'));
      assert(r.packages.length === 1, '能力包数量异常');
    });
    check('反例：能力包内再建种类层级超三级封顶判红', () => {
      fs.mkdirSync(path.join(capDir, feKind), { recursive: true });
      const r = checkPlatformBucket(bucketDir, testManifest, { def });
      assert(!r.ok && r.errors.some((e) => e.includes('超出三级封顶')), '未检出四级目录');
      fs.rmSync(path.join(capDir, feKind), { recursive: true, force: true });
    });

    check('正例：D1–D16 定义齐备与 AI 第一因评价节自洽', () => {
      const ids = def.definitions.map((x) => x.id);
      assert(ids.length === 16, `定义数 ${ids.length} ≠ 16`);
      assert(ids[0]!.startsWith('D1.') && ids[15]!.startsWith('D16.'), 'D1–D16 顺序异常');
      assert(v.aiFirst.minimalUnit.scopes.join(',') === ['read', 'change', 'verify', 'rollback', 'claim'].join(','), '五范围词表不符');
      assert(v.aiFirst.guardrails.items.join(',') === ['契约前置', '门禁前移', '单一事实源', '失败模式防御'].join(','), '护栏词表不符');
      assert(/改动触及的单元集合与验证覆盖的单元集合恒等/.test(v.aiFirst.changeEqualsVerification.is), '改动=验证范围判定式缺失');
      assert(v.depthMaxDir === 6 && v.depthMaxPathSegments === 7, '仓库根深度封顶与派生不一致');
    });

    check('正例：data/generated 分区、project.config.json 与固定声明集合法', () => {
      const p = makeProject('proj-new-surface', feSide);
      for (const d of v.dataDirs) fs.mkdirSync(path.join(p, d), { recursive: true });
      writeJson(path.join(p, v.projectConfigFile), { schemaVersion: 1, profile: 'standard' });
      writeJson(path.join(p, 'contracts', 'telemetry.json'), { events: ['loaded'] });
      fs.writeFileSync(path.join(p, 'contracts', 'order.schema.json'), '{"type":"object"}\n');
      const r = checkProjectDir(p, testManifest, { def });
      assert(r.ok, r.errors.join('；'));
    });

    check('反例：项目声明集混入逻辑文件与运行时逻辑判红', () => {
      const p = makeProject('proj-bad-contracts', feSide);
      fs.writeFileSync(path.join(p, 'contracts', 'service.mjs'), 'export const x = 1;\n');
      fs.writeFileSync(path.join(p, 'contracts', 'types.d.ts'), 'export const runtime = 1;\n');
      const r = checkProjectDir(p, testManifest, { def });
      assert(!r.ok && r.errors.some((e) => e.includes('项目声明集外文件')), '未检出非声明集文件');
      assert(r.errors.some((e) => e.includes('项目声明集含运行时逻辑')), '未检出声明集逻辑');
    });

    check('反例：项目顶层超仓库根第 6 级目录封顶判红', () => {
      const p = path.join(tmp, 'projects', 'deep-cap-proj');
      for (const d of v.requiredDirs) fs.mkdirSync(path.join(p, d), { recursive: true });
      const deepFile = path.join(p, 'frontend', 'a', 'b', 'c', 'd', 'e', 'f', 'x.ts');
      fs.mkdirSync(path.dirname(deepFile), { recursive: true });
      fs.writeFileSync(deepFile, '');
      const r = checkProjectDir(p, testManifest, { def });
      assert(!r.ok && r.errors.some((e) => e.includes('超过仓库根深度封顶')), '未检仓库根深度封顶');
    });

    check('正例：experimental/inbox 隔离槽位合法且不在正式三分桶', () => {
      for (const slot of v.slotNames) {
        const slotDir = path.join(tmp, 'platform', slot);
        fs.mkdirSync(path.join(slotDir, 'draft'), { recursive: true });
        fs.writeFileSync(path.join(slotDir, 'draft', 'README.md'), `# ${slot}\n`);
        const r = checkPlatformBucket(slotDir, testManifest, { def });
        assert(r.ok, `${slot} 槽位被误判红：${r.errors.join('；')}`);
        assert(r.bucket === null, `${slot} 被误认作正式桶`);
        assert(!v.bucketNames.includes(slot), `${slot} 混入正式三分桶`);
      }
    });

    check('反例：experimental/inbox 入正式桶与项目顶层判红', () => {
      for (const slot of v.slotNames) {
        fs.mkdirSync(path.join(bucketDir, slot), { recursive: true });
        const r = checkPlatformBucket(bucketDir, testManifest, { def });
        assert(!r.ok && r.errors.some((e) => e.includes('隔离槽不得入正式桶')), `未检出桶内 ${slot}`);
        fs.rmSync(path.join(bucketDir, slot), { recursive: true, force: true });
        const p = makeProject(`proj-slot-${slot}`, feSide);
        fs.mkdirSync(path.join(p, slot), { recursive: true });
        const rp = checkProjectDir(p, testManifest, { def });
        assert(!rp.ok && rp.errors.some((e) => e.includes('隔离槽不得入项目顶层')), `未检出项目顶层 ${slot}`);
      }
    });

    check('反例：能力包粒度超限在桶检查中判红', () => {
      const big = path.join(capDir, 'src', 'overflow.ts');
      fs.writeFileSync(big, 'x\n'.repeat(v.limits.maxSourceLines + 1));
      const r = checkPlatformBucket(bucketDir, testManifest, { def });
      assert(!r.ok && r.errors.some((e) => e.includes('单源码文件超过行数上限')), '未检桶内单源码行数上限');
      fs.rmSync(big);
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log(`[检查准入定义 --self-test] ${results.length - failed}/${results.length} 通过（正例 ${results.filter((r) => r.name.startsWith('正例')).length} / 反例 ${results.filter((r) => r.name.startsWith('反例')).length}）`);
  return { passed: results.length - failed, total: results.length, failed };
}



export function runAdmissionSelfTest({
  def,
  manifest,
  api,
}: {
  def: AdmissionDefinition;
  manifest: AssetManifest;
  api: AdmissionSelfTestApi;
}) {
  return admissionSelfTest(def, manifest, api);
}
