import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  validateConfig, loadConfig, saveConfig, repoPath, gitInfo,
  cmdList, cmdStatus, cmdUse, cmdAdd, cmdRemove, cmdStart, cmdPlatform,
} from '../workspace.mjs';

const CLI = fileURLToPath(new URL('../workspace.mjs', import.meta.url));
const EXAMPLE = fileURLToPath(new URL('../workspace.config.example.json', import.meta.url));

function tmp() { return fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-workspace-')); }
function makeRepo(dir) {
  fs.mkdirSync(dir, { recursive: true });
  spawnSync('git', ['init', '-q'], { cwd: dir });
  fs.writeFileSync(path.join(dir, 'README.md'), 'independent repo\n');
  spawnSync('git', ['-C', dir, 'add', 'README.md']);
  spawnSync('git', ['-C', dir, '-c', 'user.name=test', '-c', 'user.email=t@e', 'commit', '-qm', 'init']);
}
function runCli(args) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
}
function capture(fn) {
  const lines = [];
  const orig = console.log;
  console.log = (...a) => lines.push(a.join(' '));
  try { const code = fn(); return { code, out: lines.join('\n') }; }
  finally { console.log = orig; }
}

test('配置契约校验：schema / current / 重复 id / 凭证拒绝', () => {
  const base = { schema: 'kaiwu.workspace-config/1', repositories: [{ id: 'platform/kaiwu', kind: 'platform', path: '.' }] };
  assert.deepEqual(validateConfig(base), []);
  assert.ok(validateConfig({ ...base, schema: 'wrong' }).length);
  assert.ok(validateConfig({ ...base, current: 'missing' }).length);
  assert.ok(validateConfig({ ...base, repositories: [...base.repositories, base.repositories[0]] }).length);
  assert.ok(validateConfig({ ...base, repositories: [{ ...base.repositories[0], start: 'node x.js --token=abc' }] }).length);
});

test('公开示例配置不含私有地址与凭证且通过契约', () => {
  const { cfg } = loadConfig(EXAMPLE);
  assert.deepEqual(validateConfig(cfg), []);
  assert.ok(!/github\.com:|ghp_|AKIA/.test(fs.readFileSync(EXAMPLE, 'utf8')));
});

test('最小 CLI：list/status/use/add/remove/platform，且不删除产品仓库、不改产品文件', async () => {
  const root = tmp();
  const cfgPath = path.join(root, 'workspace.config.json');
  const platformDir = path.join(root, 'platform/kaiwu');
  const productDir = path.join(root, 'products/product-a');
  makeRepo(platformDir);
  makeRepo(productDir);
  fs.writeFileSync(path.join(productDir, 'start.mjs'), 'import fs from "node:fs"; fs.writeFileSync("started.json", process.cwd() + "\\n"); console.log("PRODUCT_STARTED");\n');

  const cfg = {
    schema: 'kaiwu.workspace-config/1',
    current: 'platform/kaiwu',
    repositories: [{ id: 'platform/kaiwu', kind: 'platform', path: platformDir, start: 'node -e "console.log(1)"' }],
  };
  saveConfig(cfgPath, cfg);

  const added = capture(() => cmdAdd(cfgPath, loadConfig(cfgPath).cfg, 'products/product-a', productDir, 'product', 'node start.mjs'));
  assert.equal(added.code, 0);
  const listed = capture(() => cmdList(cfgPath, loadConfig(cfgPath).cfg));
  assert.match(listed.out, /products\/product-a/);
  assert.match(listed.out, /platform\/kaiwu/);

  const status = capture(() => cmdStatus(cfgPath, loadConfig(cfgPath).cfg));
  assert.match(status.out, /(main|master|HEAD) · clean/);

  const used = capture(() => cmdUse(cfgPath, loadConfig(cfgPath).cfg, 'products/product-a'));
  assert.equal(used.code, 0);
  assert.equal(loadConfig(cfgPath).cfg.current, 'products/product-a');

  const platform = capture(() => cmdPlatform(cfgPath, loadConfig(cfgPath).cfg, false));
  assert.match(platform.out, /平台入口/);

  const started = await cmdStart(cfgPath, loadConfig(cfgPath).cfg, undefined, null);
  assert.equal(started, 0);
  assert.equal(fs.readFileSync(path.join(productDir, 'started.json'), 'utf8').trim(), fs.realpathSync(productDir));

  const before = fs.readFileSync(path.join(productDir, 'start.mjs'), 'utf8');
  const removed = capture(() => cmdRemove(cfgPath, loadConfig(cfgPath).cfg, 'products/product-a'));
  assert.equal(removed.code, 0);
  assert.equal(loadConfig(cfgPath).cfg.repositories.length, 1);
  assert.ok(fs.existsSync(path.join(productDir, 'start.mjs')));
  assert.equal(fs.readFileSync(path.join(productDir, 'start.mjs'), 'utf8'), before);
  assert.equal(gitInfo(productDir).git, true);
});

test('CLI 子进程入口：--config 与 --duration 到期停止真实服务', () => {
  const root = tmp();
  const cfgPath = path.join(root, 'workspace.config.json');
  const appDir = path.join(root, 'app');
  makeRepo(appDir);
  fs.writeFileSync(path.join(appDir, 'server.mjs'), 'import http from "node:http"; http.createServer((_,r)=>r.end("ok")).listen(0); console.log("READY");\n');
  saveConfig(cfgPath, {
    schema: 'kaiwu.workspace-config/1',
    current: 'app',
    repositories: [{ id: 'app', kind: 'product', path: appDir, start: 'node server.mjs' }],
  });
  const r = runCli(['start', '--config', cfgPath, '--duration=2000']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /READY/);
  assert.match(r.stdout, /到期，停止/);
  assert.equal(loadConfig(cfgPath).cfg.current, 'app');
});
