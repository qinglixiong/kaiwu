// I03 独立交付物料清单测试（ADR-0048 / R-ARCH-14）：
//   1. buildDelivery 产出确定性 manifest.json（schema、剖面、项目、系统版本、层哈希、内容总哈希）；
//   2. 系统版本/生命周期与 catalog.json 一致，层哈希与内容哈希可在输出目录重算，门面文件在位；
//   3. 两次构建 manifest 字节一致（无时间戳/绝对路径）；
//   4. 把交付输出拷到仓库外临时目录，以 PORT=0 独立启动 server.mjs，健康检查与登录页可用，结束即清理。
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
// 用官方别名取构建器与剖面配置（R-ARCH-05 入口封装；层间依赖走 #层码 正门）。
import { buildDelivery } from '#c05';
import config from '../../../../shell.config.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const CATALOG = JSON.parse(fs.readFileSync(
  path.join(ROOT, 'platform/governance/J02_docs/software-catalog/catalog.json'), 'utf8'));
const FACADE_ANNOTATION = 'kaiwu.dev/system-entry';
const MANIFEST_NAME = 'manifest.json';

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

// 与 build.mjs 同一口径：目录内相对路径 + 文件 sha256 排序后，以「rel\0sha\n」拼接整体 sha256。
function hashTree(rootDir, { excludeManifest = false } = {}) {
  const entries = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) walk(abs);
      else if (e.isFile()) {
        if (excludeManifest && e.name === MANIFEST_NAME) continue;
        entries.push({ rel: path.relative(rootDir, abs).split(path.sep).join('/'), sha: sha256File(abs), bytes: fs.statSync(abs).size });
      }
    }
  };
  walk(rootDir);
  entries.sort((a, b) => a.rel.localeCompare(b.rel));
  const canon = entries.map((e) => `${e.rel}\0${e.sha}\n`).join('');
  return { hash: crypto.createHash('sha256').update(canon).digest('hex'), files: entries.length, bytes: entries.reduce((s, e) => s + e.bytes, 0) };
}

function hashLayerDir(layerDir) {
  return hashTree(layerDir).hash;
}

function buildCockpit(baseDir) {
  const outDir = fs.mkdtempSync(path.join(baseDir, 'kaiwu-dm-build-'));
  const result = buildDelivery({ rootDir: ROOT, config, entry: 'cockpit', outDir });
  return { outRoot: result.outRoot, manifest: result.manifest };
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

/* 两个测试共用同一次 before 构建（first 供比对与搬迁启动、second 供确定性字节比对）：
   原实现 test1 里构建 2 次 + test2 再构建 1 次 = 3 次全量交付构建，现为 2 次；断言语义不变。 */
let sharedBase;
let sharedFirst;
let sharedSecond;
before(() => {
  sharedBase = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-dm-test-'));
  sharedFirst = buildCockpit(sharedBase);
  sharedSecond = buildCockpit(sharedBase);
});
after(() => fs.rmSync(sharedBase, { recursive: true, force: true }));

test('交付构建产出确定性 manifest，系统版本/层哈希/内容哈希可重算', async () => {
  const first = sharedFirst;
  const second = sharedSecond;
  const outRoot = first.outRoot;
  const manifestRaw = fs.readFileSync(path.join(outRoot, MANIFEST_NAME), 'utf8');
  const manifest = JSON.parse(manifestRaw);

  // 结构与剖面
  assert.equal(manifest.schema, 'kaiwu.delivery-manifest/1');
  assert.equal(manifest.profile, 'cockpit');
  assert.equal(manifest.entry, 'server.mjs');
  assert.ok(/^[0-9a-f]{64}$/.test(manifest.contentHash), 'contentHash 应为 sha256');
  assert.deepEqual(manifest.projects.map((p) => p.id).sort(), ['cockpit', 'storefront']);
  for (const p of manifest.projects) {
    assert.ok(p.runtime, `项目 ${p.id} 应有 runtime`);
    assert.ok(Array.isArray(p.systems), `项目 ${p.id} 应有 systems 数组`);
  }

  // 系统版本/生命周期与 catalog 一致；facade 与注解一致
  const catalogSystems = new Map(CATALOG.entities.filter((e) => e.kind === 'System').map((e) => [e.metadata.name, e]));
  assert.deepEqual(manifest.systems.map((s) => s.name).sort(), ['app-shell', 'host']);
  for (const s of manifest.systems) {
    const cat = catalogSystems.get(s.name);
    assert.ok(cat, `manifest 系统 ${s.name} 应在 catalog 登记`);
    assert.equal(s.version, cat.spec.version, `${s.name} 版本应与 catalog 一致`);
    assert.equal(s.lifecycle, cat.spec.lifecycle, `${s.name} 生命周期应与 catalog 一致`);
    const wantFacade = cat.metadata.annotations?.[FACADE_ANNOTATION] ? `#platform/${s.name}` : null;
    assert.equal(s.facade, wantFacade, `${s.name} facade 应与门面注解一致`);
  }

  // 层清单：目录存在且层哈希可按同一口径重算
  assert.ok(manifest.layers.length >= 10, 'cockpit 闭包应携带多个平台层');
  for (const layer of manifest.layers) {
    const layerDir = path.join(outRoot, layer.path);
    assert.ok(fs.existsSync(layerDir) && fs.statSync(layerDir).isDirectory(), `层目录应存在：${layer.path}`);
    assert.equal(hashLayerDir(layerDir), layer.sha256, `层哈希可重算：${layer.path}`);
  }

  // 门面文件在位
  for (const s of manifest.systems.filter((x) => x.facade)) {
    assert.ok(fs.existsSync(path.join(outRoot, 'platform', s.name, 'index.mjs')), `门面文件应存在：${s.name}`);
  }

  // 汇总与内容总哈希（manifest 自身不计入）
  const tree = hashTree(outRoot, { excludeManifest: true });
  assert.equal(manifest.summary.projects, manifest.projects.length);
  assert.equal(manifest.summary.systems, manifest.systems.length);
  assert.equal(manifest.summary.layers, manifest.layers.length);
  assert.equal(manifest.summary.files, tree.files);
  assert.equal(manifest.summary.bytes, tree.bytes);
  assert.equal(manifest.contentHash, tree.hash);

  // 输出结构与既有约定一致；运行态/测试目录不进交付
  for (const rel of ['server.mjs', 'shell.config.mjs', 'package.json', 'projects/cockpit/project.json', 'projects/storefront/project.json']) {
    assert.ok(fs.existsSync(path.join(outRoot, rel)), `输出缺 ${rel}`);
  }
  assert.equal(fs.existsSync(path.join(outRoot, 'projects/cockpit/tests')), false);
  assert.equal(fs.existsSync(path.join(outRoot, 'projects/cockpit/data')), false);

  // 确定性：两次构建 manifest 字节一致，且不含绝对路径/时间戳
  const secondRaw = fs.readFileSync(path.join(second.outRoot, MANIFEST_NAME), 'utf8');
  assert.equal(secondRaw, manifestRaw, '两次构建 manifest 必须字节一致');
  assert.doesNotMatch(manifestRaw, /\/Users\/|\/private\/var\/|\/var\/folders\//, 'manifest 不得含绝对路径');
  assert.doesNotMatch(manifestRaw, /"timestamp"|"builtAt"|"generatedAt"/, 'manifest 不得含时间戳字段');
});

test('交付输出拷到仓库外临时目录可独立启动并通过健康检查', async (t) => {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-dm-run-'));
  const runRoot = path.join(tmpBase, 'relocated-cockpit');
  const dataDir = path.join(tmpBase, 'data');
  t.after(() => fs.rmSync(tmpBase, { recursive: true, force: true }));

  /* 复用 before 里已构建的产物：搬迁目录与数据目录仍是仓库外全新目录，验证目标不变 */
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
  assert.deepEqual(health.projects.sort(), ['cockpit', 'storefront']);
  assert.equal(health.root, fs.realpathSync(runRoot), '健康检查 root 应指向搬迁后的输出目录而非仓库');

  const login = await fetch(`http://127.0.0.1:${port}/login`);
  assert.equal(login.status, 200);
  const loginHtml = await login.text();
  assert.match(loginHtml, /登录/);

  const healthz = await fetch(`http://127.0.0.1:${port}/healthz`);
  assert.equal(healthz.status, 200);
  assert.ok(getLogs().includes('剖面 cockpit 交付运行'), '启动日志应标明剖面');
});
