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
  assert.equal(COMMITTED.systems.length, 15);
  assert.deepEqual(validatePlatformLock({ lock: COMMITTED, catalog: CATALOG, declaredSystems: ['app-shell', 'host', 'data', 'iam'] }), []);
  assert.equal(buildLicenseBundle, c05LicenseBundle);
});

test('锁失效拦截：schema/版本/生命周期/声明系统任意不一致都报错', () => {
  const tampered = structuredClone(COMMITTED);
  tampered.systems[0].version = '9.9.9';
  assert.ok(validatePlatformLock({ lock: tampered, catalog: CATALOG }).some((m) => m.includes('systems')));
  const badSchema = structuredClone(COMMITTED);
  badSchema.schema = 'kaiwu.platform-lock/0';
  assert.ok(validatePlatformLock({ lock: badSchema, catalog: CATALOG }).some((m) => m.includes('schema')));
  const badDigest = structuredClone(COMMITTED);
  badDigest.platform.sourceDigest = 'deadbeef';
  assert.ok(validatePlatformLock({ lock: badDigest, catalog: CATALOG }).some((m) => m.includes('sourceDigest')));
  assert.ok(validatePlatformLock({ lock: COMMITTED, catalog: CATALOG, declaredSystems: ['ghost-system'] }).some((m) => m.includes('ghost-system')));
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

test('许可证与 SBOM：平台许可可识别，携带系统按清单进入 SBOM，无依赖时不虚构第三方', () => {
  const bundle = buildLicenseBundle({ rootDir: ROOT, catalog: CATALOG, carriedSystems: ['app-shell', 'host'] });
  assert.equal(bundle.licenses[0].identifier, 'AGPL-3.0-only');
  assert.match(bundle.noticesText, /GNU|AGPL-3\.0-only/);
  assert.equal(bundle.sbom.schema, 'kaiwu.sbom/1');
  const libNames = bundle.sbom.components.filter((c) => c.type === 'library').map((c) => c.name).sort();
  assert.deepEqual(libNames, ['app-shell', 'host']);
  assert.deepEqual(bundle.sbom.dependencies, []);
});
