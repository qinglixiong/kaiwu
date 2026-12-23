// S68 构建与交付模型测试：五拓扑分段与 artifact-layout 对账、构建前 fail-fast、模块级裁剪闭包校验。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';
import { buildDelivery, TOPOLOGY_SEGMENTS, TOPOLOGY_IDS, systemClosure, BuildError, validateBuildCompatibility } from '#c05';
import config from '../../../../shell.config.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const CATALOG = JSON.parse(fs.readFileSync(path.join(ROOT, 'platform/governance/J02_docs/software-catalog/catalog.json'), 'utf8'));
const layoutUrl = pathToFileURL(path.join(ROOT, 'platform/delivery/I01_build/src/artifact-layout.mjs')).href;

function withTempDir(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-build-model-'));
  try { return fn(dir); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('五拓扑分段与 I01 artifact-layout 逐项一致', async () => {
  const { TOPOLOGY_ARTIFACT_LAYOUTS, TOPOLOGY_IDS: layoutIds } = await import(layoutUrl);
  assert.deepEqual([...TOPOLOGY_IDS].sort(), [...layoutIds].sort());
  for (const topo of TOPOLOGY_IDS) {
    const expected = TOPOLOGY_ARTIFACT_LAYOUTS[topo].segments ?? TOPOLOGY_ARTIFACT_LAYOUTS[topo];
    const got = TOPOLOGY_SEGMENTS[topo];
    assert.deepEqual(got.map((s) => [s.id, s.kind]), expected.map((s) => [s.id, s.kind]), `拓扑 ${topo} 分段须与 artifact-layout 一致`);
  }
});

test('五种拓扑均能构建：分段目录/清单/入口文件与布局一致，静态段不打包服务端入口', () => {
  withTempDir((base) => {
    for (const topo of TOPOLOGY_IDS) {
      const out = buildDelivery({ rootDir: ROOT, config, entry: 'cockpit', outDir: path.join(base, topo), topology: topo });
      assert.equal(out.topology, topo);
      assert.deepEqual(out.segments.map((s) => [s.id, s.kind]), TOPOLOGY_SEGMENTS[topo].map((s) => [s.id, s.kind]));
      const artifact = JSON.parse(fs.readFileSync(path.join(out.outRoot, 'artifact.json'), 'utf8'));
      assert.equal(artifact.topology, topo);
      assert.equal(artifact.segments.length, TOPOLOGY_SEGMENTS[topo].length);
      for (const seg of TOPOLOGY_SEGMENTS[topo]) {
        const segDir = path.join(out.outRoot, 'segments', seg.id);
        const manifest = JSON.parse(fs.readFileSync(path.join(segDir, 'manifest.json'), 'utf8'));
        assert.equal(manifest.schema, 'kaiwu.segment-manifest/1');
        assert.deepEqual(manifest.segment, { id: seg.id, kind: seg.kind });
        assert.equal(manifest.topology, topo);
        assert.match(manifest.contentHash, /^[0-9a-f]{64}$/);
        assert.equal(fs.existsSync(path.join(segDir, 'package.json')), true);
        if (seg.kind === 'static') {
          assert.equal(fs.existsSync(path.join(segDir, 'server.mjs')), false, '静态段不应带服务端入口');
          assert.equal(fs.existsSync(path.join(segDir, 'projects/cockpit/server.mjs')), false, '静态段不应复制项目 server.mjs');
        } else {
          assert.equal(fs.existsSync(path.join(segDir, 'server.mjs')), true);
          assert.equal(fs.existsSync(path.join(segDir, 'shell.config.mjs')), true);
        }
        if (seg.kind === 'function' || seg.kind === 'edge-function') assert.equal(fs.existsSync(path.join(segDir, 'handler.mjs')), true);
      }
      if (topo === 'client-only') assert.equal(fs.existsSync(path.join(out.outRoot, 'server.mjs')), false);
      else assert.equal(fs.existsSync(path.join(out.outRoot, 'server.mjs')), true);
    }
  });
});

test('构建前 fail-fast：未知拓扑、拓扑×载体不兼容、适配器 requires 未满足都不产出任何目录', () => {
  withTempDir((base) => {
    assert.throws(() => buildDelivery({ rootDir: ROOT, config, entry: 'cockpit', outDir: path.join(base, 'bad-topo'), topology: 'nope' }),
      (e) => e instanceof BuildError && e.code === 'BUILD_TOPOLOGY_UNKNOWN');
    assert.equal(fs.existsSync(path.join(base, 'bad-topo')), false);
    assert.throws(() => buildDelivery({ rootDir: ROOT, config, entry: 'cockpit', outDir: path.join(base, 'bad-carrier'), topology: 'client-only', deployment: { carrier: 'serverless' } }),
      (e) => e instanceof BuildError && e.code === 'BUILD_INCOMPATIBLE');
    assert.equal(fs.existsSync(path.join(base, 'bad-carrier')), false);
    assert.throws(() => buildDelivery({ rootDir: ROOT, config, entry: 'cockpit', outDir: path.join(base, 'bad-adapter'), topology: 'full-integrated', deployment: { carrier: 'vm', adapters: [{ port: 'db', adapter: 'sqlite', requires: { outboundNetwork: true, nonsenseCap: true } }] } }),
      (e) => e instanceof BuildError && e.code === 'BUILD_INCOMPATIBLE' && /nonsenseCap/.test(e.message));
    assert.equal(fs.existsSync(path.join(base, 'bad-adapter')), false);
  });
});

test('模块级裁剪：产物系统 ⊆ 声明系统+传递依赖（client-only 只含声明闭包，其余含 host 装配根闭包）', () => {
  withTempDir((base) => {
    const declared = ['app-shell', 'host'];
    const staticClosure = systemClosure(CATALOG, declared);
    const runtimeClosure = systemClosure(CATALOG, [...new Set([...declared, 'host'])]);
    const clientOnly = buildDelivery({ rootDir: ROOT, config, entry: 'cockpit', outDir: path.join(base, 'client'), topology: 'client-only' });
    for (const sys of clientOnly.manifest.systems.map((s) => s.name)) {
      assert.ok(staticClosure.includes(sys), `client-only 不得携带闭包外系统：${sys}`);
    }
    assert.equal(clientOnly.manifest.systems.some((s) => s.name === 'host'), false, 'client-only 不应携带 host 装配根');
    const integrated = buildDelivery({ rootDir: ROOT, config, entry: 'cockpit', outDir: path.join(base, 'integrated'), topology: 'full-integrated' });
    for (const sys of integrated.manifest.systems.map((s) => s.name)) {
      assert.ok(runtimeClosure.includes(sys), `full-integrated 不得携带闭包外系统：${sys}`);
    }
    const segManifest = JSON.parse(fs.readFileSync(path.join(integrated.outRoot, 'segments/server/manifest.json'), 'utf8'));
    for (const m of segManifest.modules.filter((x) => !x.system.startsWith('project:') && x.system !== 'generated')) {
      assert.ok(runtimeClosure.includes(m.system), `模块 ${m.path} 所属系统 ${m.system} 应在允许闭包内`);
    }
  });
});

test('兼容校验直调：未知载体拒绝，合法载体返回能力清单', () => {
  assert.throws(() => validateBuildCompatibility({ rootDir: ROOT, config, mounted: [], topology: 'full-integrated', deployment: { carrier: 'unknown-host' } }),
    (e) => e instanceof BuildError && e.code === 'BUILD_CARRIER_UNKNOWN');
  const ok = validateBuildCompatibility({ rootDir: ROOT, config, mounted: [], topology: 'full-integrated', deployment: { carrier: 'vm' } });
  assert.equal(ok.carrier, 'vm');
  assert.equal(ok.topology, 'full-integrated');
});
