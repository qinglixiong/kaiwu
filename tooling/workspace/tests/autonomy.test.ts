import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const WORKSPACE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = path.resolve(WORKSPACE, '../..');
const GENERATOR = path.join(REPO, 'platform/tools/create-product.ts');
const CI_TEMPLATE = path.join(WORKSPACE, 'templates/independent-product.ci.yml');

function run(cmd: string, args: string[], cwd: string, env: Record<string, string> = {}) {
  return spawnSync(cmd, args, { cwd, encoding: 'utf8', env: { ...process.env, ...env }, timeout: 180000 });
}

test('独立产品 CI 设计零平台依赖（可整文件拷入独立仓库）', () => {
  const text = fs.readFileSync(CI_TEMPLATE, 'utf8');
  assert.match(text, /node build\.ts/);
  assert.match(text, /node check\.ts/);
  assert.match(text, /node --test tests\/\*\.test\.ts/);
  assert.doesNotMatch(text, /platform\/|#platform|\.\.\/\.\.\/|shell\.config|启动\.mjs|platform\.lock/);
});

test('独立生成的产品仓库脱离平台主仓库：独立 checkout 完成 build/check/test/start', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-autonomy-'));
  const isolated = path.join(tmp, 'isolated-product');
  try {
    // 在平台仓库之外生成独立产品并初始化自己的 Git 仓库（路径不含 platform/projects 父链）
    const generated = run(process.execPath, [GENERATOR, '--id', 'isolated-product', '--title', '自治验证产品', '--out', isolated, '--git-init'], REPO);
    assert.equal(generated.status, 0, generated.stdout + generated.stderr);
    const install = run('npm', ['install', '--no-audit', '--no-fund'], isolated);
    assert.equal(install.status, 0, install.stdout + install.stderr);

    const build = run(process.execPath, ['build.ts'], isolated);
    assert.equal(build.status, 0, build.stdout + build.stderr);
    const check = run(process.execPath, ['check.ts'], isolated);
    assert.equal(check.status, 0, check.stdout + check.stderr);
    assert.match(check.stdout, /通过：schema=kaiwu\.project\/1/);
    assert.match(check.stdout, /能力副本=0/);
    // 准入策略基线随工具按依赖投放，位置只由锁文件给出，产品内不留副本
    const lock = JSON.parse(fs.readFileSync(path.join(isolated, 'kaiwu.deps.lock.json'), 'utf8')) as {
      dependencies: Array<{ kind: string; name: string; path: string }>;
    };
    const gate = lock.dependencies.find((dep) => dep.kind === 'tooling' && dep.name === 'project-gate');
    assert.ok(gate, '锁文件应登记 project-gate 工具依赖');
    const policyPath = path.join(isolated, String(gate?.path), 'data/admission.json');
    assert.ok(fs.existsSync(policyPath), '工具依赖应带准入策略基线：' + policyPath);
    assert.equal(JSON.parse(fs.readFileSync(policyPath, 'utf8')).schema, 'kaiwu.admission-policy/3');
    const tests = run(process.execPath, ['--test', 'tests/*.test.ts'], isolated);
    assert.equal(tests.status, 0, tests.stdout + tests.stderr);

    // 真实启动独立 HTTP 服务并探测首页与健康接口
    const port = 53000 + Math.floor(Math.random() * 1000);
    const child = spawn(process.execPath, ['server.ts'], {
      cwd: isolated, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let logs = '';
    child.stdout.on('data', (d) => { logs += d; });
    child.stderr.on('data', (d) => { logs += d; });
    try {
      let healthy = false;
      for (let i = 0; i < 100; i++) {
        try {
          const r = await fetch(`http://127.0.0.1:${port}/`);
          if (r.status === 200) { healthy = true; break; }
        } catch { /* 服务尚未监听 */ }
        await new Promise((r) => setTimeout(r, 200));
      }
      assert.equal(healthy, true, `独立服务未就绪：${logs}`);
      const api = await fetch(`http://127.0.0.1:${port}/api/health`);
      assert.equal(api.status, 200, `健康接口应返回 200：${logs}`);
      const payload = await api.json() as { ok?: unknown; data?: { status?: unknown } };
      assert.equal(payload.ok, true);
      assert.equal(payload.data?.status, 'ok');
    } finally {
      child.kill('SIGTERM');
      await new Promise((r) => child.once('exit', r));
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
