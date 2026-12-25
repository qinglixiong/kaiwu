// S68 构建与交付模型测试：五拓扑分段与 artifact-layout 对账、构建前 fail-fast、模块级裁剪闭包校验。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';
import { after } from 'node:test';
import { buildDelivery, TOPOLOGY_SEGMENTS, TOPOLOGY_IDS, systemClosure, BuildError, validateBuildCompatibility, scaffoldProject } from '#c05';
import config from '../../../../shell.config.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const CATALOG = JSON.parse(fs.readFileSync(path.join(ROOT, 'platform/governance/J02_docs/software-catalog/catalog.json'), 'utf8'));
const layoutUrl = pathToFileURL(path.join(ROOT, 'platform/delivery/I01_build/src/artifact-layout.mjs')).href;

function jsonFile(file) { return JSON.parse(fs.readFileSync(file, 'utf8')); }

// 构建模型测试夹具：项目已改为三目录自包含，历史剖面挂载的项目不再声明宿主清单。
// 这里用黄金路径生成器造一个合规宿主项目（沿用 cockpit 这个剖面所挂载的项目 id），验证的是构建模型本身而非某个具体项目。
function createBuildFixture() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-build-fixture-'));
  const id = 'cockpit';
  const mountedIds = [...new Set(Object.values(config.apps).flatMap((a) => (a.mount ?? []).map((m) => m.project)))];
  for (const pid of mountedIds) scaffoldProject({ rootDir: base, id: pid, title: `构建演示 ${pid}` });
  return { id, ids: mountedIds, base, projectsRoot: path.join(base, 'projects'), cleanup: () => fs.rmSync(base, { recursive: true, force: true }) };
}

const FIXTURE = createBuildFixture();
after(() => FIXTURE.cleanup());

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
      const out = buildDelivery({ rootDir: ROOT, config, projectsRoot: FIXTURE.projectsRoot, entry: 'cockpit', outDir: path.join(base, topo), topology: topo });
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
          assert.equal(fs.existsSync(path.join(segDir, `projects/${FIXTURE.id}/server.mjs`)), false, '静态段不应复制项目 server.mjs');
          assert.equal(fs.existsSync(path.join(segDir, 'framework/a01/standard.mjs')), true, '静态段须按 URL 镜像 /framework/a01/standard.mjs');
          assert.equal(fs.existsSync(path.join(segDir, 'framework/a08/hydrate.mjs')), true, '静态段须按 URL 镜像 /framework/a08/hydrate.mjs');
        } else {
          assert.equal(fs.existsSync(path.join(segDir, 'server.mjs')), true);
          assert.equal(fs.existsSync(path.join(segDir, 'shell.config.mjs')), true);
          assert.equal(fs.existsSync(path.join(segDir, 'platform/app-shell/A01_view/src/standard.mjs')), true, '服务端段须带浏览器入口 standard.mjs');
          assert.equal(fs.existsSync(path.join(segDir, 'platform/design-system/A08_rendering/src/hydrate.mjs')), true, '服务端段须带浏览器入口 hydrate.mjs');
        }
        const runtimeManifest = JSON.parse(fs.readFileSync(path.join(segDir, 'runtime-assets.json'), 'utf8'));
        assert.equal(runtimeManifest.schema, 'kaiwu.runtime-assets/1');
        assert.equal(manifest.runtimeAssets.count, runtimeManifest.entries.length);
        assert.equal(manifest.runtimeAssets.sha256, crypto.createHash('sha256').update(fs.readFileSync(path.join(segDir, 'runtime-assets.json'))).digest('hex'));
        for (const entry of runtimeManifest.entries) {
          assert.ok(entry.url.startsWith('/framework/'));
          assert.equal(fs.existsSync(path.join(segDir, entry.file)), true, `运行时资产清单文件缺失：${entry.file}`);
        }
        const urls = new Set(runtimeManifest.entries.map((e) => e.url));
        assert.ok(urls.has('/framework/a01/standard.mjs') && urls.has('/framework/a08/hydrate.mjs'));
        if (seg.kind === 'function' || seg.kind === 'edge-function') assert.equal(fs.existsSync(path.join(segDir, 'handler.mjs')), true);
      }
      if (topo === 'client-only') assert.equal(fs.existsSync(path.join(out.outRoot, 'server.mjs')), false);
      else assert.equal(fs.existsSync(path.join(out.outRoot, 'server.mjs')), true);
    }
  });
});

test('构建前 fail-fast：未知拓扑、拓扑×载体不兼容、适配器 requires 未满足都不产出任何目录', () => {
  withTempDir((base) => {
    assert.throws(() => buildDelivery({ rootDir: ROOT, config, projectsRoot: FIXTURE.projectsRoot, entry: 'cockpit', outDir: path.join(base, 'bad-topo'), topology: 'nope' }),
      (e) => e instanceof BuildError && e.code === 'BUILD_TOPOLOGY_UNKNOWN');
    assert.equal(fs.existsSync(path.join(base, 'bad-topo')), false);
    assert.throws(() => buildDelivery({ rootDir: ROOT, config, projectsRoot: FIXTURE.projectsRoot, entry: 'cockpit', outDir: path.join(base, 'bad-carrier'), topology: 'client-only', deployment: { carrier: 'serverless' } }),
      (e) => e instanceof BuildError && e.code === 'BUILD_INCOMPATIBLE');
    assert.equal(fs.existsSync(path.join(base, 'bad-carrier')), false);
    assert.throws(() => buildDelivery({ rootDir: ROOT, config, projectsRoot: FIXTURE.projectsRoot, entry: 'cockpit', outDir: path.join(base, 'bad-adapter'), topology: 'full-integrated', deployment: { carrier: 'vm', adapters: [{ port: 'db', adapter: 'sqlite', requires: { outboundNetwork: true, nonsenseCap: true } }] } }),
      (e) => e instanceof BuildError && e.code === 'BUILD_INCOMPATIBLE' && /nonsenseCap/.test(e.message));
    assert.equal(fs.existsSync(path.join(base, 'bad-adapter')), false);
  });
});

test('模块级裁剪：产物系统 ⊆ 声明系统+传递依赖（client-only 只含声明闭包，其余含 host 装配根闭包）', () => {
  withTempDir((base) => {
    const declared = ['app-shell', 'host'];
    const staticClosure = systemClosure(CATALOG, declared);
    const runtimeClosure = systemClosure(CATALOG, [...new Set([...declared, 'host'])]);
    const clientOnly = buildDelivery({ rootDir: ROOT, config, projectsRoot: FIXTURE.projectsRoot, entry: 'cockpit', outDir: path.join(base, 'client'), topology: 'client-only' });
    for (const sys of clientOnly.manifest.systems.map((s) => s.name)) {
      assert.ok(staticClosure.includes(sys), `client-only 不得携带闭包外系统：${sys}`);
    }
    assert.equal(clientOnly.manifest.systems.some((s) => s.name === 'host'), false, 'client-only 不应携带 host 装配根');
    const integrated = buildDelivery({ rootDir: ROOT, config, projectsRoot: FIXTURE.projectsRoot, entry: 'cockpit', outDir: path.join(base, 'integrated'), topology: 'full-integrated' });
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

test('全部真实剖面（shell.config.apps）构建成功，且每段显式携带浏览器运行时资产', () => {
  withTempDir((base) => {
    const entries = Object.keys(config.apps).filter((k) => k !== 'dev');
    assert.ok(entries.includes('demo'), '真实剖面应包含 demo');
    for (const entry of entries) {
      const out = buildDelivery({ rootDir: ROOT, config, projectsRoot: FIXTURE.projectsRoot, entry, outDir: path.join(base, entry) });
      assert.ok(out.segments.length >= 1, `剖面 ${entry} 应至少有一个分段`);
      for (const seg of out.segments) {
        const segDir = path.join(out.outRoot, 'segments', seg.id);
        assert.equal(fs.existsSync(path.join(segDir, 'runtime-assets.json')), true, `${entry}/${seg.id} 缺运行时资产清单`);
        const baseDir = jsonFile(path.join(segDir, 'runtime-assets.json'));
        const relFixed = baseDir.entries.find((e) => e.url === '/framework/a01/standard.mjs');
        const relHydrate = baseDir.entries.find((e) => e.url === '/framework/a08/hydrate.mjs');
        assert.ok(relFixed && relHydrate, `${entry}/${seg.id} 运行时清单缺浏览器框架入口`);
        assert.equal(fs.existsSync(path.join(segDir, relFixed.file)), true);
        assert.equal(fs.existsSync(path.join(segDir, relHydrate.file)), true);
      }
    }
  });
});

test('client-only 静态段：/framework/* 按 URL 镜像在位且映射表完整（语义等价可静态托管）', () => {
  withTempDir((base) => {
    const out = buildDelivery({ rootDir: ROOT, config, projectsRoot: FIXTURE.projectsRoot, entry: 'cockpit', outDir: path.join(base, 'demo-static'), topology: 'client-only' });
    assert.deepEqual(out.segments.map((s) => [s.id, s.kind]), [['web', 'static']]);
    const segDir = path.join(out.outRoot, 'segments/web');
    for (const [url, rel] of [['/framework/a01/standard.mjs', 'framework/a01/standard.mjs'], ['/framework/a08/hydrate.mjs', 'framework/a08/hydrate.mjs']]) {
      assert.equal(fs.existsSync(path.join(segDir, rel)), true, `静态段缺 ${url} 镜像文件`);
    }
    const runtime = jsonFile(path.join(segDir, 'runtime-assets.json'));
    assert.equal(runtime.kind, 'static');
    for (const url of ['/framework/a01/standard.mjs', '/framework/a08/hydrate.mjs']) {
      const row = runtime.entries.find((e) => e.url === url);
      assert.ok(row, `静态映射表缺 ${url}`);
      assert.equal(row.file, url.slice(1));
      assert.equal(fs.readFileSync(path.join(segDir, row.file), 'utf8'), fs.readFileSync(path.join(ROOT, row.source), 'utf8'));
    }
    const manifest = jsonFile(path.join(segDir, 'manifest.json'));
    assert.equal(manifest.runtimeAssets.count, runtime.entries.length);
    assert.ok(manifest.modules.some((m) => m.path === 'framework/a01/standard.mjs' && m.system === 'app-shell'));
  });
});

test('边缘函数禁引擎校验：按矩阵真实适配器取值拦截 node:sqlite/本地盘，kv 等无依赖引擎放行', () => {
  const rejects = [
    [{ port: 'store', adapter: 'sqlite' }, /禁引擎.*nodeSqlite/],
    [{ port: 'store', adapter: 'sqlite_file' }, /禁引擎.*persistentFs/],
    [{ port: 'store', adapter: 'json_file' }, /禁引擎.*persistentFs/],
    [{ port: 'objects', adapter: 'fs' }, /禁引擎.*persistentFs/],
    [{ port: 'store', engine: 'node:sqlite' }, /禁引擎/],
  ];
  for (const [adapter, pattern] of rejects) {
    assert.throws(() => validateBuildCompatibility({
      rootDir: ROOT, config, mounted: [], topology: 'edge-function', deployment: { carrier: 'edge', adapters: [adapter] },
    }), (e) => e instanceof BuildError && e.code === 'BUILD_INCOMPATIBLE' && pattern.test(e.message), `${JSON.stringify(adapter)} 应被边缘禁引擎拦下`);
  }
  const ok = validateBuildCompatibility({
    rootDir: ROOT, config, mounted: [], topology: 'edge-function', deployment: { carrier: 'edge', adapters: [{ port: 'store', adapter: 'kv' }, { port: 'store', adapter: 'turso' }] },
  });
  assert.equal(ok.topology, 'edge-function');
  assert.equal(ok.checkedAdapters, 2);
});
