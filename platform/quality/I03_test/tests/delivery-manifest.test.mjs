// I03 独立交付制品清单测试（ADR-0048 / R-ARCH-14 · S68 构建与交付模型）：
//   1. buildDelivery 产出版本化 artifact.json + 分段 manifest.json，内容指纹/分段指纹/NOTICES/SBOM 均可重算；
//   2. 平台依赖锁、声明系统、实际携带系统三者一致；平台代码按模块可达性裁剪（不再整层携带）；
//   3. 两次构建制品字节一致（无时间戳/绝对路径）；
//   4. 把交付输出拷到仓库外临时目录，以 PORT=0 独立启动根 server.mjs，健康检查与登录页可用，结束即清理。
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildDelivery, readOutputEntries, hashOutputTree, digestEntries, sha256File, validatePlatformLock, scaffoldProject } from '#c05';
import config from '../../../../shell.config.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const CATALOG = JSON.parse(fs.readFileSync(path.join(ROOT, 'platform/governance/J02_docs/software-catalog/catalog.json'), 'utf8'));
const LOCK = JSON.parse(fs.readFileSync(path.join(ROOT, 'platform.lock.json'), 'utf8'));
const ARTIFACT_NAME = 'artifact.json';
const SEGMENT_MANIFEST = 'manifest.json';

function sha256Text(text) {
  return crypto.createHash('sha256').update(text).digest('hex');
}

function recomputeSegment(outRoot, segId) {
  const segDir = path.join(outRoot, 'segments', segId);
  return hashOutputTree(readOutputEntries(segDir), { excludeNames: [SEGMENT_MANIFEST] });
}

// 交付制品测试夹具：项目已改为三目录自包含，历史剖面挂载的项目不再声明宿主清单。
// 用黄金路径在仓库外临时目录造一个合规项目，并把 demo 剖面的 mount 指向它，验的是构建/交付模型本身。
const FIXTURE_ID = 'cockpit';
const FIXTURE_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-dm-fixture-'));
scaffoldProject({ rootDir: FIXTURE_ROOT, id: FIXTURE_ID, title: '交付演示' });
const FIXTURE_PROJECTS = path.join(FIXTURE_ROOT, 'projects');

function buildCockpit(baseDir) {
  const outDir = fs.mkdtempSync(path.join(baseDir, 'kaiwu-dm-build-'));
  const result = buildDelivery({ rootDir: ROOT, config, projectsRoot: FIXTURE_PROJECTS, entry: 'cockpit', outDir });
  return { outRoot: result.outRoot, manifest: result.manifest, fingerprint: result.artifactFingerprint };
}

async function waitForHealth(port, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/healthz`);
      if (res.ok) return await res.json();
      lastError = new Error(`healthz HTTP ${res.status}`);
    } catch (e) { lastError = e; }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`健康检查超时：${lastError?.message}`);
}

function startDelivery(outRoot, dataDir) {
  const child = spawn(process.execPath, [path.join(outRoot, 'server.mjs')], {
    cwd: outRoot,
    env: { ...process.env, PORT: '0', KAIWU_DATA_DIR: dataDir },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', (d) => { logs += String(d); });
  child.stderr.on('data', (d) => { logs += String(d); });
  const portPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`等待启动端口超时：\n${logs}`)), 25000);
    child.stdout.on('data', (d) => {
      const m = String(d).match(/http:\/\/localhost:(\d+)/);
      if (m) { clearTimeout(timer); resolve(Number(m[1])); }
    });
    child.on('exit', (code) => { clearTimeout(timer); reject(new Error(`交付进程提前退出 code=${code}：\n${logs}`)); });
  });
  return { child, portPromise, getLogs: () => logs };
}

let sharedBase;
let sharedFirst;
let sharedSecond;
before(() => {
  sharedBase = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-dm-test-'));
  sharedFirst = buildCockpit(sharedBase);
  sharedSecond = buildCockpit(sharedBase);
});
after(() => { fs.rmSync(sharedBase, { recursive: true, force: true }); fs.rmSync(FIXTURE_ROOT, { recursive: true, force: true }); });

test('制品清单：版本化 schema、分段 manifest、内容指纹、许可证/SBOM 可重算', () => {
  const { outRoot } = sharedFirst;
  const artifactRaw = fs.readFileSync(path.join(outRoot, ARTIFACT_NAME), 'utf8');
  const artifact = JSON.parse(artifactRaw);

  assert.equal(artifact.schema, 'kaiwu.artifact-manifest/1');
  assert.equal(artifact.profile, 'cockpit');
  assert.equal(artifact.topology, 'full-integrated');
  assert.equal(artifact.entry, 'server.mjs');
  assert.match(artifact.artifactFingerprint, /^[0-9a-f]{64}$/);
  assert.equal(artifact.artifactFingerprint, sharedFirst.fingerprint);

  // 分段：full-integrated → 单个 server 段，目录/清单全部落地
  assert.deepEqual(artifact.segments.map((s) => [s.id, s.kind]), [['server', 'server']]);
  const segRef = artifact.segments[0];
  assert.equal(segRef.manifest, 'segments/server/manifest.json');
  const segDir = path.join(outRoot, 'segments', 'server');
  const seg = JSON.parse(fs.readFileSync(path.join(outRoot, segRef.manifest), 'utf8'));
  assert.equal(seg.schema, 'kaiwu.segment-manifest/1');
  assert.deepEqual(seg.segment, { id: 'server', kind: 'server' });
  assert.equal(seg.topology, 'full-integrated');
  assert.equal(seg.contentHash, segRef.contentHash);
  assert.equal(recomputeSegment(outRoot, 'server').contentHash, seg.contentHash, '分段内容哈希应可重算');

  // 平台依赖锁快照 + 声明系统 + 携带系统版本一致
  assert.deepEqual(validatePlatformLock({ lock: LOCK, catalog: CATALOG, rootDir: ROOT, declaredSystems: artifact.declaredSystems.map((s) => s.name) }), []);
  assert.deepEqual(artifact.platformLock.digest, seg.platformLock.digest);
  assert.deepEqual(artifact.declaredSystems.map((s) => s.name).sort(), ['app-shell', 'host']);
  const catalogSystems = new Map(CATALOG.entities.filter((e) => e.kind === 'System').map((e) => [e.metadata.name, e]));
  const lockVersions = new Map(LOCK.systems.map((s) => [s.name, s]));
  for (const sysName of artifact.systems.map((s) => s.name)) {
    const cat = catalogSystems.get(sysName);
    assert.ok(cat, `携带系统 ${sysName} 应在 catalog 登记`);
    assert.equal(lockVersions.get(sysName)?.version, cat.spec.version);
  }

  // 模块级裁剪：携带的平台代码文件都能在 modules 里找到，且严格少于这些系统全量源码（不再整层携带）
  const platformEntries = fs.readdirSync(segDir, { recursive: true })
    .filter((rel) => String(rel).startsWith(`platform${path.sep}`) && /\.(mjs|js|cjs)$/.test(String(rel)));
  assert.ok(platformEntries.length > 0);
  const modulePaths = new Set(seg.modules.map((m) => m.path));
  for (const rel of platformEntries) assert.ok(modulePaths.has(String(rel).split(path.sep).join('/')), `携带模块应登记在 modules：${rel}`);
  let allPlatformCode = 0;
  for (const sysName of artifact.systems.map((s) => s.name)) {
    const sysDir = path.join(ROOT, 'platform', sysName);
    if (!fs.existsSync(sysDir)) continue;
    allPlatformCode += fs.readdirSync(sysDir, { recursive: true })
      .filter((rel) => /\.(mjs|js|cjs)$/.test(String(rel)) && !String(rel).split(path.sep).some((part) => ['tests', 'data', 'node_modules'].includes(part))).length;
  }
  assert.ok(platformEntries.length < allPlatformCode, `应收敛为可达模块（携带 ${platformEntries.length} < 全量 ${allPlatformCode}）`);

  // 许可证 / NOTICES / SBOM（CycloneDX 1.5 JSON）
  assert.ok(fs.existsSync(path.join(outRoot, 'NOTICES.txt')));
  const sbom = JSON.parse(fs.readFileSync(path.join(outRoot, 'sbom.json'), 'utf8'));
  assert.equal(sbom.bomFormat, 'CycloneDX');
  assert.equal(sbom.specVersion, '1.5');
  assert.equal(sbom.metadata.component.licenses[0].license.id, 'AGPL-3.0-only');
  assert.ok(sbom.components.length >= artifact.systems.length);
  assert.ok(sbom.dependencies.some((d) => d.ref === sbom.metadata.component['bom-ref']));
  assert.equal(artifact.licenses[0].identifier, 'AGPL-3.0-only');
  assert.equal(artifact.notices.sha256, sha256File(path.join(outRoot, 'NOTICES.txt')));
  assert.equal(artifact.sbom.sha256, sha256File(path.join(outRoot, 'sbom.json')));

  // 根制品指纹重算口径：各段 id/kind/contentHash + notices/sbom sha
  const expectedFp = sha256Text([
    ...artifact.segments.map((s) => `${s.id}\0${s.kind}\0${s.contentHash}\n`),
    `notices\0${artifact.notices.sha256}\n`, `sbom\0${artifact.sbom.sha256}\n`,
  ].join(''));
  assert.equal(artifact.artifactFingerprint, expectedFp, '制品指纹应可从分段与许可证清单重算');

  // 产物根布局与既有运行约定
  for (const rel of ['server.mjs', 'segments/server/server.mjs', 'segments/server/shell.config.mjs', 'segments/server/package.json',
    'segments/server/runtime-assets.json', 'segments/server/platform/app-shell/A01_view/src/standard.mjs',
    'segments/server/platform/design-system/A08_rendering/src/hydrate.mjs',
    `segments/server/projects/${FIXTURE_ID}/project.json`]) {
    assert.ok(fs.existsSync(path.join(outRoot, rel)), `输出缺 ${rel}`);
  }
  assert.equal(fs.existsSync(path.join(segDir, `projects/${FIXTURE_ID}/tests`)), false);
  assert.equal(fs.existsSync(path.join(segDir, `projects/${FIXTURE_ID}/data`)), false);

  // 根摘要与磁盘一致（artifact.json 自身不计）
  const rootEntries = readOutputEntries(outRoot).filter((e) => e.rel !== ARTIFACT_NAME);
  assert.equal(artifact.summary.files, rootEntries.length);
  assert.equal(artifact.summary.bytes, rootEntries.reduce((s, e) => s + e.bytes, 0));

  // 确定性：两次构建的制品清单与分段清单字节一致；无绝对路径/时间戳
  const secondRaw = fs.readFileSync(path.join(sharedSecond.outRoot, ARTIFACT_NAME), 'utf8');
  assert.equal(secondRaw, artifactRaw, '两次构建 artifact.json 必须字节一致');
  const secondSegRaw = fs.readFileSync(path.join(sharedSecond.outRoot, 'segments/server/manifest.json'), 'utf8');
  assert.equal(secondSegRaw, fs.readFileSync(path.join(outRoot, 'segments/server/manifest.json'), 'utf8'));
  assert.equal(sharedSecond.fingerprint, sharedFirst.fingerprint);
  assert.doesNotMatch(artifactRaw, /\/Users\/|\/private\/var\/|\/var\/folders\//, '清单不得含绝对路径');
  assert.doesNotMatch(artifactRaw, /"timestamp"|"builtAt"|"generatedAt"/, '清单不得含时间戳字段');
});

test('交付制品拷到仓库外临时目录可独立启动并通过健康检查', async (t) => {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-dm-run-'));
  const runRoot = path.join(tmpBase, 'relocated-demo');
  const dataDir = path.join(tmpBase, 'data');
  t.after(() => fs.rmSync(tmpBase, { recursive: true, force: true }));
  fs.cpSync(sharedFirst.outRoot, runRoot, { recursive: true });

  const { child, portPromise, getLogs } = startDelivery(runRoot, dataDir);
  t.after(async () => {
    child.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 500));
    if (!child.killed) child.kill('SIGKILL');
  });

  const port = await portPromise;
  const health = await waitForHealth(port);
  assert.equal(health.ok, true);
  assert.equal(health.profile, 'cockpit');
  assert.deepEqual(health.projects.sort(), [FIXTURE_ID]);
  assert.equal(health.root, fs.realpathSync(path.join(runRoot, 'segments', 'server')), '健康检查 root 应指向搬迁后制品的分段目录');

  const login = await fetch(`http://127.0.0.1:${port}/login`);
  assert.equal(login.status, 200);
  assert.match(await login.text(), /登录/);
  const healthz = await fetch(`http://127.0.0.1:${port}/healthz`);
  assert.equal(healthz.status, 200);
  for (const asset of ['/framework/a01/standard.mjs', '/framework/a08/hydrate.mjs', '/framework/a10/shells/console/look.css']) {
    const res = await fetch(`http://127.0.0.1:${port}${asset}`);
    assert.equal(res.status, 200, `仓库外启动后 ${asset} 应返回 200（不是 404）`);
    assert.ok((await res.text()).length > 0);
  }
  assert.ok(getLogs().includes('剖面 cockpit 交付运行'), '启动日志应标明剖面');
});
