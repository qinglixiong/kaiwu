// I04 制品与依赖层测试：平台依赖锁生成/校验/失效拦截、CLI --check、许可证与 SBOM 清单。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  PLATFORM_LOCK_SCHEMA, BuildError, generatePlatformLock, validatePlatformLock, readPlatformLock,
  buildLicenseBundle, stableStringify,
} from '#i04';
import { buildLicenseBundle as c05LicenseBundle } from '#c05';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const CATALOG = JSON.parse(fs.readFileSync(path.join(ROOT, 'platform/governance/J02_docs/software-catalog/catalog.json'), 'utf8'));
const COMMITTED = JSON.parse(fs.readFileSync(path.join(ROOT, 'platform.lock.json'), 'utf8'));

test('根 platform.lock.json 与当前 catalog 一致，覆盖全部 15 个系统；#i04 与 #c05 共用同一内核', () => {
  assert.equal(COMMITTED.schema, PLATFORM_LOCK_SCHEMA);
  const fresh = generatePlatformLock({ rootDir: ROOT, catalog: CATALOG, commit: COMMITTED.platform.commit });
  assert.equal(stableStringify(COMMITTED), stableStringify(fresh), '提交的锁文件须与 generatePlatformLock 输出一致（改动 catalog/版本后需重跑 --write）');
  assert.equal(COMMITTED.schema, 'kaiwu.platform-lock/2');
  assert.equal(COMMITTED.systems.length, 15);
  for (const row of COMMITTED.systems) assert.match(row.contentDigest, /^[0-9a-f]{64}$/, `${row.name} 必须锁源码内容摘要`);
  assert.deepEqual(validatePlatformLock({ lock: COMMITTED, catalog: CATALOG, rootDir: ROOT, declaredSystems: ['app-shell', 'host', 'data', 'iam'] }), []);
  assert.equal(buildLicenseBundle, c05LicenseBundle);
});

test('锁失效拦截：schema/版本/生命周期/声明系统任意不一致都报错', () => {
  const tampered = structuredClone(COMMITTED);
  tampered.systems[0].version = '9.9.9';
  assert.ok(validatePlatformLock({ lock: tampered, catalog: CATALOG, rootDir: ROOT }).some((m) => m.includes('systems')));
  const badSchema = structuredClone(COMMITTED);
  badSchema.schema = 'kaiwu.platform-lock/0';
  assert.ok(validatePlatformLock({ lock: badSchema, catalog: CATALOG, rootDir: ROOT }).some((m) => m.includes('schema')));
  const badDigest = structuredClone(COMMITTED);
  badDigest.platform.sourceDigest = 'deadbeef';
  assert.ok(validatePlatformLock({ lock: badDigest, catalog: CATALOG, rootDir: ROOT }).some((m) => m.includes('sourceDigest')));
  assert.ok(validatePlatformLock({ lock: COMMITTED, catalog: CATALOG, rootDir: ROOT, declaredSystems: ['ghost-system'] }).some((m) => m.includes('ghost-system')));
});

test('锁缺失/损坏阻止构建：readPlatformLock 抛 BUILD_LOCK_MISSING / BUILD_LOCK_INVALID', () => {
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-lock-test-'));
  try {
    assert.throws(() => readPlatformLock(emptyDir, CATALOG, ['host']), (e) => e instanceof BuildError && e.code === 'BUILD_LOCK_MISSING');
    fs.writeFileSync(path.join(emptyDir, 'platform.lock.json'), '{not json');
    assert.throws(() => readPlatformLock(emptyDir, CATALOG, ['host']), (e) => e instanceof BuildError && e.code === 'BUILD_LOCK_INVALID');
    fs.writeFileSync(path.join(emptyDir, 'platform.lock.json'), JSON.stringify({ ...COMMITTED, systems: COMMITTED.systems.slice(1) }));
    assert.throws(() => readPlatformLock(emptyDir, CATALOG, ['host']), (e) => e instanceof BuildError && e.code === 'BUILD_LOCK_INVALID');
  } finally { fs.rmSync(emptyDir, { recursive: true, force: true }); }
});

test('CLI --check 通过（契约要求的锁与声明一致门禁入口）', () => {
  const res = spawnSync(process.execPath, ['platform/delivery/I04_artifact/src/lockfile.mjs', '--check'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  assert.match(res.stdout, /平台依赖锁校验通过/);
});

test('平台锁完整性：系统源码变更未 --write 重锁即报 contentDigest 不一致；缺失 contentDigest 拒绝', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-lock-integrity-'));
  try {
    fs.writeFileSync(path.join(tmp, 'package.json'), JSON.stringify({ name: 'probe', version: '1.0.0' }));
    fs.mkdirSync(path.join(tmp, 'platform/foo/src'), { recursive: true });
    const src = path.join(tmp, 'platform/foo/src/index.mjs');
    fs.writeFileSync(src, 'export const v = 1;\n');
    const catalog = { schema: CATALOG.schema, entities: [{ kind: 'System', metadata: { name: 'foo' }, spec: { version: '1.0.0', lifecycle: 'stable' } }] };
    const lock = generatePlatformLock({ rootDir: tmp, catalog, commit: 'test' });
    assert.match(lock.systems[0].contentDigest, /^[0-9a-f]{64}$/);
    assert.deepEqual(validatePlatformLock({ lock, catalog, rootDir: tmp }), []);
    fs.writeFileSync(src, 'export const v = 2;\n');
    const errors = validatePlatformLock({ lock, catalog, rootDir: tmp });
    assert.ok(errors.some((m) => m.includes('contentDigest') && m.includes('foo')), errors.join('；'));
    const missing = structuredClone(COMMITTED);
    delete missing.systems[0].contentDigest;
    assert.ok(validatePlatformLock({ lock: missing, catalog: CATALOG, rootDir: ROOT }).some((m) => m.includes('contentDigest')));
    const tamperedDigest = structuredClone(COMMITTED);
    tamperedDigest.systems[0].contentDigest = '0'.repeat(64);
    assert.ok(validatePlatformLock({ lock: tamperedDigest, catalog: CATALOG, rootDir: ROOT }).some((m) => m.includes('contentDigest')));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('许可证与 SBOM：CycloneDX 1.5 JSON，含 components/dependencies/许可证，平台许可可识别', () => {
  const bundle = buildLicenseBundle({ rootDir: ROOT, catalog: CATALOG, carriedSystems: ['app-shell', 'host'] });
  assert.equal(bundle.licenses[0].identifier, 'AGPL-3.0-only');
  assert.match(bundle.noticesText, /GNU|AGPL-3\.0-only/);
  const sbom = bundle.sbom;
  assert.equal(sbom.bomFormat, 'CycloneDX');
  assert.equal(sbom.specVersion, '1.5');
  assert.equal(sbom.version, 1);
  assert.equal(sbom.metadata.component.type, 'application');
  assert.equal(sbom.metadata.component.licenses[0].license.id, 'AGPL-3.0-only');
  const libs = sbom.components.filter((c) => c.type === 'library');
  assert.deepEqual(libs.map((c) => c.name).sort(), ['system:kaiwu/app-shell', 'system:kaiwu/host']);
  for (const c of libs) {
    assert.ok(c['bom-ref']);
    assert.equal(c.licenses[0].license.id, 'AGPL-3.0-only');
  }
  const rootDep = sbom.dependencies.find((d) => d.ref === sbom.metadata.component['bom-ref']);
  assert.ok(rootDep);
  assert.deepEqual([...rootDep.dependsOn].sort(), libs.map((c) => c['bom-ref']).sort());
  for (const c of libs) assert.ok(sbom.dependencies.some((d) => d.ref === c['bom-ref']));
});
